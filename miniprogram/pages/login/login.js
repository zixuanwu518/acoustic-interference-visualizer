var app = getApp();
var storage = require('../../utils/storage.js');

Page({
  data: {
    userName: '',
    studentId: '',
    isLoggedIn: false
  },

  onLoad: function() {
    // 检查是否已绑定学号
    if (storage.isUserBound()) {
      var user = storage.getUser();
      this.setData({
        userName: user.userName,
        studentId: user.studentId,
        isLoggedIn: true
      });
      // 保存到全局
      app.globalData.userInfo = user;
      // 自动跳转到首页
      var self = this;
      setTimeout(function() {
        wx.redirectTo({
          url: '/pages/home/home'
        });
      }, 500);
    }
  },

  onNameInput: function(e) {
    this.setData({ userName: e.detail.value });
  },

  onIdInput: function(e) {
    this.setData({ studentId: e.detail.value });
  },

  onNameBlur: function(e) {
    this.setData({ userName: e.detail.value.trim() });
  },

  onIdBlur: function(e) {
    this.setData({ studentId: e.detail.value.trim() });
  },

  doLogin: function() {
    var userName = this.data.userName.trim();
    var studentId = this.data.studentId.trim();

    if (!userName) {
      wx.showToast({ title: '请输入姓名', icon: 'none' });
      return;
    }
    if (!studentId) {
      wx.showToast({ title: '请输入学号', icon: 'none' });
      return;
    }

    // 保存用户信息（同时保存到新旧两个存储位置，保持兼容）
    var userInfo = {
      userName: userName,
      studentId: studentId,
      loginTime: new Date().toISOString()
    };
    
    // 保存到本地存储（兼容旧版本）
    wx.setStorageSync('userInfo', userInfo);
    // 保存到新存储系统
    storage.bindUser(studentId, userName);
    // 保存到全局
    app.globalData.userInfo = userInfo;

    wx.showToast({
      title: '登录成功',
      icon: 'success',
      duration: 1000,
      success: function() {
        setTimeout(function() {
          wx.redirectTo({
            url: '/pages/home/home'
          });
        }, 1000);
      }
    });
  },

  // 清除登录信息
  clearLogin: function() {
    wx.removeStorageSync('userInfo');
    app.globalData.userInfo = null;
    this.setData({
      userName: '',
      studentId: '',
      isLoggedIn: false
    });
    wx.showToast({ title: '已清除登录信息', icon: 'none' });
  }
});