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
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.SeasarJavaParser = void 0;
exports.cleanDocComment = cleanDocComment;
const fs = __importStar(require("fs"));
const child_process_1 = require("child_process");
/**
 * JavaDoc コメント文字列（/** ... *\/）をクリーンなテキストに整形する
 */
function cleanDocComment(raw) {
    if (!raw)
        return undefined;
    const cleaned = raw
        .replace(/^\/\*\*|\*\/$/g, "")
        .split("\n")
        .map(line => line.replace(/^\s*\*\s?/, "").trim())
        .filter((line, i, arr) => !(i === 0 && line === "") && !(i === arr.length - 1 && line === ""))
        .join("\n")
        .trim();
    return cleaned || undefined;
}
/**
 * Strips line and block comments from Java source while preserving newlines
 * and keeping string/character literals intact.
 */
function stripJavaComments(source) {
    let out = "";
    let i = 0;
    const len = source.length;
    while (i < len) {
        const ch = source[i];
        const next = source[i + 1];
        // String or char literal
        if (ch === "\"" || ch === "'") {
            const quote = ch;
            out += ch;
            i++;
            while (i < len) {
                const c = source[i];
                out += c;
                if (c === "\\" && i + 1 < len) {
                    i++;
                    out += source[i];
                }
                else if (c === quote) {
                    i++;
                    break;
                }
                i++;
            }
            continue;
        }
        // Line comment
        if (ch === "/" && next === "/") {
            i += 2;
            while (i < len && source[i] !== "\n") {
                i++;
            }
            continue;
        }
        // Block / JavaDoc comment
        if (ch === "/" && next === "*") {
            i += 2;
            while (i < len && !(source[i] === "*" && source[i + 1] === "/")) {
                if (source[i] === "\n") {
                    out += "\n";
                }
                i++;
            }
            i += 2;
            continue;
        }
        out += ch;
        i++;
    }
    return out;
}
/**
 * Checks that curly braces are balanced (and at least one block exists)
 * in comment-stripped Java code, ignoring braces inside string/char literals.
 */
function hasBalancedBraces(codeWithoutComments) {
    let depth = 0;
    let sawOpenBrace = false;
    let i = 0;
    const len = codeWithoutComments.length;
    while (i < len) {
        const ch = codeWithoutComments[i];
        if (ch === "\"" || ch === "'") {
            const quote = ch;
            i++;
            while (i < len) {
                if (codeWithoutComments[i] === "\\" && i + 1 < len) {
                    i += 2;
                    continue;
                }
                if (codeWithoutComments[i] === quote) {
                    i++;
                    break;
                }
                i++;
            }
            continue;
        }
        if (ch === "{") {
            depth++;
            sawOpenBrace = true;
        }
        else if (ch === "}") {
            depth--;
            if (depth < 0)
                return false;
        }
        i++;
    }
    return sawOpenBrace && depth === 0;
}
/**
 * Java ソースコードから SeasarClassIR を抽出するパーサー
 * JavaParser CLI (JAR) が指定/存在する場合はそれを実行し、
 * なければ標準の精密正規表現/トークンアナライザーで構文解析を行う
 */
