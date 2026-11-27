/**
 * ユーザー登録・更新フォーム (ActionForm)
 */
export class UserForm {
  /**
   * ユーザーID (更新時のみ)
   */
  id!: number;
  /**
   * 氏名
   */
  name!: string;
  /**
   * メールアドレス
   */
  email!: string;
}