import "reflect-metadata";
import * as path from "path";
import {
  S2HierarchicalContainer,
  autoBind,
  applyInterceptors,
  applyPointcutAdvisors,
  PointcutAdvisor,
  TxInterceptor,
  LogInterceptor,
  PostgresDriver,
  Database
} from "@seasar2ts/core";
import { configureAppContainer } from "./dicon/app.dicon";

export function initContainer(dbInstance?: Database): S2HierarchicalContainer {
  // 1. Root コンテナの生成 (共通リソース・DAO層)
  const rootContainer = new S2HierarchicalContainer("root");

  const db = dbInstance || new PostgresDriver({
    host: process.env.DB_HOST || "localhost",
    port: parseInt(process.env.DB_PORT || "5432", 10),
    database: process.env.DB_NAME || "sampledb",
    user: process.env.DB_USER || "sample_user",
    password: process.env.DB_PASSWORD || "sample_password"
  });
  rootContainer.bind<Database>("Database").toConstantValue(db);

  // 2. 共通 Interceptor の登録
  const txInterceptor = new TxInterceptor(db);
  const logInterceptor = new LogInterceptor();
  rootContainer.bind("TxInterceptor").toConstantValue(txInterceptor);
  rootContainer.bind("LogInterceptor").toConstantValue(logInterceptor);

  // 3. dicon コンテナ構成の適用 (AOP, インクルード, コンポーネント登録)
  configureAppContainer(rootContainer);

  const baseDir = __dirname;

  // Root コンテナに DAO を自動登録
  rootContainer.autoBind({ baseDir: path.join(baseDir, "dao") });

  // 4. Web 用子コンテナの生成 (Action / Logic 層)
  const webContainer = rootContainer.createChild("web");
  webContainer.autoBind({ baseDir: path.join(baseDir, "logic") });
  webContainer.autoBind({ baseDir: path.join(baseDir, "action") });

  return rootContainer;
}
