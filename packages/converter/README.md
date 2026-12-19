# Seasar2ts Converter

This package provides the conversion tools to migrate Seasar2/S2Dao assets to the Seasar2ts framework.

## Overview
The converter is designed to automate the transition from a Java-based Seasar2 environment to a TypeScript-based Seasar2ts environment. Beyond simple syntax translation, it maps the structural essence of the original framework into the new one, including **dialect-aware conversion** that accounts for database-specific nuances (e.g., SQLite, PostgreSQL, and MySQL).

## Key Features
- **Java AST/CST Parsing**: Uses the built-in `java-parser` CST parser (pure JS/TS, no JDK required) by default—with optional external JavaParser CLI JAR (`--jar`) support—to analyze Java source code, isolate inner classes, support `enum` and `record` declarations, extract structural metadata, and capture JavaDoc comments.
- **Intermediate Representation (IR)**: Converts Java source and configuration files into a structured JSON format representing the Seasar2 architecture.
- **Dialect-Aware Generation**: Generates TypeScript code that automatically handles database-specific differences, such as placeholder formats (`?` vs. `$1, $2...`) and identifier quoting.
- **JDBC Configuration**: Automatically parses `jdbc.dicon` to extract connection and connection pool parameters (`maxActive`, `minIdle`, `maxWait`, `maxIdle`), generating the corresponding Driver and Pool initialization code.
- **Dicon Mapping & Code Generation**: Uses `DiconTsGenerator` to transform `.dicon` files into typed TypeScript configuration modules (`configureXxxContainer`), completely mapping `<include>`, `<component>`, `<arg>`, `<property>`, `<aspect>`, `<initMethod>`, `<destroyMethod>`, and `<meta>`.
- **Action & Form Generation**: Generates injectable Action and Form/DTO TypeScript classes using `ActionTsGenerator`, wiring services and returning `ActionResult` with TSDoc documentation.
- **API & Type Catalog Generation**: Automatically generates `docs/api-catalog.md` (Markdown) and `docs/api-spec.json` (OpenAPI 3.0) via `DocGenerator` to empower frontend regeneration and AI tools.
- **TypeScript Generation**: Uses `ts-morph` to generate production-ready TypeScript code from the IR.

## Multi-asset Support
- **Java Source**: Converts `Action`, `Form`/`DTO`, `Logic`, `Dao`, `Entity`, `Enum`, and `Record` declarations (plus inner classes) while preserving Seasar2 conventions, with continue-on-error fallback stubs and two-pass `import` resolution.
- **dicon**: Translates full dicon metadata, including nested containers, pointcut expressions (`PointcutAdvisor`), and lifecycle hooks (`initMethod` / `destroyMethod`), into TypeScript equivalents.
- **SQL**: Copies `.sql` files for 2-way SQL execution and generates TypeScript DAO methods passing `paramNames` to `executeAutoOrFileQuery`, falling back to automatic queries (e.g., `selectById`) when no `.sql` file exists.

## Pipeline
1. **Input**: `.java`, `.dicon`, `.sql`
2. **Analysis**: `java-parser` (or optional JavaParser CLI) & XML Parser $\rightarrow$ **JDBC Configuration Analysis** $\rightarrow$ IR (JSON)
3. **Generation**: **Dialect-specific Code Generation** $\rightarrow$ `.ts` files & Docs
4. **Output**: A runnable TypeScript application in `src/` and comprehensive API/Type contracts in `docs/`.

## Role in Ecosystem
The `converter` is responsible for **Static Transformation**: it takes existing Java assets and produces the TypeScript source code. In contrast, the `core` module provides the **Dynamic Runtime**: it handles the execution, dependency injection, and database interaction of the generated code.

## Technologies
- **java-parser**: Built-in pure JS/TS Java CST parser (with optional JavaParser CLI JAR support via `--jar`).
- **ts-morph**: Included in the toolchain for TypeScript AST utilities.
- **Node.js**: The primary execution environment for the conversion CLI.
