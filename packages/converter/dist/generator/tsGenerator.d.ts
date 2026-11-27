import { SeasarClassIR } from "../ir/seasarIR";
import { DiconDataSourceConfig } from "@seasar2ts/core";
/**
 * Java の型名を TypeScript の型名に変換する
 */
export declare function mapJavaTypeToTs(javaType: string): string;
export declare function isBuiltinType(typeName: string): boolean;
export declare class SeasarTsGenerator {
    private actionGenerator;
    /**
     * クラスIRの種類に応じて適切な TS コードを生成する
     */
    generateClassCode(ir: SeasarClassIR): string;
    /**
     * Entity / POJO Bean の TypeScript コード生成
     */
    generateEntityCode(ir: SeasarClassIR): string;
    /**
     * S2Dao (Interface / Class) の TypeScript 具象クラスコード生成
     * SQL-first と 自動クエリ生成 (AutoSqlGenerator) のハイブリッドコードを出力
     */
    generateDaoCode(ir: SeasarClassIR): string;
    /**
     * Action / Logic クラスの TypeScript コード生成 (Constructor Injection 化)
     */
    generateServiceCode(ir: SeasarClassIR): string;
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