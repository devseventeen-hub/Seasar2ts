import { injectable, inject } from "inversify";
import { ActionResult, view, redirect, json } from "@seasar2ts/core";
import { UserService } from "../logic/UserService";
import { UserForm } from "./UserForm";

/**
 * ユーザー管理画面アクションコントローラー (Action)
 */
@injectable()
export class UserAction {
  constructor(
    @inject("UserService") private userService: UserService
  ) {}

  /**
   * ユーザー入力フォーム
   */
  public userForm = new UserForm();

  /**
   * ユーザー一覧画面を表示する
   * @return index.jsp
   */
  async index(): Promise<ActionResult> {
    return view("userList.jsp");
  }

  /**
   * ユーザー詳細情報を取得する
   * @param id 検索対象ユーザーID
   * @return User オブジェクト
   */
  async show(id?: number): Promise<ActionResult> {
    return view("userDetail.jsp");
  }

  /**
   * ユーザーを新規登録する
   * @param form 登録フォーム
   * @return 完了後リダイレクト先URL
   */
  async submit(form?: UserForm): Promise<ActionResult> {
    return redirect("/user/index");
  }

}