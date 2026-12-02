/**
 * 第1节：概念引入
 * 内容来源：理论讲解.docx（2.1-2.2节）
 * 保留用户的叙述风格
 */

var storage = require('../../../utils/storage.js');

Page({
  data: {
    currentSection: 0,
    totalSections: 4,
    sections: [
      {
        title: '驻波的物理本质',
        subtitle: '两列相向传播的相干波叠加形成的稳态空间分布'
      },
      {
        title: '波节与波腹',
        subtitle: '驻波中振幅为零和最大的位置及其物理意义'
      },
      {
        title: '边界条件与量子化',
        subtitle: '边界约束如何筛选出离散的振动模式'
      },
      {
        title: '驻波测声速原理',
        subtitle: '利用共振频率与管长关系测量声速的经典方法'
      }
    ]
  },

  onLoad: function() {
    storage.markConceptCompleted();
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

  goToDerivation: function() {
    wx.navigateTo({ url: '/pages/theory/derivation/derivation' });
  },

  goToSimulator: function() {
    wx.navigateTo({ url: '/pages/simulator/simulator' });
  },

  goBack: function() {
    wx.navigateBack();
  },

  skipToExperiment: function() {
    wx.redirectTo({ url: '/pages/connect/connect' });
  }
});
