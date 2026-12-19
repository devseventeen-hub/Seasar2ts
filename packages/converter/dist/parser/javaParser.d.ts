import { SeasarClassIR } from "../ir/seasarIR";
export interface ParseOptions {
    jarPath?: string;
}
/**
 * JavaDoc コメント文字列（/** ... *\/）をクリーンなテキストに整形する
 */
export declare function cleanDocComment(raw?: string): string | undefined;
/**
 * Java ソースコードから SeasarClassIR を抽出するパーサー
 * JavaParser CLI (JAR) が指定/存在する場合はそれを実行し、
 * なければ同梱の TypeScript/JavaScript 製 Java CST パーサー (java-parser) で構文解析を行う
 */
export declare class SeasarJavaParser {
    private jarPath?;
    constructor(options?: ParseOptions);
    /**
     * Java ファイル単体を解析して SeasarClassIR を返す
     */
    parseFile(filePath: string): SeasarClassIR;
    /**
     * Java ソースコード文字列を解析して SeasarClassIR を構築する
     */
    parseSource(source: string, filePath?: string): SeasarClassIR;
    private extractImportsOnly;
    /**
     * java-parser CST を用いた高精度な Java 構文解析
     */
    private parseWithCstAnalyzer;
    private extractPackageName;
    private extractImportsFromCst;
    private extractClassDeclaration;
    private extractInterfaceDeclaration;
    private buildClassIr;
    private extractClassBodyMembers;
    private extractRecordComponents;
    private extractFieldDeclaration;
    private extractConstantDeclaration;
    private extractFieldLikeDeclaration;
    private extractMethodDeclaration;
    private extractModifiersAndAnnotations;
    private hasPublicModifier;
    private extractTypeIdentifier;
    private extractTypeText;
    private extractDimsText;
    private sliceNode;
    private findLeadingDocComment;
    private formatJavaParserError;
    private determineLayer;
}
//# sourceMappingURL=javaParser.d.ts.map