import { SeasarClassIR } from "../ir/seasarIR";
import { GeneratorContext } from "./tsGenerator";
/**
 * Seasar2 SA-Struts の Action クラスを TypeScript に変換するコードジェネレータ
 */
export declare class ActionTsGenerator {
    /**
     * Action クラスの TypeScript ソースコードを生成する
     */
    generateActionCode(ir: SeasarClassIR, context?: GeneratorContext): string;
    /**
     * ActionForm / DTO クラスの TypeScript ソースコードを生成する
     */
    generateFormCode(ir: SeasarClassIR, context?: GeneratorContext): string;
}
//# sourceMappingURL=actionGenerator.d.ts.map