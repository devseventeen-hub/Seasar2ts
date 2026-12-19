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
exports.SeasarTsGenerator = void 0;
exports.mapJavaTypeToTs = mapJavaTypeToTs;
exports.isBuiltinType = isBuiltinType;
exports.extractCustomTypeNames = extractCustomTypeNames;
exports.isStandardJavaType = isStandardJavaType;
exports.isStandardJavaPackage = isStandardJavaPackage;
exports.collectReferencedTypes = collectReferencedTypes;
exports.resolveImports = resolveImports;
const path = __importStar(require("path"));
/**
 * Maps Java types to TypeScript types, handling collections, generics, primitives,
 * standard Java library types, and servlet/framework types pragmatically.
 */
function mapJavaTypeToTs(javaType) {
    const trimmed = javaType.trim();
    // Strip generic wildcards like '? extends Foo' -> 'Foo', '?' -> 'any'
    if (trimmed === "?")
        return "any";
    if (trimmed.startsWith("? extends ")) {
        return mapJavaTypeToTs(trimmed.substring(10));
    }
    if (trimmed.startsWith("? super ")) {
        return "any";
    }
    // Map / HashMap / etc.: Map<K, V> -> Record<string, V_TS>
    const mapPrefix = trimmed.match(/^(?:Map|HashMap|LinkedHashMap|TreeMap|ConcurrentHashMap)<(.+)>$/);
    if (mapPrefix) {
        const innerArgs = splitTopLevelGenericArgs(mapPrefix[1]);
        if (innerArgs.length >= 2) {
            const valType = mapJavaTypeToTs(innerArgs[1]);
            return `Record<string, ${valType}>`;
        }
    }
    if (/^(?:Map|HashMap|LinkedHashMap|TreeMap|ConcurrentHashMap)$/.test(trimmed)) {
        return "Record<string, any>";
    }
    // Arrays / Lists / Collections / Sets
    if (trimmed === "byte[]" || trimmed === "Byte[]") {
        return "Uint8Array";
    }
    const listMatch = trimmed.match(/^(?:List|ArrayList|LinkedList|Collection|Set|HashSet|TreeSet|LinkedHashSet)<(.+)>$/);
    if (listMatch) {
        return `${mapJavaTypeToTs(listMatch[1])}[]`;
    }
    if (trimmed.endsWith("[]")) {
        return `${mapJavaTypeToTs(trimmed.slice(0, -2))}[]`;
    }
    // Optional<T> -> T | null
    const optMatch = trimmed.match(/^(?:Optional|OptionalDouble|OptionalInt|OptionalLong)<(.+)>$/);
    if (optMatch) {
        return `${mapJavaTypeToTs(optMatch[1])} | null`;
    }
    // Primitives & Numeric Types
    switch (trimmed) {
        case "int":
        case "Integer":
        case "long":
        case "Long":
        case "short":
        case "Short":
        case "byte":
        case "Byte":
        case "double":
        case "Double":
        case "float":
        case "Float":
        case "BigDecimal":
        case "BigInteger":
        case "Number":
            return "number";
        case "String":
        case "char":
        case "Character":
        case "CharSequence":
        case "StringBuilder":
        case "StringBuffer":
            return "string";
        case "boolean":
        case "Boolean":
            return "boolean";
        case "Date":
        case "Timestamp":
        case "Time":
        case "Calendar":
        case "LocalDate":
        case "LocalDateTime":
        case "LocalTime":
        case "ZonedDateTime":
        case "java.util.Date":
        case "java.sql.Date":
        case "java.sql.Timestamp":
            return "Date";
        case "void":
        case "Void":
            return "void";
        case "Object":
            return "any";
        case "Exception":
        case "Throwable":
        case "Error":
            return "Error";
        // Servlet / Web Context types (SA-Struts & Servlet API)
        case "HttpServletRequest":
        case "HttpServletResponse":
        case "HttpSession":
        case "ServletContext":
        case "ServletConfig":
        case "ActionMessages":
        case "ActionErrors":
        case "ActionMapping":
        case "ActionForward":
        case "S2Container":
        case "SingletonS2Container":
        case "ComponentDef":
            return "any";
        default:
            // Strip Java package prefix if any (e.g. com.example.entity.User -> User)
            if (trimmed.includes(".") && !trimmed.includes("<")) {
                return trimmed.split(".").pop();
            }
            return trimmed;
    }
}
function isBuiltinType(typeName) {
    const trimmed = typeName.trim();
    if (trimmed.endsWith("[]") || trimmed.startsWith("Record<") || trimmed.startsWith("Map<") || trimmed.includes(" | null")) {
        return true;
    }
    return [
        "number",
        "string",
        "boolean",
        "void",
        "any",
        "Date",
        "unknown",
        "never",
        "undefined",
        "null",
        "Uint8Array",
        "Buffer",
        "Error"
    ].includes(trimmed);
}
/**
 * Recursively extracts custom (non-builtin, non-standard-Java) type identifiers
 * from a Java type expression such as `Map<String, User>`, `Optional<List<Order>>`,
 * or `User[]`.
 */
