/**
 * 第2-5节：理论推导
 * 第2节：离散系统（3.1-3.2）
 * 第3节：连续极限与波动方程 + 分离变量法（3.3-3.4）
 * 第4节：边界条件（3.5）
 * 第5节：综合应用 + 讨论
 */

var storage = require('../../../utils/storage.js');

Page({
  data: {
    currentSection: 0,
    totalSections: 4,
    sections: [
      { title: '离散系统', subtitle: '珠串模型与色散关系' },
      { title: '连续极限与波动方程', subtitle: '从离散到连续的数学过渡' },
      { title: '边界条件', subtitle: '本征值问题与量子化条件' },
      { title: '综合应用', subtitle: '色散关系、量子类比与讨论' }
    ]
  },

  onLoad: function() {
    storage.markDerivationCompleted();
  },

  prevSection: function() {
    if (this.data.currentSection > 0) {
      this.setData({ currentSection: this.data.currentSection - 1 });
      this.scrollToTop();
    }
  },

  nextSection: function() {
    if (this.data.currentSection < this.data.totalSections - 1) {
      this.setData({ currentSection: this.data.currentSection + 1 });
      this.scrollToTop();
    }
  },

  goToSection: function(e) {
    var index = parseInt(e.currentTarget.dataset.index);
    this.setData({ currentSection: index });
    this.scrollToTop();
  },

  scrollToTop: function() {
    wx.pageScrollTo({ scrollTop: 0, duration: 300 });
  },

  goToSimulator: function() {
    wx.navigateTo({ url: '/pages/simulator/simulator' });
  },

  goBack: function() {
    wx.navigateBack();
  },

  // 下载并预览PDF
  downloadAndOpenPDF: function(e) {
    var url = e.currentTarget.dataset.url;
    var filename = e.currentTarget.dataset.filename;
    var that = this;

    wx.showLoading({ title: '下载中...' });

    // 下载PDF文件
    wx.downloadFile({
      url: url,
      success: function(res) {
        wx.hideLoading();
        if (res.statusCode === 200) {
          var filePath = res.tempFilePath;
          // 打开PDF预览
          wx.openDocument({
            filePath: filePath,
            fileType: 'pdf',
            showMenu: true, // 允许用户点击右上角菜单保存到本地
            success: function() {
              console.log('PDF打开成功');
            },
            fail: function(err) {
              console.error('PDF打开失败', err);
              wx.showToast({ title: '打开失败', icon: 'none' });
            }
          });
        } else {
          wx.showToast({ title: '下载失败', icon: 'none' });
        }
      },
      fail: function(err) {
        wx.hideLoading();
        console.error('下载失败', err);
        wx.showToast({ title: '下载失败', icon: 'none' });
      }
    });
  }
});
