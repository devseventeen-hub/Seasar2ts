import { describe, it, expect } from "vitest";
import * as path from "path";
import * as fs from "fs";
import {
  setSqlBaseDir,
  MockDatabase,
  PostgresDriver,
  S2HttpRouter,
  applyPointcutAdvisors,
  TxInterceptor,
  LogInterceptor
} from "@seasar2ts/core";
import { initContainer } from "../converted-app/src/container";
import { UserDao } from "../converted-app/src/dao/UserDao";
import { UserAction } from "../converted-app/src/action/UserAction";
import { UserForm } from "../converted-app/src/action/UserForm";
import { User } from "../converted-app/src/entity/User";

describe("Demo Converted App E2E Verification", () => {
  setSqlBaseDir(path.resolve(__dirname, "..", "converted-app", "src", "sql"));

  it("should initialize container and execute S2Dao query with AOP", async () => {
    const db = new MockDatabase();
    db.mockData["users"] = [
      { id: 1, user_name: "Seasar Developer", user_email: "dev@seasar.org", created_at: new Date() }
    ];
    db.mockData["where id = ?"] = [
      { id: 42, user_name: "Taro Seasar", user_email: "taro@seasar.org", created_at: new Date() }
    ];

    const rootContainer = initContainer(db);
    expect(rootContainer.hasChild("web")).toBe(true);

    const rawDao = rootContainer.get<UserDao>("UserDao");
    const txInterceptor = rootContainer.get<TxInterceptor>("TxInterceptor");
    const logInterceptor = rootContainer.get<LogInterceptor>("LogInterceptor");

    const userDao = applyPointcutAdvisors(rawDao, "UserDao", [
      { pointcut: { methodPattern: "select.*" }, interceptor: txInterceptor },
      { pointcut: { methodPattern: "select.*" }, interceptor: logInterceptor }
    ]);

    const user = await userDao.selectById(42);
    expect(user).toBeInstanceOf(User);
    expect(user.id).toBe(42);
    expect(user.name).toBe("Taro Seasar");

    const allUsers = await userDao.findAll();
    expect(allUsers.length).toBe(1);
  });

  it("should dispatch Web Action requests via S2HttpRouter", async () => {
    const db = new MockDatabase();
    db.mockData["users"] = [
      { id: 1, user_name: "Seasar Developer", user_email: "dev@seasar.org", created_at: new Date() }
    ];

    const rootContainer = initContainer(db);
    const webContainer = rootContainer.getChild("web")!;
    const router = new S2HttpRouter(webContainer);
    router.registerAction("UserAction", UserAction);

    // 1. GET /user -> view("userList.jsp")
    const indexRes = await router.handleRequest({ method: "GET", path: "/user" });
    expect(indexRes.status).toBe(200);
    expect(indexRes.actionResult?.type).toBe("view");
    expect(indexRes.actionResult?.viewPath).toBe("userList.jsp");

    // 2. POST /user/submit -> redirect("/user/index")
    const submitRes = await router.handleRequest({
      method: "POST",
      path: "/user/submit",
      body: {
        name: "Hanako Yamada",
        email: "hanako@example.jp"
      }
    });
    expect(submitRes.status).toBe(302);
    expect(submitRes.actionResult?.type).toBe("redirect");
    expect(submitRes.actionResult?.redirectUrl).toBe("/user/index");

    // 3. GET /user/show?id=1 -> view("userDetail.jsp")
    const showRes = await router.handleRequest({
      method: "GET",
      path: "/user/show",
      query: { id: 1 }
    });
    expect(showRes.status).toBe(200);
    expect(showRes.actionResult?.type).toBe("view");
    expect(showRes.actionResult?.viewPath).toBe("userDetail.jsp");
  });

  it("should hot-swap to PostgresDriver with '$1, $2' dialect without DAO changes", async () => {
    const pgDriver = new PostgresDriver();
    pgDriver.setMemoryData("users", [
      { id: 999, user_name: "Postgres Enterprise User", email: "enterprise@postgres.org", created_at: new Date() }
    ]);

    const pgRoot = initContainer(pgDriver);
    const pgDao = pgRoot.get<UserDao>("UserDao");
    const pgUser = await pgDao.selectById(999);

    expect(pgUser.id).toBe(999);
    expect(pgUser.name).toBe("Postgres Enterprise User");

    const logs = pgDriver.getQueryLogs();
    expect(logs[0].sql).toContain("$1");
  });

  it("should verify generated dicon and documentation exist", () => {
    const catalogPath = path.resolve(__dirname, "..", "converted-app", "docs", "api-catalog.md");
    const specPath = path.resolve(__dirname, "..", "converted-app", "docs", "api-spec.json");
    const jdbcDiconPath = path.resolve(__dirname, "..", "converted-app", "src", "dicon", "jdbc.dicon.ts");
    const appDiconPath = path.resolve(__dirname, "..", "converted-app", "src", "dicon", "app.dicon.ts");
    const containerPath = path.resolve(__dirname, "..", "converted-app", "src", "container.ts");

    expect(fs.existsSync(catalogPath)).toBe(true);
    expect(fs.existsSync(specPath)).toBe(true);
    expect(fs.existsSync(jdbcDiconPath)).toBe(true);
    expect(fs.existsSync(appDiconPath)).toBe(true);
    expect(fs.existsSync(containerPath)).toBe(true);

    const containerTs = fs.readFileSync(containerPath, "utf-8");
    expect(containerTs).toContain("configureAppContainer(rootContainer)");

    const appDicon = fs.readFileSync(appDiconPath, "utf-8");
    expect(appDicon).toContain("configureJdbcContainer");

    const catalog = fs.readFileSync(catalogPath, "utf-8");
    expect(catalog).toContain("UserAction");
    expect(catalog).toContain("UserForm");

    const spec = JSON.parse(fs.readFileSync(specPath, "utf-8"));
    expect(spec.paths["/user"]).toBeDefined();
    expect(spec.paths["/user/submit"]).toBeDefined();
    expect(spec.components.schemas["UserForm"]).toBeDefined();
  });
});
