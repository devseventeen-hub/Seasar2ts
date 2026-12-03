#!/usr/bin/env node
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
exports.generateErrorStub = generateErrorStub;
exports.runConversion = runConversion;
const commander_1 = require("commander");
const fs = __importStar(require("fs"));
const path = __importStar(require("path"));
const javaParser_1 = require("./parser/javaParser");
const tsGenerator_1 = require("./generator/tsGenerator");
const diconGenerator_1 = require("./generator/diconGenerator");
const docGenerator_1 = require("./generator/docGenerator");
const core_1 = require("@seasar2ts/core");
/**
 * 変換失敗時に他のコンポーネントの import 破壊を防ぎ、
 * 手動移植を支援するためのスタブ TypeScript コードを生成する
 */
function generateErrorStub(className, errorMessage, originalSource) {
    const escapedSource = originalSource.replace(/\*\//g, "* /");
    return `/**
 * [CONVERSION FAILED]
 * This file could not be automatically converted by Seasar2ts Converter.
 * 
 * Failure Reason:
 * ${errorMessage}
 * 
 * Please review the original Java source preserved below and port manually.
 */

// Placeholder stub class to allow other components to resolve types
export class ${className} {
  // TODO: Implement ported logic manually
}

/*
==================================================
=== ORIGINAL JAVA SOURCE PRESERVED FOR PORTING ===
==================================================
${escapedSource}
==================================================
*/
`;
}
const program = new commander_1.Command();
program
    .name("seasar2ts")
    .description("Convert Seasar2/S2Dao Java assets to TypeScript")
    .version("0.1.0")
    .argument("[input]", "Input directory containing Java, dicon, and SQL files")
    .argument("[output]", "Output directory for generated TypeScript code and documentation")
    .option("-i, --input <dir>", "Input directory containing Java, dicon, and SQL files")
    .option("-o, --output <dir>", "Output directory for generated TypeScript code and documentation")
    .option("--jar <path>", "Path to JavaParser CLI jar")
    .option("--fail-fast", "Stop conversion immediately upon first error")
    .action((inputArg, outputArg, options) => {
    const input = options.input || inputArg;
    const output = options.output || outputArg;
    if (!input || !output) {
        console.error("error: required option '-i, --input <dir>' or positional arguments [input] [output] not specified");
        process.exit(1);
    }
    const summary = runConversion(input, output, {
        jarPath: options.jar,
        failFast: options.failFast
    });
    if (summary.failedJavaFiles > 0) {
        process.exitCode = 1;
    }
});
function runConversion(inputDir, outputDir, rawOptions) {
    const options = typeof rawOptions === "string" ? { jarPath: rawOptions } : (rawOptions || {});
    const resolvedInput = path.resolve(inputDir);
    const resolvedOutput = path.resolve(outputDir);
    const startTime = Date.now();
    console.log(`[Seasar2ts] Starting conversion...`);
    console.log(`  Input:  ${resolvedInput}`);
    console.log(`  Output: ${resolvedOutput}`);
    const parser = new javaParser_1.SeasarJavaParser({ jarPath: options.jarPath });
    const generator = new tsGenerator_1.SeasarTsGenerator();
    const diconGenerator = new diconGenerator_1.DiconTsGenerator();
    const docGenerator = new docGenerator_1.DocGenerator();
    // ディレクトリ再帰探索
    function findFiles(dir, ext) {
        let results = [];
        if (!fs.existsSync(dir))
            return results;
        const entries = fs.readdirSync(dir, { withFileTypes: true });
        for (const entry of entries) {
            const fullPath = path.join(dir, entry.name);
            if (entry.isDirectory()) {
                results = results.concat(findFiles(fullPath, ext));
            }
            else if (entry.isFile() && entry.name.endsWith(ext)) {
                results.push(fullPath);
            }
        }
        return results;
    }
    const javaFiles = findFiles(resolvedInput, ".java");
    const sqlFiles = findFiles(resolvedInput, ".sql");
    const diconFiles = findFiles(resolvedInput, ".dicon");
    console.log(`[Seasar2ts] Found ${javaFiles.length} Java files, ${sqlFiles.length} SQL files, ${diconFiles.length} dicon files.`);
    // 出力先ディレクトリ構造の作成 (src/ と docs/)
    const srcDir = path.join(resolvedOutput, "src");
    const entityDir = path.join(srcDir, "entity");
    const daoDir = path.join(srcDir, "dao");
    const logicDir = path.join(srcDir, "logic");
    const actionDir = path.join(srcDir, "action");
    const diconOutputDir = path.join(srcDir, "dicon");
    const sqlOutputDir = path.join(srcDir, "sql");
    const docsDir = path.join(resolvedOutput, "docs");
    for (const d of [entityDir, daoDir, logicDir, actionDir, diconOutputDir, sqlOutputDir, docsDir]) {
        fs.mkdirSync(d, { recursive: true });
    }
    const parsedClassIRs = [];
    const errors = [];
    let succeededJavaFiles = 0;
    let failedJavaFiles = 0;
    const parseResults = [];
    // Pass 1: Parse all Java files into IR representations
    for (const jFile of javaFiles) {
        const rawJavaCode = fs.readFileSync(jFile, "utf-8");
        const simpleClassName = path.basename(jFile, ".java");
        try {
            const ir = parser.parseSource(rawJavaCode, jFile);
            parsedClassIRs.push(ir);
            parseResults.push({ jFile, rawJavaCode, simpleClassName, ir });
        }
        catch (err) {
            parseResults.push({ jFile, rawJavaCode, simpleClassName, parseError: err });
        }
    }
    // Build project-wide symbol table for inter-class import resolution
    const knownClasses = new Map();
    for (const ir of parsedClassIRs) {
        const info = {
            className: ir.className,
            packageName: ir.packageName,
            layer: ir.layer
        };
        knownClasses.set(ir.className, info);
        if (ir.packageName) {
            knownClasses.set(`${ir.packageName}.${ir.className}`, info);
        }
    }
    const generatorContext = { knownClasses };
    // Pass 2: Generate TypeScript code with full symbol table context
    for (const item of parseResults) {
        const { jFile, rawJavaCode, simpleClassName, ir, parseError } = item;
        const relPath = path.relative(resolvedInput, jFile);
        if (parseError) {
            failedJavaFiles++;
            const errMsg = parseError.message || String(parseError);
            console.error(`  ✖ Failed: ${relPath}`);
            console.error(`    Reason: ${errMsg}`);
            errors.push({
                filePath: jFile,
                className: simpleClassName,
                phase: "parse",
                message: errMsg
            });
            if (options.failFast) {
                throw new Error(`[Seasar2ts] Fail-fast triggered on ${relPath}: ${errMsg}`);
            }
            // Generate error fallback stub preserving the original Java source
            try {
                const stubCode = generateErrorStub(simpleClassName, errMsg, rawJavaCode);
                const stubPath = path.join(logicDir, `${simpleClassName}.ts`);
                fs.writeFileSync(stubPath, stubCode, "utf-8");
                console.log(`  ⚠ Fallback stub written to: ${path.relative(resolvedOutput, stubPath)}`);
            }
            catch (stubErr) {
                console.error(`  ✖ Failed to write fallback stub for ${simpleClassName}:`, stubErr?.message || String(stubErr));
            }
            continue;
        }
        if (!ir)
            continue;
        try {
            const tsCode = generator.generateClassCode(ir, generatorContext);
            let targetDir = logicDir;
            if (ir.layer === "entity")
                targetDir = entityDir;
            else if (ir.layer === "dao")
                targetDir = daoDir;
            else if (ir.layer === "action" || ir.layer === "form" || ir.layer === "dto")
                targetDir = actionDir;
            const outPath = path.join(targetDir, `${ir.className}.ts`);
            fs.writeFileSync(outPath, tsCode, "utf-8");
            console.log(`  ✔ Generated: ${path.relative(resolvedOutput, outPath)} (${ir.layer})`);
            succeededJavaFiles++;
        }
        catch (err) {
            failedJavaFiles++;
            const errMsg = err?.message || String(err);
            console.error(`  ✖ Failed: ${relPath}`);
            console.error(`    Reason: ${errMsg}`);
            errors.push({
                filePath: jFile,
                className: simpleClassName,
                phase: "generate",
                message: errMsg
            });
            if (options.failFast) {
                throw new Error(`[Seasar2ts] Fail-fast triggered on ${relPath}: ${errMsg}`);
            }
            // Generate error fallback stub preserving the original Java source
            try {
                const stubCode = generateErrorStub(simpleClassName, errMsg, rawJavaCode);
                const stubPath = path.join(logicDir, `${simpleClassName}.ts`);
                fs.writeFileSync(stubPath, stubCode, "utf-8");
                console.log(`  ⚠ Fallback stub written to: ${path.relative(resolvedOutput, stubPath)}`);
            }
            catch (stubErr) {
                console.error(`  ✖ Failed to write fallback stub for ${simpleClassName}:`, stubErr?.message || String(stubErr));
            }
        }
    }
    // 2. SQL ファイルのコピー
    for (const sFile of sqlFiles) {
        const destSql = path.join(sqlOutputDir, path.basename(path.dirname(sFile)), path.basename(sFile));
        fs.mkdirSync(path.dirname(destSql), { recursive: true });
        fs.copyFileSync(sFile, destSql);
        console.log(`  ✔ Copied SQL: ${path.relative(resolvedOutput, destSql)}`);
    }
    // 3. dicon からの TS 設定コード生成と DataSource 設定抽出
    const classImports = {};
    for (const ir of parsedClassIRs) {
        let layerDir = "logic";
        if (ir.layer === "entity")
            layerDir = "entity";
        else if (ir.layer === "dao")
            layerDir = "dao";
        else if (ir.layer === "action" || ir.layer === "form" || ir.layer === "dto")
            layerDir = "action";
        const relativeImport = `../${layerDir}/${ir.className}`;
        classImports[ir.className] = relativeImport;
        if (ir.packageName) {
            classImports[`${ir.packageName}.${ir.className}`] = relativeImport;
        }
    }
    let dbConfig;
    for (const dFile of diconFiles) {
        try {
            const diconDef = (0, core_1.parseDiconFile)(dFile);
            const ds = (0, core_1.extractDataSourceConfig)(diconDef);
            if (ds && ds.dbType !== "unknown" && !dbConfig) {
                dbConfig = ds;
                console.log(`  ✔ Detected DataSource in ${path.basename(dFile)}: ${ds.dbType} (${ds.url || ds.driverClassName || ""})`);
            }
            // 各 dicon ファイルから configureXxxContainer を生成
            const diconTsCode = diconGenerator.generate(diconDef, {
                classImports,
                declareMissingClasses: true
            });
            const outDiconPath = path.join(diconOutputDir, `${path.basename(dFile)}.ts`);
            fs.writeFileSync(outDiconPath, diconTsCode, "utf-8");
            console.log(`  ✔ Generated: ${path.relative(resolvedOutput, outDiconPath)}`);
        }
        catch (e) {
            console.warn(`  ⚠ Failed to parse dicon ${path.basename(dFile)}:`, e?.message);
        }
    }
    // container.ts の生成
    const containerCode = generator.generateContainerBootstrap({
        dbConfig,
        diconFiles: diconFiles.map(f => path.basename(f))
    });
    fs.writeFileSync(path.join(srcDir, "container.ts"), containerCode, "utf-8");
    console.log(`  ✔ Generated: src/container.ts`);
    // 4. docs/ 仕様ドキュメントの自動生成 (API & Type Catalog, OpenAPI JSON)
    const catalogMd = docGenerator.generateApiCatalogMarkdown(parsedClassIRs);
    const catalogPath = path.join(docsDir, "api-catalog.md");
    fs.writeFileSync(catalogPath, catalogMd, "utf-8");
    console.log(`  ✔ Generated: docs/api-catalog.md`);
    const specJson = docGenerator.generateApiSpecJson(parsedClassIRs);
    const specPath = path.join(docsDir, "api-spec.json");
    fs.writeFileSync(specPath, specJson, "utf-8");
    console.log(`  ✔ Generated: docs/api-spec.json`);
    const durationMs = Date.now() - startTime;
    console.log(`\n==================================================`);
    console.log(`  Seasar2ts Conversion Summary`);
    console.log(`==================================================`);
    console.log(`  Java Files:   ${succeededJavaFiles} succeeded, ${failedJavaFiles} failed (${javaFiles.length} total)`);
    console.log(`  SQL Files:    ${sqlFiles.length} copied`);
    console.log(`  Dicon Files:  ${diconFiles.length} processed`);
    console.log(`  Duration:     ${durationMs}ms`);
    if (errors.length > 0) {
        console.log(`\n  Failed Files (${errors.length}):`);
        for (const e of errors) {
            console.log(`    - ${path.relative(resolvedInput, e.filePath)}: ${e.message}`);
        }
        console.log(`\n  ⚠ Some files failed conversion. Fallback stubs with original sources were generated.`);
    }
    else {
        console.log(`\n  🎉 Conversion completed successfully with zero errors!`);
    }
    console.log(`==================================================`);
    return {
        totalJavaFiles: javaFiles.length,
        succeededJavaFiles,
        failedJavaFiles,
        copiedSqlFiles: sqlFiles.length,
        processedDiconFiles: diconFiles.length,
        errors,
        durationMs
    };
}
if (require.main === module) {
    program.parse(process.argv);
}
//# sourceMappingURL=cli.js.map