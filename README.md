# Seasar2ts

Seasar2ts is a framework and a conversion tool designed to bring the core architectural essence of Seasar2 and S2Dao into the TypeScript ecosystem.

## Overview
Seasar2ts aims to replicate the core features of Seasar2 in TypeScript:
- **Convention over Configuration**: A rule-based approach to reduce boilerplate.
- **Lightweight DI**: Powered by InversifyJS with automatic binding based on naming conventions.
- **SQL-first DAO (S2Dao)**: Support for external `.sql` files with 2-way SQL evaluation (`/*param*/dummy`, `/*IF ...*/.../*ELSE*/.../*END*/`, `/*BEGIN*/.../*END*/`, `IN /*ids*/(...)`, `/*$param*/`), `Bean` mapping, and automatic query generation (e.g., `selectById`).
- **Multi-DB Support**: A dialect-aware execution engine that automatically handles database-specific differences (e.g., SQLite, PostgreSQL, and MySQL).
- **Connection Pooling**: Robust pooling for PostgreSQL and MySQL to ensure production-grade reliability.
- **Declarative AOP**: Proxy-based interceptors for transaction management (`TxInterceptor`), pointcut matching (`PointcutAdvisor`), and logging.
- **Full dicon Support**: Comprehensive mapping of `.dicon` files for configuration and aspects via build-time code generation and runtime dynamic loading.
- **Action & Web Routing**: Convention-based Action execution and web-framework-agnostic HTTP routing (`S2HttpRouter`, `ActionResult`).
- **API & Type Catalog Generation**: Automated extraction of deterministic API/Type specifications (`docs/api-catalog.md`, `docs/api-spec.json`) to power modern frontend regeneration and AI-assisted tooling.

## Components
- **@seasar2ts/core**: The core runtime library providing DI, AOP, and DAO infrastructure.
- **@seasar2ts/converter**: A tool to automatically migrate Java/Seasar2 assets (Java, dicon, SQL) to TypeScript using the built-in `java-parser` CST parser (with optional JavaParser CLI JAR support) and `ts-morph`.

## Project Structure
- `packages/core`: Runtime library.
- `packages/converter`: Conversion tools.
- `demo/`: End-to-end demo showcase for both original Java and converted TypeScript applications.