function extractCustomTypeNames(javaType) {
    const results = new Set();
    function visit(raw) {
        let trimmed = raw.trim();
        if (!trimmed || trimmed === "?")
            return;
        if (trimmed.startsWith("? extends ")) {
            visit(trimmed.substring(10));
            return;
        }
        if (trimmed.startsWith("? super ")) {
            return;
        }
        while (trimmed.endsWith("[]")) {
            trimmed = trimmed.slice(0, -2).trim();
        }
        const genericIdx = trimmed.indexOf("<");
        if (genericIdx !== -1 && trimmed.endsWith(">")) {
            const outer = trimmed.slice(0, genericIdx).trim();
            const inner = trimmed.slice(genericIdx + 1, -1);
            // Check outer wrapper if it is not a standard Java container
            visit(outer);
            // Split top-level comma-separated generic type arguments
            let depth = 0;
            let start = 0;
            for (let i = 0; i < inner.length; i++) {
                const ch = inner[i];
                if (ch === "<")
                    depth++;
                else if (ch === ">")
                    depth--;
                else if (ch === "," && depth === 0) {
                    visit(inner.slice(start, i));
                    start = i + 1;
                }
            }
            visit(inner.slice(start));
            return;
        }
        const simpleName = trimmed.includes(".") ? trimmed.split(".").pop().trim() : trimmed;
        const mapped = mapJavaTypeToTs(simpleName);
        if (mapped &&
            !isBuiltinType(mapped) &&
            !isStandardJavaType(simpleName) &&
            /^[a-zA-Z_$][a-zA-Z0-9_$]*$/.test(mapped)) {
            results.add(mapped);
        }
    }
    visit(javaType);
    return Array.from(results);
}
function isStandardJavaType(typeName) {
    const stdTypes = new Set([
        "HttpServletRequest",
        "HttpServletResponse",
        "HttpSession",
        "ServletContext",
        "ServletConfig",
        "ActionMessages",
        "ActionErrors",
        "ActionMapping",
        "ActionForward",
        "S2Container",
        "SingletonS2Container",
        "ComponentDef",
        "Container",
        "Map",
        "HashMap",
        "LinkedHashMap",
        "TreeMap",
        "ConcurrentHashMap",
        "List",
        "ArrayList",
        "LinkedList",
        "Set",
        "HashSet",
        "TreeSet",
        "LinkedHashSet",
        "Collection",
        "Iterator",
        "Enumeration",
        "Optional",
        "OptionalInt",
        "OptionalLong",
        "OptionalDouble",
        "Date",
        "Timestamp",
        "Time",
        "Calendar",
        "LocalDate",
        "LocalDateTime",
        "LocalTime",
        "ZonedDateTime",
        "BigDecimal",
        "BigInteger",
        "Number",
        "File",
        "InputStream",
        "OutputStream",
        "Reader",
        "Writer",
        "Exception",
        "Throwable",
        "Error",
        "Object",
        "String",
        "Integer",
        "Long",
        "Boolean",
        "Double",
        "Float",
        "Short",
        "Byte",
        "Character"
    ]);
    return stdTypes.has(typeName);
}
function splitTopLevelGenericArgs(inner) {
    const parts = [];
    let depth = 0;
    let start = 0;
    for (let i = 0; i < inner.length; i++) {
        const ch = inner[i];
        if (ch === "<")
            depth++;
        else if (ch === ">")
            depth = Math.max(0, depth - 1);
        else if (ch === "," && depth === 0) {
            parts.push(inner.slice(start, i).trim());
            start = i + 1;
        }
    }
    parts.push(inner.slice(start).trim());
    return parts;
}
function isStandardJavaPackage(fqn) {
    return (fqn.startsWith("java.") ||
        fqn.startsWith("javax.") ||
        fqn.startsWith("jakarta.") ||
        fqn.startsWith("org.seasar.") ||
        fqn.startsWith("org.apache.struts."));
}
/**
 * Collects unique custom TypeScript type names referenced by a class IR.
 */
