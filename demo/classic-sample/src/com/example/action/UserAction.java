package com.example.action;

import com.example.logic.UserService;
import com.example.entity.User;
import com.example.form.UserForm;

/**
 * ユーザー管理画面アクションコントローラー (Action)
 */
public class UserAction {
    @Binding
    private UserService userService;

    /**
     * ユーザー入力フォーム
     */
    public UserForm userForm;

    /**
     * ユーザー一覧画面を表示する
     * @return index.jsp
     */
    public String index() {
        return "index.jsp";
    }

    /**
     * ユーザー詳細情報を取得する
     * @param id 検索対象ユーザーID
     * @return User オブジェクト
     */
    public User show(int id) {
        return userService.getUser(id);
    }

    /**
     * ユーザーを新規登録する
     * @param form 登録フォーム
     * @return 完了後リダイレクト先URL
     */
    public String submit(UserForm form) {
        return "user/index?redirect=true";
    }
}

