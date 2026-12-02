/**
 * 学号绑定页面
 * 首次登录用户必须绑定学号
 */

var storage = require('../../utils/storage.js');

Page({
  data: {
    studentId: '',
    userName: '',
    errorMsg: ''
  },

  onLoad: function(options) {
    // 检查是否已绑定
    if (storage.isUserBound()) {
      wx.redirectTo({
        url: '/pages/home/home'
      });
    }
  },

  onStudentIdInput: function(e) {
    this.setData({
      studentId: e.detail.value,
      errorMsg: ''
    });
  },

  onUserNameInput: function(e) {
    this.setData({
      userName: e.detail.value
    });
  },

  onBind: function() {
    var studentId = this.data.studentId.trim();
    var userName = this.data.userName.trim();
    
    if (!studentId) {
      this.setData({
        errorMsg: '请输入学号'
      });
      return;
    }
    
    if (studentId.length < 5 || studentId.length > 20) {
      this.setData({
        errorMsg: '学号长度应在5-20位之间'
      });
      return;
    }
    
    // 保存用户信息
    var success = storage.bindUser(studentId, userName);
    if (success) {
      wx.showToast({
        title: '绑定成功',
        icon: 'success',
        duration: 1500,
        complete: function() {
          setTimeout(function() {
            wx.redirectTo({
              url: '/pages/home/home'
            });
          }, 1500);
        }
      });
    } else {
      this.setData({
        errorMsg: '绑定失败，请重试'
      });
    }
  }
});