function collectReferencedTypes(ir, options = {}) {
    const referenced = new Set();
    if (options.includeFields) {
        for (const f of ir.fields) {
            for (const t of extractCustomTypeNames(f.type)) {
                referenced.add(t);
            }
        }
    }
    if (options.includeReturnTypes || options.includeParameters) {
        for (const m of ir.methods) {
            if (options.includeReturnTypes) {
                for (const t of extractCustomTypeNames(m.returnType)) {
                    referenced.add(t);
                }
            }
            if (options.includeParameters) {
                for (const p of m.parameters) {
                    for (const t of extractCustomTypeNames(p.type)) {
                        referenced.add(t);
                    }
                }
            }
        }
    }
    return referenced;
}
/**
 * Computes a relative TypeScript import path between two component layers.
 */
function buildLayerImportPath(fromLayer, targetLayer, targetClassName) {
    const toDir = (layer) => {
        if (layer === "entity")
            return "entity";
        if (layer === "dao")
            return "dao";
        if (layer === "action" || layer === "form" || layer === "dto")
            return "action";
        return "logic";
    };
    const currentDir = toDir(fromLayer);
    const targetDir = toDir(targetLayer);
    return currentDir === targetDir ? `./${targetClassName}` : `../${targetDir}/${targetClassName}`;
}
/**
 * Resolves TypeScript imports for a class, distinguishing between project-internal classes,
 * standard Java runtime packages, and external third-party libraries.
 */
