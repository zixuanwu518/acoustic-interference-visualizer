/**
 * 入口选择页面
 * 理论教程 / 开始实验 
 * 显示历史记录
 */

var storage = require('../../utils/storage.js');

Page({
  data: {
    studentId: '',
    userName: '',
    progress: {},
    history: [],
    showHistory: false
  },

  onLoad: function(options) {
    this.loadUserInfo();
    this.loadProgress();
    this.loadHistory();
  },

  onShow: function() {
    // 每次显示时刷新历史记录
    this.loadHistory();
    this.loadProgress();
  },

  loadUserInfo: function() {
    var user = storage.getUser();
    if (user) {
      this.setData({
        studentId: user.studentId,
        userName: user.userName
      });
    } else {
      // 未绑定，跳转到绑定页
      wx.redirectTo({
        url: '/pages/bind/bind'
      });
    }
  },

  loadProgress: function() {
    var progress = storage.getTheoryProgress();
    this.setData({
      progress: progress
    });
  },

  loadHistory: function() {
    var history = storage.getHistory();
    this.setData({
      history: history.slice(0, 3) // 只显示最近3条
    });
  },

  // 进入理论教程
  goToTheory: function() {
    wx.navigateTo({
      url: '/pages/theory/concept/concept'
    });
  },

  // 开始实验
  goToExperiment: function() {
    wx.navigateTo({
      url: '/pages/connect/connect'
    });
  },

  // 查看历史记录
  goToHistory: function() {
    wx.navigateTo({
      url: '/pages/history/history'
    });
  },

  // 查看历史实验详情
  viewHistoryDetail: function(e) {
    var experimentId = e.currentTarget.dataset.id;
    wx.navigateTo({
      url: '/pages/result/result?experimentId=' + experimentId + '&readonly=true'
    });
  },

  // 退出登录
  onLogout: function() {
    var self = this;
    wx.showModal({
      title: '确认退出',
      content: '退出后将清除所有本地数据，是否继续？',
      success: function(res) {
        if (res.confirm) {
          storage.clearAllData();
          wx.redirectTo({
            url: '/pages/bind/bind'
          });
        }
      }
    });
  }
});
