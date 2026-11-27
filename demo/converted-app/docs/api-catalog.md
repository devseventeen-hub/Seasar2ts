# Application API & Type Catalog

> Version: 1.0.0  
> Generated automatically by **Seasar2ts Converter**.  
> This specification serves as the authoritative backend contract for frontend integration and AI-assisted UI regeneration.

## 1. Action Endpoints Summary

| HTTP Method | Route Path | Action Class | Action Method | Description |
| :--- | :--- | :--- | :--- | :--- |
| `GET` | `/user` | `UserAction` | `index` | ユーザー一覧画面を表示する @return index.jsp |
| `GET` | `/user/show` | `UserAction` | `show` | ユーザー詳細情報を取得する @param id 検索対象ユーザーID @return User オブジェクト |
| `POST` | `/user/submit` | `UserAction` | `submit` | ユーザーを新規登録する @param form 登録フォーム @return 完了後リダイレクト先URL |

## 2. Action Details

### `UserAction`
- **Package**: `com.example.action`
- **Description**: ユーザー管理画面アクションコントローラー (Action)
- **Dependencies**: `UserService`

#### `GET /user`

- **Action Method**: `UserAction#index`
- **Summary**: ユーザー一覧画面を表示する
@return index.jsp
- **Return Type**: `Promise<ActionResult>`
- **Parameters**: (None)

#### `GET /user/show`

- **Action Method**: `UserAction#show`
- **Summary**: ユーザー詳細情報を取得する
@param id 検索対象ユーザーID
@return User オブジェクト
- **Return Type**: `Promise<ActionResult>`
- **Parameters**:
  - `id`: `number`

#### `POST /user/submit`

- **Action Method**: `UserAction#submit`
- **Summary**: ユーザーを新規登録する
@param form 登録フォーム
@return 完了後リダイレクト先URL
- **Return Type**: `Promise<ActionResult>`
- **Parameters**:
  - `form`: `UserForm`

## 3. Data Models & Forms

### `User` (ENTITY)
> ユーザーエンティティ

| Field Name | TypeScript Type | Description |
| :--- | :--- | :--- |
| `id` | `number` | ユーザーID |
| `name` | `string` | 氏名 |
| `email` | `string` | メールアドレス |
| `createdAt` | `Date` | 登録日時 |

### `UserForm` (FORM)
> ユーザー登録・更新フォーム (ActionForm)

| Field Name | TypeScript Type | Description |
| :--- | :--- | :--- |
| `id` | `number` | ユーザーID (更新時のみ) |
| `name` | `string` | 氏名 |
| `email` | `string` | メールアドレス |
