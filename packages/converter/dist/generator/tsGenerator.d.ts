import { SeasarClassIR, ComponentLayer } from "../ir/seasarIR";
import { DiconDataSourceConfig } from "@seasar2ts/core";
export interface ProjectClassInfo {
    className: string;
    packageName?: string;
    layer: ComponentLayer;
}
export interface GeneratorContext {
    knownClasses?: Map<string, ProjectClassInfo>;
}
/**
 * Maps Java types to TypeScript types, handling collections, generics, primitives,
 * standard Java library types, and servlet/framework types pragmatically.
 */
export declare function mapJavaTypeToTs(javaType: string): string;
export declare function isBuiltinType(typeName: string): boolean;
/**
 * Recursively extracts custom (non-builtin, non-standard-Java) type identifiers
 * from a Java type expression such as `Map<String, User>`, `Optional<List<Order>>`,
 * or `User[]`.
 */
export declare function extractCustomTypeNames(javaType: string): string[];
export declare function isStandardJavaType(typeName: string): boolean;
export declare function isStandardJavaPackage(fqn: string): boolean;
/**
 * Collects unique custom TypeScript type names referenced by a class IR.
 */
export declare function collectReferencedTypes(ir: SeasarClassIR, options?: {
    includeFields?: boolean;
    includeReturnTypes?: boolean;
    includeParameters?: boolean;
}): Set<string>;
/**
 * Resolves TypeScript imports for a class, distinguishing between project-internal classes,
 * standard Java runtime packages, and external third-party libraries.
 */
export declare function resolveImports(ir: SeasarClassIR, referencedTypes: Set<string>, context?: GeneratorContext): {
    importLines: string[];
    todoComments: string[];
};
export declare class SeasarTsGenerator {
    private actionGenerator;
    /**
     * クラスIRの種類に応じて適切な TS コードを生成する
     */
    generateClassCode(ir: SeasarClassIR, context?: GeneratorContext): string;
    /**
     * Enum の TypeScript コード生成
     */
    generateEnumCode(ir: SeasarClassIR): string;
    private generateInnerTypeCode;
    /**
     * Entity / POJO Bean の TypeScript コード生成
     */
    generateEntityCode(ir: SeasarClassIR, context?: GeneratorContext): string;
    /**
     * S2Dao (Interface / Class) の TypeScript 具象クラスコード生成
     * SQL-first と 自動クエリ生成 (AutoSqlGenerator) のハイブリッドコードを出力
     */
    generateDaoCode(ir: SeasarClassIR, context?: GeneratorContext): string;
    /**
     * Action / Logic クラスの TypeScript コード生成 (Constructor Injection 化)
     */
    generateServiceCode(ir: SeasarClassIR, context?: GeneratorContext): string;
    /**
     * アプリケーション全体のコンテナ初期化スクリプト (container.ts) を生成する
     * S2HierarchicalContainer (階層コンテナ) および プラガブル DB Driver をサポート
     */
    generateContainerBootstrap(options?: {
        dbConfig?: DiconDataSourceConfig;
        diconFiles?: string[];
    }): string;
}
//# sourceMappingURL=tsGenerator.d.ts.map