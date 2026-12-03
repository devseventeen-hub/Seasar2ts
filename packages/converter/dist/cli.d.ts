#!/usr/bin/env node
export interface ConversionOptions {
    jarPath?: string;
    failFast?: boolean;
}
export interface ConversionError {
    filePath: string;
    className?: string;
    phase: "parse" | "generate" | "write" | "dicon";
    message: string;
}
export interface ConversionSummary {
    totalJavaFiles: number;
    succeededJavaFiles: number;
    failedJavaFiles: number;
    copiedSqlFiles: number;
    processedDiconFiles: number;
    errors: ConversionError[];
    durationMs: number;
}
/**
 * 変換失敗時に他のコンポーネントの import 破壊を防ぎ、
 * 手動移植を支援するためのスタブ TypeScript コードを生成する
 */
export declare function generateErrorStub(className: string, errorMessage: string, originalSource: string): string;
export declare function runConversion(inputDir: string, outputDir: string, rawOptions?: string | ConversionOptions): ConversionSummary;
//# sourceMappingURL=cli.d.ts.map