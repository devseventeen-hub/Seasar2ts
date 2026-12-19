import { describe, it, expect, beforeEach, afterAll } from "vitest";
import * as fs from "fs";
import * as path from "path";
import {
  evaluateTwoWaySql,
  buildTwoWaySqlContext,
  executeAutoOrFileQuery,
  MockDatabase,
  PostgresDialect,
  SQLiteDialect,
  setSqlBaseDir,
  clearSqlCache
} from "../src";

class User {
  id!: number;
  name!: string;
  email!: string;
}

describe("S2Dao 2-way SQL Engine", () => {
  it("replaces bind variables with SQLite '?' and Postgres '$1, $2' placeholders", () => {
    const sql = "SELECT id, user_name FROM users WHERE id = /*id*/1 AND status = /*status*/'ACTIVE';";

    const sqliteRes = evaluateTwoWaySql(sql, { id: 42, status: "ENABLED" }, new SQLiteDialect());
    expect(sqliteRes.sql).toBe("SELECT id, user_name FROM users WHERE id = ? AND status = ?;");
    expect(sqliteRes.params).toEqual([42, "ENABLED"]);

    const pgRes = evaluateTwoWaySql(sql, { id: 42, status: "ENABLED" }, new PostgresDialect());
    expect(pgRes.sql).toBe("SELECT id, user_name FROM users WHERE id = $1 AND status = $2;");
    expect(pgRes.params).toEqual([42, "ENABLED"]);
  });

  it("supports nested dot-path bindings and single-DTO fallback in buildTwoWaySqlContext", () => {
    const user = new User();
    user.id = 7;
    user.name = "Alice";
    user.email = "alice@example.com";

    const ctx = buildTwoWaySqlContext([user], ["user"]);
    const sql = "UPDATE users SET user_name = /*name*/'test', email = /*user.email*/'x@y' WHERE id = /*id*/1;";
    const res = evaluateTwoWaySql(sql, ctx, new PostgresDialect());

    expect(res.sql).toBe("UPDATE users SET user_name = $1, email = $2 WHERE id = $3;");
    expect(res.params).toEqual(["Alice", "alice@example.com", 7]);
  });

  it("evaluates /*IF ...*/ /*ELSE*/ /*END*/ blocks with null, comparison, logical, and helper expressions", () => {
    const sql = `
      SELECT * FROM users
      WHERE active = /*active*/true
      /*IF minAge != null && minAge >= 18*/
        AND age >= /*minAge*/20
      /*ELSE*/
        AND guest = true
      /*END*/
      /*IF role != null && !role.isEmpty()*/
        AND role = /*role*/'USER'
      /*END*/
    `;

    const res1 = evaluateTwoWaySql(sql, { active: true, minAge: 25, role: "ADMIN" }, new PostgresDialect());
    expect(res1.sql).toContain("WHERE active = $1");
    expect(res1.sql).toContain("AND age >= $2");
    expect(res1.sql).toContain("AND role = $3");
    expect(res1.sql).not.toContain("guest = true");
    expect(res1.params).toEqual([true, 25, "ADMIN"]);

    const res2 = evaluateTwoWaySql(sql, { active: false, minAge: null, role: "" }, new PostgresDialect());
    expect(res2.sql).toContain("WHERE active = $1");
    expect(res2.sql).toContain("AND guest = true");
    expect(res2.sql).not.toContain("age >=");
    expect(res2.sql).not.toContain("role =");
    expect(res2.params).toEqual([false]);
  });

  it("evaluates /*BEGIN*/ ... /*END*/ omitting WHERE when all IFs are false and stripping leading AND/OR", () => {
    const sql = `
      SELECT * FROM users
      /*BEGIN*/
      WHERE
        /*IF name != null*/
        user_name = /*name*/'alice'
        /*END*/
        /*IF email != null*/
        AND user_email = /*email*/'a@example.com'
        /*END*/
        /*IF role != null*/
        OR role = /*role*/'ADMIN'
        /*END*/
      /*END*/
      ORDER BY id
    `;

    // All false -> omits WHERE entirely
    const none = evaluateTwoWaySql(sql, { name: null, email: undefined, role: null }, new PostgresDialect());
    expect(none.sql).toBe("SELECT * FROM users\nORDER BY id");
    expect(none.params).toEqual([]);

    // First false, second true -> keeps WHERE and strips leading AND
    const onlyEmail = evaluateTwoWaySql(sql, { name: null, email: "bob@example.com", role: null }, new PostgresDialect());
    expect(onlyEmail.sql).toContain("WHERE user_email = $1");
    expect(onlyEmail.sql).not.toContain("WHERE AND");
    expect(onlyEmail.params).toEqual(["bob@example.com"]);

    // First & second false, third true -> keeps WHERE and strips leading OR
    const onlyRole = evaluateTwoWaySql(sql, { name: null, email: null, role: "USER" }, new PostgresDialect());
    expect(onlyRole.sql).toContain("WHERE role = $1");
    expect(onlyRole.sql).not.toContain("WHERE OR");
    expect(onlyRole.params).toEqual(["USER"]);
  });

  it("expands array parameters for IN /*ids*/(1, 2, 3) and handles empty arrays safely", () => {
    const sql = "SELECT * FROM users WHERE tenant_id = /*tenantId*/1 AND id IN /*ids*/(1, 2, 3);";

    const res = evaluateTwoWaySql(sql, { tenantId: 9, ids: [10, 20, 30] }, new PostgresDialect());
    expect(res.sql).toBe("SELECT * FROM users WHERE tenant_id = $1 AND id IN ($2, $3, $4);");
    expect(res.params).toEqual([9, 10, 20, 30]);

    const emptyRes = evaluateTwoWaySql(sql, { tenantId: 9, ids: [] }, new SQLiteDialect());
    expect(emptyRes.sql).toBe("SELECT * FROM users WHERE tenant_id = ? AND id IN (NULL);");
    expect(emptyRes.params).toEqual([9]);
  });

  it("supports /*$param*/ embedded variables and rejects unsafe SQL fragments", () => {
    const sql = "SELECT * FROM users ORDER BY /*$orderBy*/'id ASC';";
    const res = evaluateTwoWaySql(sql, { orderBy: "created_at DESC" });
    expect(res.sql).toBe("SELECT * FROM users ORDER BY created_at DESC;");
    expect(res.params).toEqual([]);

    const standaloneSql = "SELECT /*$cols*/ FROM users;";
    const resCols = evaluateTwoWaySql(standaloneSql, { cols: "id, user_name" });
    expect(resCols.sql).toBe("SELECT id, user_name FROM users;");

    expect(() =>
      evaluateTwoWaySql(sql, { orderBy: "id; DROP TABLE users--" })
    ).toThrow(/Unsafe SQL fragment/);
  });

  it("preserves string literals and ordinary SQL comments without treating them as bind variables", () => {
    const sql = "/* header comment */ SELECT '/*not_a_param*/' AS literal, id FROM users WHERE id = /*id*/1;";
    const res = evaluateTwoWaySql(sql, { id: 5 }, new PostgresDialect());

    expect(res.sql).toBe("/* header comment */ SELECT '/*not_a_param*/' AS literal, id FROM users WHERE id = $1;");
    expect(res.params).toEqual([5]);
  });

  describe("executeAutoOrFileQuery integration with .sql files", () => {
    const tempSqlDir = path.join(__dirname, "temp-twoway-sql");

    beforeEach(() => {
      clearSqlCache();
      fs.mkdirSync(path.join(tempSqlDir, "user"), { recursive: true });
      setSqlBaseDir(tempSqlDir);
    });

    afterAll(() => {
      clearSqlCache();
      if (fs.existsSync(tempSqlDir)) {
        fs.rmSync(tempSqlDir, { recursive: true, force: true });
      }
    });

    it("evaluates 2-way SQL files using paramNames and target dialect", async () => {
      fs.writeFileSync(
        path.join(tempSqlDir, "user", "searchList.sql"),
        `SELECT id, user_name, user_email FROM users
        /*BEGIN*/
        WHERE
          /*IF name != null*/
          user_name = /*name*/'test'
          /*END*/
          /*IF ids != null*/
          AND id IN /*ids*/(1, 2)
          /*END*/
        /*END*/`,
        "utf-8"
      );

      const db = new MockDatabase(new PostgresDialect());
      db.mockData["select id, user_name, user_email from users"] = [
        { id: 10, user_name: "Ken", user_email: "ken@example.com" }
      ];

      const rows = await executeAutoOrFileQuery<User>({
        db,
        daoName: "UserDao",
        methodName: "searchList",
        sqlRelativePath: "user/searchList.sql",
        args: [null, [10, 20]],
        paramNames: ["name", "ids"],
        entityClass: User
      });

      expect(rows.length).toBe(1);
      expect(rows[0]).toBeInstanceOf(User);
      expect(rows[0].name).toBe("Ken");
      expect(db.queryLogs[0].sql).toContain("WHERE id IN ($1, $2)");
      expect(db.queryLogs[0].params).toEqual([10, 20]);
    });

    it("executes update(user) with single-DTO fallback for /*name*/ and /*id*/", async () => {
      fs.writeFileSync(
        path.join(tempSqlDir, "user", "update.sql"),
        "UPDATE users SET user_name = /*name*/'test' WHERE id = /*id*/1;",
        "utf-8"
      );

      const db = new MockDatabase(new PostgresDialect());
      const user = new User();
      user.id = 42;
      user.name = "Updated Name";

      const affected = await executeAutoOrFileQuery({
        db,
        daoName: "UserDao",
        methodName: "update",
        sqlRelativePath: "user/update.sql",
        args: [user],
        paramNames: ["user"]
      });

      expect(affected).toBe(1);
      expect(db.queryLogs[0].sql).toBe("UPDATE users SET user_name = $1 WHERE id = $2;");
      expect(db.queryLogs[0].params).toEqual(["Updated Name", 42]);
    });
  });
});
