package com.example.logic;

import com.example.dao.UserDao;
import com.example.entity.User;

/**
 * ユーザービジネスロジックサービス
 */
public class UserService {
    @Binding
    private UserDao userDao;

    /**
     * ユーザー情報を取得する
     * @param id ユーザーID
     * @return User オブジェクト
     */
    @Transactional
    public User getUser(int id) {
        return userDao.find(id);
    }
}