function resolveImports(ir, referencedTypes, context) {
    const importLines = [];
    const todoComments = [];
    const resolvedClasses = new Set();
    const innerClassNames = new Set((ir.innerClasses || []).map(ic => ic.className));
    // 1. Process explicit Java import declarations
    if (ir.imports && ir.imports.length > 0) {
        for (const rawImport of ir.imports) {
            if (rawImport.endsWith(".*")) {
                const pkgPrefix = rawImport.slice(0, -2);
                const isInternalPkg = context?.knownClasses
                    ? Array.from(context.knownClasses.values()).some(c => c.packageName === pkgPrefix)
                    : false;
                if (!isStandardJavaPackage(rawImport) && !isInternalPkg) {
                    todoComments.push(`// TODO: [Seasar2ts] External Java wildcard import '${rawImport}' could not be resolved automatically.`);
                }
                continue;
            }
            const simpleName = rawImport.split(".").pop();
            if (isStandardJavaPackage(rawImport) || isStandardJavaType(simpleName)) {
                // Standard Java library or framework package -> do not import locally
                continue;
            }
            const targetClass = context?.knownClasses?.get(rawImport) || context?.knownClasses?.get(simpleName);
            if (targetClass) {
                if (targetClass.className !== ir.className && !resolvedClasses.has(targetClass.className)) {
                    const relPath = buildLayerImportPath(ir.layer, targetClass.layer, targetClass.className);
                    importLines.push(`import { ${targetClass.className} } from "${relPath}";`);
                    resolvedClasses.add(targetClass.className);
                }
            }
            else {
                // External third-party package
                todoComments.push(`// TODO: [Seasar2ts] External Java import '${rawImport}' could not be resolved. Please install an equivalent npm package or implement manually.`);
            }
        }
    }
    // 2. Resolve referenced types from fields, methods, parameters
    for (const rawType of referencedTypes) {
        const cleanType = rawType.replace(/(\[\])+$/, "").trim();
        if (!cleanType ||
            isBuiltinType(cleanType) ||
            isStandardJavaType(cleanType) ||
            cleanType === ir.className ||
            innerClassNames.has(cleanType)) {
            continue;
        }
        if (resolvedClasses.has(cleanType)) {
            continue;
        }
        const targetClass = context?.knownClasses?.get(cleanType);
        if (targetClass) {
            const relPath = buildLayerImportPath(ir.layer, targetClass.layer, targetClass.className);
            importLines.push(`import { ${targetClass.className} } from "${relPath}";`);
            resolvedClasses.add(targetClass.className);
        }
        else {
            // Fallback heuristics when running standalone without project context
            let guessedLayer = "entity";
            if (cleanType.endsWith("Dao"))
                guessedLayer = "dao";
            else if (cleanType.endsWith("Service") || cleanType.endsWith("Logic"))
                guessedLayer = "logic";
            else if (cleanType.endsWith("Form") || cleanType.endsWith("Dto"))
                guessedLayer = "form";
            const relPath = buildLayerImportPath(ir.layer, guessedLayer, cleanType);
            importLines.push(`import { ${cleanType} } from "${relPath}";`);
            resolvedClasses.add(cleanType);
        }
    }
    return { importLines, todoComments };
}
/**
 * SeasarClassIR から TypeScript コードを生成するジェネレータ
 */
