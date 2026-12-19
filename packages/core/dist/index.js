"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __exportStar = (this && this.__exportStar) || function(m, exports) {
    for (var p in m) if (p !== "default" && !Object.prototype.hasOwnProperty.call(exports, p)) __createBinding(exports, m, p);
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.Container = exports.tagged = exports.named = exports.optional = exports.inject = exports.injectable = void 0;
require("reflect-metadata");
// DI & Container
__exportStar(require("./container/container"), exports);
__exportStar(require("./container/autoBind"), exports);
__exportStar(require("./container/hierarchicalContainer"), exports);
// AOP
__exportStar(require("./aop/interceptor"), exports);
__exportStar(require("./aop/txInterceptor"), exports);
__exportStar(require("./aop/logInterceptor"), exports);
__exportStar(require("./aop/pointcut"), exports);
// S2Dao 再生
__exportStar(require("./dao/dialect"), exports);
__exportStar(require("./dao/database"), exports);
__exportStar(require("./dao/loadSql"), exports);
__exportStar(require("./dao/mapping"), exports);
__exportStar(require("./dao/twoWaySql"), exports);
__exportStar(require("./dao/autoSql"), exports);
__exportStar(require("./dao/drivers"), exports);
__exportStar(require("./dao/pool"), exports);
// dicon
__exportStar(require("./dicon/diconParser"), exports);
__exportStar(require("./dicon/diconLoader"), exports);
// Web & Action
__exportStar(require("./web"), exports);
// Inversify 再エクスポート (利用側の利便性のため)
var inversify_1 = require("inversify");
Object.defineProperty(exports, "injectable", { enumerable: true, get: function () { return inversify_1.injectable; } });
Object.defineProperty(exports, "inject", { enumerable: true, get: function () { return inversify_1.inject; } });
Object.defineProperty(exports, "optional", { enumerable: true, get: function () { return inversify_1.optional; } });
Object.defineProperty(exports, "named", { enumerable: true, get: function () { return inversify_1.named; } });
Object.defineProperty(exports, "tagged", { enumerable: true, get: function () { return inversify_1.tagged; } });
var inversify_2 = require("inversify");
Object.defineProperty(exports, "Container", { enumerable: true, get: function () { return inversify_2.Container; } });
// Seasar2 / dicon compatible globals for missing classes at runtime
const txInterceptor_1 = require("./aop/txInterceptor");
if (typeof globalThis !== "undefined") {
    globalThis.RequiredInterceptor = globalThis.RequiredInterceptor || txInterceptor_1.TxInterceptor;
    globalThis.BasicDataSource = globalThis.BasicDataSource || class BasicDataSource {
    };
}
//# sourceMappingURL=index.js.map