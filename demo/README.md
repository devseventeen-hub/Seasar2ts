# Seasar2ts Demo: Java to TypeScript End-to-End Showcase

本ディレクトリ (`demo/`) は、Java 製の Seasar2 / S2Dao / SA-Struts アプリケーションを **Seasar2ts** によって TypeScript / Node.js 環境へ移行する一連のパイプライン（変換前資産 $\rightarrow$ 変換実行 $\rightarrow$ 動作実証）を体験できる統合デモ環境です。

---

## 1. ディレクトリ構成と役割分担

```text
demo/
├── .gitignore                  # dist フォルダの除外設定
├── README.md                   # 本ドキュメント
├── verify.sh                   # 【一気通貫検証シェル】ビルド → 変換 → テンプレート適用 → テスト(Green) を自動実行
├── test/                       # E2E 検証テスト (converted-app を直接テスト)
│   └── convertedApp.test.ts
├── classic-sample/             # 【入力】Java / Seasar2 レガシー資産 (JavaDoc, Form 完備)
│   ├── resources/
│   │   ├── app.dicon           # コンポーネントおよび AOP 定義 (jdbc.dicon をインクルード)
│   │   └── jdbc.dicon          # DBCP 接続プール・DataSource 定義
│   ├── sql/user/
│   │   ├── find.sql, findAll.sql, update.sql
│   └── src/com/example/
│       ├── action/
│       │   └── UserAction.java # アクション (JavaDoc, userForm, submit 完備)
│       ├── form/
│       │   └── UserForm.java   # ActionForm (JavaDoc 完備)
│       ├── dao/UserDao.java    # S2Dao インターフェース (JavaDoc 完備)
│       ├── logic/UserService.java # 業務ロジック (JavaDoc 完備)
│       └── entity/User.java    # エンティティ Bean (JavaDoc 完備)
├── template/                   # 【プロジェクト実行テンプレート】
│   ├── package.json            # 依存関係定義 (@seasar2ts/core, inversify 等)
│   ├── tsconfig.json           # experimentalDecorators 有効化設定
│   └── src/
│       └── main.ts             # 実行可能エントリポイント (S2HttpRouter, DAO, AOP 実演)
└── converted-app/              # 【変換成果物 & 実行環境】
    │                           # (Converter 出力 + template 結合)
    ├── package.json
    ├── tsconfig.json
    ├── docs/                   # 自動生成仕様ドキュメント
    │   ├── api-catalog.md      # 人間 & AI 向け API & 型カタログ (Markdown)
    │   └── api-spec.json       # OpenAPI 3.0 / JSON Schema 仕様書
    └── src/
        ├── main.ts             # 実行スクリプト
        ├── container.ts        # Converter 自動生成の階層コンテナ初期化
        ├── action/
        │   ├── UserAction.ts   # ActionResult, TSDoc, DI
        │   └── UserForm.ts     # 型安全な Form クラス
        ├── logic/UserService.ts# 業務サービス
        ├── dao/UserDao.ts      # S2Dao (AutoSQL + SQL-first)
        ├── entity/User.ts      # エンティティ
        ├── dicon/
        │   ├── app.dicon.ts    # app.dicon の TypeScript 写像
        │   └── jdbc.dicon.ts   # jdbc.dicon の TypeScript 写像 (DataSource/DBCP)
        └── sql/user/           # 配置された SQL ファイル群
```

---

## 2. 変換と実行の役割分担

- **Converter の責務**:
  Java ソース、`.dicon` 設定、`.sql` ファイルを解析し、純粋な TypeScript ソースコード（`src/`）および仕様ドキュメント（`docs/`）を出力します。
- **Template の責務**:
  変換された TypeScript コードをスタンドアロンな Node.js アプリケーションとして動作させるための基盤ファイル（`package.json`, `tsconfig.json`, `src/main.ts`）を提供します。
- **`verify.sh` の自動結合**:
  `verify.sh` は、Converter 実行後に `template/` の基盤ファイルを `converted-app/` に導入し、即座に E2E テスト（`demo/test/`）を実行してオールグリーン（合格）を判定します。

---

## 3. デモの実行方法

### 3.1 一括パイプライン検証 (One-shot Verification)
リポジトリルートから以下のコマンドを実行します：

```bash
npm run demo:verify
```
または
```bash
bash demo/verify.sh
```

このコマンド一つで、以下が自動実行されます：
1. Core & Converter のビルド (`npm run build`)
2. `classic-sample` から `converted-app` への変換 (`node packages/converter/dist/cli.js`)
3. 実行用基盤リソース（`package.json`, `tsconfig.json`, `main.ts`）の導入
4. `demo/test/` による全機能 E2E 自動検証（Green 判定 🎉）

### 3.2 手動での変換実行
Converter 単体の出力を確認したい場合：

```bash
# 方法1: npm run convert (推奨)
npm run convert -- -i demo/classic-sample -o demo/converted-app

# 方法2: 直接 node スクリプト実行
node packages/converter/dist/cli.js -i demo/classic-sample -o demo/converted-app
```

### 3.3 変換後アプリケーションの直接実行
`converted-app` ディレクトリで直接起動し、コンソール上で各層の動作ログを確認できます：

```bash
cd demo/converted-app
npm start
```