const actionGenerator_1 = require("./actionGenerator");
class SeasarTsGenerator {
    actionGenerator = new actionGenerator_1.ActionTsGenerator();
    /**
     * クラスIRの種類に応じて適切な TS コードを生成する
     */
    generateClassCode(ir, context) {
        let mainCode;
        if (ir.isEnum) {
            mainCode = this.generateEnumCode(ir);
        }
        else {
            switch (ir.layer) {
                case "entity":
                    mainCode = this.generateEntityCode(ir, context);
                    break;
                case "dao":
                    mainCode = this.generateDaoCode(ir, context);
                    break;
                case "action":
                    mainCode = this.actionGenerator.generateActionCode(ir, context);
                    break;
                case "form":
                case "dto":
                    mainCode = this.actionGenerator.generateFormCode(ir, context);
                    break;
                case "logic":
                default:
                    mainCode = this.generateServiceCode(ir, context);
                    break;
            }
        }
        if (ir.innerClasses && ir.innerClasses.length > 0) {
            const innerSnippets = ir.innerClasses.map(ic => this.generateInnerTypeCode(ic));
            return `${mainCode}\n\n${innerSnippets.join("\n\n")}`;
        }
        return mainCode;
    }
    /**
     * Enum の TypeScript コード生成
     */
    generateEnumCode(ir) {
        const lines = [];
        if (ir.docComment) {
            lines.push(`/**`);
            for (const l of ir.docComment.split("\n")) {
                lines.push(` * ${l.trim()}`);
            }
            lines.push(` */`);
        }
        else {
            lines.push(`// Generated by Seasar2ts from ${ir.className}.java`);
        }
        lines.push(`export enum ${ir.className} {`);
        for (const c of ir.enumConstants || []) {
            lines.push(`  ${c} = "${c}",`);
        }
        lines.push(`}`);
        return lines.join("\n");
    }
    generateInnerTypeCode(ir) {
        if (ir.isEnum) {
            return this.generateEnumCode(ir);
        }
        const lines = [];
        lines.push(`// Inner type: ${ir.className}`);
        lines.push(`export class ${ir.className} {`);
        for (const field of ir.fields) {
            const tsType = mapJavaTypeToTs(field.type);
            lines.push(`  ${field.visibility} ${field.name}!: ${tsType};`);
        }
        for (const method of ir.methods) {
            const tsReturnType = mapJavaTypeToTs(method.returnType);
            const paramsDecl = method.parameters
                .map(p => `${p.name}: ${mapJavaTypeToTs(p.type)}`)
                .join(", ");
            lines.push(`  ${method.name}(${paramsDecl}): ${tsReturnType} {`);
            lines.push(`    // TODO: implement inner method logic ported from Java`);
            if (tsReturnType === "number")
                lines.push(`    return 0;`);
            else if (tsReturnType === "string")
                lines.push(`    return "";`);
            else if (tsReturnType === "boolean")
                lines.push(`    return false;`);
            else if (tsReturnType !== "void")
                lines.push(`    return null as any;`);
            lines.push(`  }`);
        }
        lines.push(`}`);
        return lines.join("\n");
    }
    /**
     * Entity / POJO Bean の TypeScript コード生成
     */
    generateEntityCode(ir, context) {
        const lines = [];
        const referencedTypes = collectReferencedTypes(ir, { includeFields: true });
        const { importLines, todoComments } = resolveImports(ir, referencedTypes, context);
        for (const comment of todoComments) {
            lines.push(comment);
        }
        for (const imp of importLines) {
            lines.push(imp);
        }
        if (importLines.length > 0 || todoComments.length > 0) {
            lines.push(``);
        }
        lines.push(`// Generated by Seasar2ts from ${ir.className}.java`);
        lines.push(`export class ${ir.className} {`);
        for (const field of ir.fields) {
            const tsType = mapJavaTypeToTs(field.type);
            lines.push(`  ${field.name}!: ${tsType};`);
        }
        lines.push(`}`);
        return lines.join("\n");
    }
    /**
     * S2Dao (Interface / Class) の TypeScript 具象クラスコード生成
     * SQL-first と 自動クエリ生成 (AutoSqlGenerator) のハイブリッドコードを出力
     */
    generateDaoCode(ir, context) {
        const lines = [];
        // 参照しているカスタム型（Entity等）を収集してインポート
        const referencedTypes = collectReferencedTypes(ir, { includeReturnTypes: true, includeParameters: true });
        const { importLines, todoComments } = resolveImports(ir, referencedTypes, context);
        lines.push(`import { injectable, inject } from "inversify";`);
        lines.push(`import { Database, executeAutoOrFileQuery } from "@seasar2ts/core";`);
        for (const comment of todoComments) {
            lines.push(comment);
        }
        for (const imp of importLines) {
            lines.push(imp);
        }
        lines.push(``);
        lines.push(`// Generated by Seasar2ts for S2Dao: ${ir.className}`);
        lines.push(`@injectable()`);
        lines.push(`export class ${ir.className} {`);
        lines.push(`  constructor(`);
        lines.push(`    @inject("Database") private db: Database`);
        lines.push(`  ) {}`);
        lines.push(``);
        for (const method of ir.methods) {
            const tsReturnType = mapJavaTypeToTs(method.returnType);
            const baseType = tsReturnType.replace(/ \| null$/, "").replace(/(\[\])+$/, "").trim();
            const paramsDecl = method.parameters
                .map(p => `${p.name}: ${mapJavaTypeToTs(p.type)}`)
                .join(", ");
            const sqlPath = method.sqlFile
                ? `"${method.sqlFile}"`
                : `"${ir.className.toLowerCase().replace(/dao$/, "")}/${method.name}.sql"`;
            const entityArg = !isBuiltinType(baseType) && /^[a-zA-Z_$][a-zA-Z0-9_$]*$/.test(baseType)
                ? baseType
                : "undefined";
            const paramArgsList = method.parameters.map(p => p.name).join(", ");
            const paramNamesList = method.parameters.map(p => `"${p.name}"`).join(", ");
            lines.push(`  async ${method.name}(${paramsDecl}): Promise<${tsReturnType}> {`);
            lines.push(`    return await executeAutoOrFileQuery({`);
            lines.push(`      db: this.db,`);
            lines.push(`      daoName: "${ir.className}",`);
            lines.push(`      methodName: "${method.name}",`);
            lines.push(`      sqlRelativePath: ${sqlPath},`);
            lines.push(`      args: [${paramArgsList}],`);
            lines.push(`      paramNames: [${paramNamesList}],`);
            lines.push(`      entityClass: ${entityArg} as any`);
            lines.push(`    });`);
            lines.push(`  }`);
            lines.push(``);
        }
        lines.push(`}`);
        return lines.join("\n");
    }
    /**
     * Action / Logic クラスの TypeScript コード生成 (Constructor Injection 化)
     */
    generateServiceCode(ir, context) {
        const lines = [];
        // 参照している型・インジェクション対象を収集
        const referencedTypes = collectReferencedTypes(ir, {
            includeFields: true,
            includeReturnTypes: true,
            includeParameters: true
        });
        const { importLines, todoComments } = resolveImports(ir, referencedTypes, context);
        lines.push(`import { injectable, inject } from "inversify";`);
        for (const comment of todoComments) {
            lines.push(comment);
        }
        for (const imp of importLines) {
            lines.push(imp);
        }
        lines.push(``);
        lines.push(`// Generated by Seasar2ts for: ${ir.className}`);
        lines.push(`@injectable()`);
        lines.push(`export class ${ir.className} {`);
        // Binding 対象のフィールドをコンストラクタ引数に変換
        const bindingFields = ir.fields.filter(f => f.isBinding);
        const normalFields = ir.fields.filter(f => !f.isBinding);
        if (bindingFields.length > 0) {
            lines.push(`  constructor(`);
            const ctorParams = bindingFields.map(f => {
                const tsType = mapJavaTypeToTs(f.type);
                const token = f.type.includes(".") ? f.type.split(".").pop().trim() : f.type;
                return `    @inject("${token}") private ${f.name}: ${tsType}`;
            });
            lines.push(ctorParams.join(",\n"));
            lines.push(`  ) {}`);
            lines.push(``);
        }
        else {
            lines.push(`  constructor() {}`);
            lines.push(``);
        }
        for (const field of normalFields) {
            const tsType = mapJavaTypeToTs(field.type);
            lines.push(`  ${field.visibility} ${field.name}!: ${tsType};`);
        }
        for (const method of ir.methods) {
            const tsReturnType = mapJavaTypeToTs(method.returnType);
            const paramsDecl = method.parameters
                .map(p => `${p.name}: ${mapJavaTypeToTs(p.type)}`)
                .join(", ");
            const isAsync = method.isTransactional ? "async " : "";
            const returnPromise = method.isTransactional && !tsReturnType.startsWith("Promise<")
                ? `Promise<${tsReturnType}>`
                : tsReturnType;
            lines.push(`  ${isAsync}${method.name}(${paramsDecl}): ${returnPromise} {`);
            lines.push(`    // TODO: implement business logic ported from Java`);
            if (tsReturnType === "number")
                lines.push(`    return 0;`);
            else if (tsReturnType === "string")
                lines.push(`    return "";`);
            else if (tsReturnType === "boolean")
                lines.push(`    return false;`);
            else if (tsReturnType !== "void")
                lines.push(`    return null as any;`);
            lines.push(`  }`);
            lines.push(``);
        }
        lines.push(`}`);
        return lines.join("\n");
    }
    /**
     * アプリケーション全体のコンテナ初期化スクリプト (container.ts) を生成する
     * S2HierarchicalContainer (階層コンテナ) および プラガブル DB Driver をサポート
     */
    generateContainerBootstrap(options) {
        const dbConfig = options?.dbConfig;
        const diconFiles = options?.diconFiles || [];
        let driverImport = "MockDatabase";
        let dbInitCode = "  const db = dbInstance || new MockDatabase();";
        if (dbConfig?.dbType === "postgresql") {
            driverImport = "PostgresDriver";
            const host = dbConfig.host || "localhost";
            const port = dbConfig.port || 5432;
            const database = dbConfig.database || "app";
            const user = dbConfig.user || "postgres";
            const password = dbConfig.password || "";
            dbInitCode = `  const db = dbInstance || new PostgresDriver({
    host: process.env.DB_HOST || "${host}",
    port: parseInt(process.env.DB_PORT || "${port}", 10),
    database: process.env.DB_NAME || "${database}",
    user: process.env.DB_USER || "${user}",
    password: process.env.DB_PASSWORD || "${password}"
  });`;
        }
        else if (dbConfig?.dbType === "sqlite") {
            driverImport = "SQLiteDriver";
            const filename = dbConfig.database || "data.db";
            dbInitCode = `  const db = dbInstance || new SQLiteDriver({
    filename: process.env.DB_FILE || "${filename}"
  });`;
        }
        // dicon の検出とインポート・適用コード生成
        let diconImport = "";
        let diconConfigCode = "";
        const hasAppDicon = diconFiles.some(f => path.basename(f).startsWith("app.dicon"));
        if (hasAppDicon) {
            diconImport = `\nimport { configureAppContainer } from "./dicon/app.dicon";`;
            diconConfigCode = `\n  // 3. dicon コンテナ構成の適用 (AOP, インクルード, コンポーネント登録)\n  configureAppContainer(rootContainer);\n`;
        }
        else if (diconFiles.length > 0) {
            const imports = [];
            const calls = [];
            for (const f of diconFiles) {
                const baseName = path.basename(f).replace(/\.dicon(\.ts)?$/, "");
                const funcName = `configure${baseName.charAt(0).toUpperCase() + baseName.slice(1)}Container`;
                imports.push(`import { ${funcName} } from "./dicon/${baseName}.dicon";`);
                calls.push(`  ${funcName}(rootContainer);`);
            }
            diconImport = `\n` + imports.join("\n");
            diconConfigCode = `\n  // 3. dicon コンテナ構成の適用\n` + calls.join("\n") + `\n`;
        }
        return `import "reflect-metadata";
import * as path from "path";
import {
  S2HierarchicalContainer,
  autoBind,
  applyInterceptors,
  applyPointcutAdvisors,
  PointcutAdvisor,
  TxInterceptor,
  LogInterceptor,
  ${driverImport},
  Database
} from "@seasar2ts/core";${diconImport}

export function initContainer(dbInstance?: Database): S2HierarchicalContainer {
  // 1. Root コンテナの生成 (共通リソース・DAO層)
  const rootContainer = new S2HierarchicalContainer("root");

${dbInitCode}
  rootContainer.bind<Database>("Database").toConstantValue(db);

  // 2. 共通 Interceptor の登録
  const txInterceptor = new TxInterceptor(db);
  const logInterceptor = new LogInterceptor();
  rootContainer.bind("TxInterceptor").toConstantValue(txInterceptor);
  rootContainer.bind("LogInterceptor").toConstantValue(logInterceptor);
${diconConfigCode}
  const baseDir = __dirname;

  // Root コンテナに DAO を自動登録
  rootContainer.autoBind({ baseDir: path.join(baseDir, "dao") });

  // 4. Web 用子コンテナの生成 (Action / Logic 層)
  const webContainer = rootContainer.createChild("web");
  webContainer.autoBind({ baseDir: path.join(baseDir, "logic") });
  webContainer.autoBind({ baseDir: path.join(baseDir, "action") });

  return rootContainer;
}
`;
    }
}
exports.SeasarTsGenerator = SeasarTsGenerator;
//# sourceMappingURL=tsGenerator.js.map