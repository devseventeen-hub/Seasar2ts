import "reflect-metadata";
import * as path from "path";
import {
  setSqlBaseDir,
  MockDatabase,
  PostgresDriver,
  S2HttpRouter,
  applyPointcutAdvisors,
  TxInterceptor,
  LogInterceptor
} from "@seasar2ts/core";
import { initContainer } from "./container";
import { UserDao } from "./dao/UserDao";
import { UserAction } from "./action/UserAction";

async function main() {
  console.log("==================================================");
  console.log("  Seasar2ts Demo: Converted Application Running");
  console.log("  Executing Exact Converter Output with Runtime");
  console.log("==================================================");

  // 1. SQLファイルのベースディレクトリ設定 (SQL-first)
  setSqlBaseDir(path.resolve(__dirname, "sql"));

  // 2. モックDBの初期化とシードデータ設定
  const db = new MockDatabase();
  db.mockData["users"] = [
    { id: 1, user_name: "Seasar Developer", user_email: "dev@seasar.org", created_at: new Date() },
    { id: 2, user_name: "TypeScript Fan", user_email: "ts@example.com", created_at: new Date() }
  ];
  db.mockData["where id = ?"] = [
    { id: 42, user_name: "Taro Seasar", user_email: "taro@seasar.org", created_at: new Date() }
  ];

  // 3. コンテナ初期化 (converter 生成の initContainer を使用)
  console.log("\n[1] Initializing S2HierarchicalContainer (Root & Web Child)...");
  const rootContainer = initContainer(db);
  const webContainer = rootContainer.getChild("web")!;
  console.log("  ✔ Root container initialized with children:", Array.from(rootContainer.getChildren().keys()).join(", "));

  // 4. S2Dao + AOP
  console.log("\n[2] Resolving UserDao and applying Pointcut AOP...");
  const rawDao = rootContainer.get<UserDao>("UserDao");
  const txInterceptor = rootContainer.get<TxInterceptor>("TxInterceptor");
  const logInterceptor = rootContainer.get<LogInterceptor>("LogInterceptor");

  const userDao = applyPointcutAdvisors(rawDao, "UserDao", [
    { pointcut: { methodPattern: "select.*" }, interceptor: txInterceptor },
    { pointcut: { methodPattern: "select.*" }, interceptor: logInterceptor }
  ]);

  const autoUser = await userDao.selectById(42);
  console.log("  ✔ Auto-Query Result mapped to User Bean:");
  console.log(`    - ID:    ${autoUser.id}`);
  console.log(`    - Name:  ${autoUser.name}`);
  console.log(`    - Email: ${autoUser.email}`);

  // SQL-first (user/findAll.sql)
  console.log("\n[3] Executing S2Dao SQL-first Query (user/findAll.sql)...");
  const allUsers = await userDao.findAll();
  console.log(`  ✔ Returned ${allUsers.length} user(s) via external SQL file:`);
  for (const u of allUsers) {
    console.log(`    - [${u.id}] ${u.name} (${u.email})`);
  }

  // 5. Web / Action ルーティング & リクエストディスパッチ (S2HttpRouter)
  console.log("\n[4] Web / Action Execution Layer (S2HttpRouter)...");
  const router = new S2HttpRouter(webContainer);
  router.registerAction("UserAction", UserAction);

  console.log("  ✔ Registered Convention Routes:");
  for (const route of router.getRoutes()) {
    console.log(`    - [${route.httpMethod}] ${route.path} -> ${route.actionToken}#${route.methodName}`);
  }

  // リクエスト 1: GET /user (一覧画面 - view: userList.jsp)
  console.log("\n[4-1] Dispatching GET /user (renders View)...");
  const indexRes = await router.handleRequest({ method: "GET", path: "/user" });
  console.log(`  ✔ Status: ${indexRes.status}`);
  console.log(`  ✔ ActionResult Type: ${indexRes.actionResult?.type}`);
  console.log(`  ✔ View Path: ${indexRes.actionResult?.viewPath}`);

  // リクエスト 2: POST /user/submit (新規登録 - Form自動バインド & redirect: /user/index)
  console.log("\n[4-2] Dispatching POST /user/submit with Form Body...");
  const submitRes = await router.handleRequest({
    method: "POST",
    path: "/user/submit",
    body: {
      name: "Hanako Yamada",
      email: "hanako@example.jp"
    }
  });
  console.log(`  ✔ Status: ${submitRes.status}`);
  console.log(`  ✔ ActionResult Type: ${submitRes.actionResult?.type}`);
  console.log(`  ✔ Redirect URL: ${submitRes.actionResult?.redirectUrl}`);

  // リクエスト 3: GET /user/show?id=1 (詳細画面 - view: userDetail.jsp)
  console.log("\n[4-3] Dispatching GET /user/show with Query Parameter (id=1)...");
  const showRes = await router.handleRequest({
    method: "GET",
    path: "/user/show",
    query: { id: 1 }
  });
  console.log(`  ✔ Status: ${showRes.status}`);
  console.log(`  ✔ ActionResult Type: ${showRes.actionResult?.type}`);
  console.log(`  ✔ View Path: ${showRes.actionResult?.viewPath}`);

  // 6. プラガブル DB Driver & PostgreSQL 方言 ($1, $2) 検証
  console.log("\n[5] Hot-swapping to PostgresDriver with '$1, $2' Placeholder Dialect...");
  const pgDriver = new PostgresDriver();
  pgDriver.setMemoryData("users", [
    { id: 999, user_name: "Postgres Enterprise User", email: "enterprise@postgres.org", created_at: new Date() }
  ]);

  const pgRoot = initContainer(pgDriver);
  const pgDao = pgRoot.get<UserDao>("UserDao");
  const pgUser = await pgDao.selectById(999);
  console.log("  ✔ PostgreSQL Auto-Query Result:");
  console.log(`    - ID:    ${pgUser.id}`);
  console.log(`    - Name:  ${pgUser.name}`);
  console.log(`    - Email: ${pgUser.email}`);
  const pgLogs = pgDriver.getQueryLogs();
  console.log("  ✔ Captured SQL Query (PostgreSQL Dialect):", pgLogs[0]?.sql, "Params:", JSON.stringify(pgLogs[0]?.params));

  // 7. 仕様カタログドキュメントの案内
  console.log("\n[6] API & Type Catalog Specifications...");
  console.log("  ✔ Markdown Catalog: demo/converted-app/docs/api-catalog.md (Human & AI reference)");
  console.log("  ✔ OpenAPI 3.0 Spec: demo/converted-app/docs/api-spec.json (Standard contract)");

  console.log("\n==================================================");
  console.log("  🎉 Seasar2ts Converted App Demo PASSED!");
  console.log("==================================================");
}

main().catch((err) => {
  console.error("Verification failed:", err);
  process.exit(1);
});

