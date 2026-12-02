/**
 * 历史实验记录页面
 * 展示所有保存的实验记录
 */

var storage = require('../../utils/storage.js');

Page({
  data: {
    history: [],
    isLoading: true
  },

  onLoad: function(options) {
    this.loadHistory();
  },

  onShow: function() {
    this.loadHistory();
  },

  // 加载历史记录
  loadHistory: function() {
    // 统一从 storage 模块读取（与 result.js 保存保持一致）
    var history = storage.getHistory();

    // 格式化时间
    var formattedHistory = history.map(function(item) {
      return Object.assign({}, item, {
        formattedDate: this.formatDate(item.startTime)
      });
    }.bind(this));

    this.setData({
      history: formattedHistory,
      isLoading: false
    });
  },

  // 格式化日期
  formatDate: function(timestamp) {
    var date = new Date(timestamp);
    var year = date.getFullYear();
    var month = String(date.getMonth() + 1).padStart(2, '0');
    var day = String(date.getDate()).padStart(2, '0');
    var hours = String(date.getHours()).padStart(2, '0');
    var minutes = String(date.getMinutes()).padStart(2, '0');
    return year + '-' + month + '-' + day + ' ' + hours + ':' + minutes;
  },

  // 查看实验详情
  viewDetail: function(e) {
    var experimentId = e.currentTarget.dataset.id;
    wx.navigateTo({
      url: '/pages/result/result?experimentId=' + experimentId + '&readonly=true'
    });
  },

  // 删除实验记录
  deleteRecord: function(e) {
    var self = this;
    var experimentId = e.currentTarget.dataset.id;
    
    wx.showModal({
      title: '确认删除',
      content: '删除后无法恢复，是否继续？',
      confirmColor: '#dc2626',
      success: function(res) {
        if (res.confirm) {
          var success = storage.deleteHistory(experimentId);
          if (success) {
            wx.showToast({
              title: '已删除',
              icon: 'success'
            });
            self.loadHistory();
          } else {
            wx.showToast({
              title: '删除失败',
              icon: 'none'
            });
          }
        }
      }
    });
  },

  // 清空所有记录
  clearAll: function() {
    var self = this;
    
    wx.showModal({
      title: '确认清空',
      content: '将清空所有历史记录，此操作不可恢复，是否继续？',
      confirmColor: '#dc2626',
      success: function(res) {
        if (res.confirm) {
          storage.clearAllHistory();
          wx.showToast({
            title: '已清空',
            icon: 'success'
          });
          self.setData({
            history: []
          });
        }
      }
    });
  },

  // 返回首页
  goBack: function() {
    wx.navigateBack();
  }
});
