import "reflect-metadata";

// DI & Container
export * from "./container/container";
export * from "./container/autoBind";
export * from "./container/hierarchicalContainer";

// AOP
export * from "./aop/interceptor";
export * from "./aop/txInterceptor";
export * from "./aop/logInterceptor";
export * from "./aop/pointcut";

// S2Dao 再生
export * from "./dao/dialect";
export * from "./dao/database";
export * from "./dao/loadSql";
export * from "./dao/mapping";
export * from "./dao/twoWaySql";
export * from "./dao/autoSql";
export * from "./dao/drivers";
export * from "./dao/pool";

// dicon
export * from "./dicon/diconParser";
export * from "./dicon/diconLoader";

// Web & Action
export * from "./web";

// Inversify 再エクスポート (利用側の利便性のため)
export { injectable, inject, optional, named, tagged } from "inversify";
export { Container } from "inversify";

// Seasar2 / dicon compatible globals for missing classes at runtime
import { TxInterceptor } from "./aop/txInterceptor";
if (typeof globalThis !== "undefined") {
  (globalThis as any).RequiredInterceptor = (globalThis as any).RequiredInterceptor || TxInterceptor;
  (globalThis as any).BasicDataSource = (globalThis as any).BasicDataSource || class BasicDataSource {};
}
