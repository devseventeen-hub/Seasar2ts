package com.example.dao;

import com.example.entity.User;
import java.util.List;

/**
 * ユーザーデータアクセスオブジェクト (DAO)
 */
public interface UserDao {
    /**
     * ユーザーをIDで検索する
     * @param id ユーザーID
     * @return User オブジェクト
     */
    @Sql("user/find.sql")
    User find(int id);

    /**
     * 全ユーザーを取得する
     * @return ユーザーリスト
     */
    @Sql("user/findAll.sql")
    List<User> findAll();

    /**
     * ユーザーを更新する
     * @param user 更新対象のユーザー
     * @return 更新件数
     */
    @Sql("user/update.sql")
    int update(User user);

    // SQL-less convention-based auto query methods (2nd Stage)
    /**
     * IDでユーザーを選択する
     * @param id ユーザーID
     * @return User オブジェクト
     */
    User selectById(int id);

    /**
     * 条件に一致するユーザーを選択する
     * @param condition 検索条件
     * @return ユーザーリスト
     */
    List<User> selectByExample(User condition);
}