class SeasarJavaParser {
    jarPath;
    constructor(options) {
        this.jarPath = options?.jarPath;
    }
    /**
     * Java ファイル単体を解析して SeasarClassIR を返す
     */
    parseFile(filePath) {
        const code = fs.readFileSync(filePath, "utf-8");
        return this.parseSource(code, filePath);
    }
    /**
     * Java ソースコード文字列を解析して SeasarClassIR を構築する
     */
    parseSource(source, filePath = "Unknown.java") {
        // 外部 JAR が利用可能な場合は JavaParser CLI を実行
        if (this.jarPath && fs.existsSync(this.jarPath)) {
            try {
                const output = (0, child_process_1.execSync)(`java -jar "${this.jarPath}" "${filePath}"`, {
                    encoding: "utf-8",
                    stdio: ["pipe", "pipe", "ignore"]
                });
                const res = JSON.parse(output);
                if (!res.imports) {
                    const imports = [];
                    const importRegex = /import\s+(?:static\s+)?([a-zA-Z0-9_.*]+)\s*;/g;
                    let importMatch;
                    while ((importMatch = importRegex.exec(source)) !== null) {
                        imports.push(importMatch[1].trim());
                    }
                    res.imports = imports;
                }
                return res;
            }
            catch (e) {
                // フォールバック
                console.warn(`[SeasarJavaParser] JavaParser CLI failed, falling back to builtin parser:`, e);
            }
        }
        return this.parseWithBuiltinAnalyzer(source, filePath);
    }
    /**
     * 内蔵アナライザーによる Java クラス・アノテーション・メソッドの抽出
     */
    parseWithBuiltinAnalyzer(source, filePath) {
        const codeWithoutComments = stripJavaComments(source);
        // 1. パッケージ名
        const packageMatch = codeWithoutComments.match(/package\s+([a-zA-Z0-9_.]+)\s*;/);
        const packageName = packageMatch ? packageMatch[1] : "";
        // 1b. import 文の抽出 (static import, ワイルドカード含む)
        const imports = [];
        const importRegex = /import\s+(?:static\s+)?([a-zA-Z0-9_.*]+)\s*;/g;
        let importMatch;
        while ((importMatch = importRegex.exec(codeWithoutComments)) !== null) {
            imports.push(importMatch[1].trim());
        }
        // 2. クラス名またはインタフェース名
        const classMatch = codeWithoutComments.match(/(?:^|[;\n])\s*(?:@[a-zA-Z0-9_]+(?:\([^)]*\))?\s*)*(?:(?:public|protected|private|abstract|final|static)\s+)*(class|interface)\s+([a-zA-Z_$][a-zA-Z0-9_$]*)(?:\s*<[^{};]+>)?(?:\s+(?:extends|implements)\s+[^{};]+)?\s*\{/m);
        if (!classMatch || !hasBalancedBraces(codeWithoutComments)) {
            throw new Error(`Failed to parse ${filePath}: No valid class or interface declaration found`);
        }
        const isInterface = classMatch[1] === "interface";
        const className = classMatch[2];
        // 3. レイヤー判定 (命名規約 & パッケージ)
        const layer = this.determineLayer(className, packageName);
        // 4. クラスレベル JavaDoc コメントの抽出
        const classDocMatch = source.match(/(\/\*\*([^*]|\*(?!\/))*?\*\/)\s*(?:@[a-zA-Z0-9_]+(?:\([^)]*\))?\s*)*(?:public\s+|abstract\s+|final\s+)*(?:class|interface)\s+[a-zA-Z0-9_]+/);
        const docComment = classDocMatch ? cleanDocComment(classDocMatch[1]) : undefined;
        // 5. クラスアノテーション
        const annotations = [];
        const classAnnotationMatches = source.match(/@([a-zA-Z0-9_]+)(?:\([^)]*\))?\s*(?:public|class|interface)/g);
        if (classAnnotationMatches) {
            for (const m of classAnnotationMatches) {
                const name = m.replace(/@([a-zA-Z0-9_]+).*/, "$1");
                annotations.push(name);
            }
        }
        // 6. フィールド抽出
        const fields = this.extractFields(source);
        // 7. メソッド抽出
        const methods = this.extractMethods(source, className, layer);
        return {
            packageName,
            className,
            isInterface,
            layer,
            annotations,
            fields,
            methods,
            docComment,
            imports,
            sourceFilePath: filePath
        };
    }
    determineLayer(className, packageName) {
        const lowerName = className.toLowerCase();
        const lowerPkg = packageName.toLowerCase();
        if (lowerName.endsWith("action") || lowerPkg.includes(".action"))
            return "action";
        if (lowerName.endsWith("form") || lowerPkg.includes(".form"))
            return "form";
        if (lowerName.endsWith("dto") || lowerPkg.includes(".dto"))
            return "dto";
        if (lowerName.endsWith("logic") || lowerName.endsWith("service") || lowerPkg.includes(".logic") || lowerPkg.includes(".service"))
            return "logic";
        if (lowerName.endsWith("dao") || lowerPkg.includes(".dao"))
            return "dao";
        if (lowerPkg.includes(".entity") || lowerPkg.includes(".bean"))
            return "entity";
        return "other";
    }
    extractFields(source) {
        const fields = [];
        // フィールド宣言をマッチ (JavaDoc, アノテーション, 修飾子, 型, 名前)
        const fieldRegex = /(?:(\/\*\*([^*]|\*(?!\/))*?\*\/)\s*)?(?:((?:@[a-zA-Z0-9_]+(?:\([^)]*\))?\s*)+)\s*)?(public|protected|private)\s+([a-zA-Z0-9_<>,?\s]+)\s+([a-zA-Z0-9_]+)\s*;/g;
        let match;
        while ((match = fieldRegex.exec(source)) !== null) {
            const rawDoc = match[1];
            const annotationPart = match[3] || "";
            const visibility = match[4];
            const type = match[5].trim();
            const name = match[6].trim();
            const isBinding = annotationPart.includes("@Binding") || annotationPart.includes("@Inject") || annotationPart.includes("@Autowired");
            const docComment = cleanDocComment(rawDoc);
            fields.push({
                name,
                type,
                visibility,
                isBinding,
                docComment
            });
        }
        return fields;
    }
    extractMethods(source, className, layer) {
        const methods = [];
        // メソッド宣言をマッチ (JavaDoc, アノテーション, 修飾子, 戻り値型, 名前, 引数)
        const methodRegex = /(?:(\/\*\*([^*]|\*(?!\/))*?\*\/)\s*)?(?:((?:@[a-zA-Z0-9_]+(?:\([^)]*\))?\s*)+)\s*)?(?:public\s+|protected\s+|private\s+)?([a-zA-Z0-9_<>,?\s]+)\s+([a-zA-Z0-9_]+)\s*\(([^)]*)\)\s*(?:throws\s+[^{;]+)?(?:\{|;)/g;
        let match;
        while ((match = methodRegex.exec(source)) !== null) {
            const rawDoc = match[1];
            const annotationPart = match[3] || "";
            let returnType = match[4].trim()
                .replace(/^(?:public|protected|private|static|final|abstract|synchronized)\s+/g, "")
                .trim();
            const name = match[5].trim();
            const paramStr = match[6].trim();
            // コンストラクタや無効な構文を除外
            if (returnType.includes("class") || returnType.includes("interface") || name === "if" || name === "while" || name === "for") {
                continue;
            }
            // @Sql("...") の抽出
            let sqlFile;
            const sqlMatch = annotationPart.match(/@Sql\s*\(\s*["']([^"']+)["']\s*\)/);
            if (sqlMatch) {
                sqlFile = sqlMatch[1];
            }
            // @Transactional の抽出
            const isTransactional = annotationPart.includes("@Transactional") || annotationPart.includes("@Aspect");
            // アノテーションリスト
            const annotations = (annotationPart.match(/@([a-zA-Z0-9_]+)/g) || []).map(a => a.substring(1));
            const docComment = cleanDocComment(rawDoc);
            // パラメータ解析 (ジェネリクス内のカンマ・空白を考慮)
            const parameters = [];
            if (paramStr.length > 0) {
                const rawParams = [];
                let angleDepth = 0;
                let parenDepth = 0;
                let start = 0;
                for (let i = 0; i < paramStr.length; i++) {
                    const ch = paramStr[i];
                    if (ch === "<")
                        angleDepth++;
                    else if (ch === ">")
                        angleDepth = Math.max(0, angleDepth - 1);
                    else if (ch === "(")
                        parenDepth++;
                    else if (ch === ")")
                        parenDepth = Math.max(0, parenDepth - 1);
                    else if (ch === "," && angleDepth === 0 && parenDepth === 0) {
                        rawParams.push(paramStr.slice(start, i));
                        start = i + 1;
                    }
                }
                rawParams.push(paramStr.slice(start));
                for (const raw of rawParams) {
                    const cleaned = raw
                        .replace(/@[a-zA-Z0-9_]+(?:\([^)]*\))?\s*/g, "")
                        .replace(/\bfinal\s+/g, "")
                        .trim();
                    const paramMatch = cleaned.match(/^(.+?)\s+([a-zA-Z0-9_$]+)$/);
                    if (paramMatch) {
                        parameters.push({
                            type: paramMatch[1].trim(),
                            name: paramMatch[2].trim()
                        });
                    }
                }
            }
            // Action レイヤーの場合のエンドポイントおよび HTTP メソッドの推定
            let httpMethod;
            let routePath;
            if (layer === "action") {
                const baseName = className.replace(/(?:Action|Controller)$/, "").replace(/^[A-Z]/, c => c.toLowerCase());
                routePath = name === "index" ? `/${baseName}` : `/${baseName}/${name}`;
                const lower = name.toLowerCase();
                if (/^(?:submit|insert|update|delete|save|post)/.test(lower)) {
                    httpMethod = "POST";
                }
                else if (/^(?:index|show|find|get|list|display)/.test(lower)) {
                    httpMethod = "GET";
                }
                else {
                    httpMethod = "ALL";
                }
            }
            methods.push({
                name,
                returnType,
                parameters,
                sqlFile,
                isTransactional,
                annotations,
                docComment,
                httpMethod,
                routePath
            });
        }
        return methods;
    }
}
exports.SeasarJavaParser = SeasarJavaParser;
//# sourceMappingURL=javaParser.js.map