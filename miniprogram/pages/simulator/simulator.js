/**
 * 驻波交互演示页面 
 * 简化参数，三波叠加显示
 * 参考: oPhysics.com 和经典驻波示意图
 */

var storage = require('../../utils/storage.js');

Page({
  data: {
    // 核心参数：只保留谐波阶数
    n: 1,           // 谐波阶数 1-5
    
    // 显示选项
    isPlaying: true,
    showTravelingWaves: true,  // 默认显示行波
    
    // Canvas尺寸
    canvasWidth: 0,
    canvasHeight: 0
  },
  
  canvas: null,
  ctx: null,
  animationId: null,
  startTime: 0,
  pausedTime: 0,

  onLoad: function(options) {
    storage.markSimulatorUsed();
  },

  onReady: function() {
    this.initCanvas();
  },

  onUnload: function() {
    this.stopAnimation();
  },

  onHide: function() {
    this.pauseAnimation();
  },

  onShow: function() {
    if (!this.data.isPlaying) {
      this.resumeAnimation();
    }
  },

  // 初始化Canvas
  initCanvas: function() {
    var self = this;
    var query = wx.createSelectorQuery().in(this);
    
    query.select('#waveCanvas')
      .fields({ node: true, size: true })
      .exec(function(res) {
        if (!res || !res[0] || !res[0].node) {
          console.error('[Simulator] Canvas not found');
          return;
        }
        
        self.canvas = res[0].node;
        self.ctx = self.canvas.getContext('2d');
        
        var width = res[0].width;
        var height = res[0].height;
        
        console.log('[Simulator] Canvas size:', width, height);
        
        // 检查尺寸是否有效
        if (width <= 0 || height <= 0) {
          console.error('[Simulator] Invalid canvas size');
          return;
        }
        
        var dpr = wx.getWindowInfo().pixelRatio || 1;
        
        self.canvas.width = width * dpr;
        self.canvas.height = height * dpr;
        self.ctx.scale(dpr, dpr);
        
        self.setData({
          canvasWidth: width,
          canvasHeight: height
        });
        
        self.startAnimation();
      });
  },

  // 开始动画
  startAnimation: function() {
    this.startTime = Date.now() - this.pausedTime;
    this.animate();
  },

  // 动画循环
  animate: function() {
    if (!this.data.isPlaying) return;
    if (!this.canvas) {
      console.error('[Simulator] Canvas not available in animate');
      return;
    }
    
    var currentTime = Date.now();
    var elapsed = (currentTime - this.startTime) / 1000;
    
    this.drawWaves(elapsed);
    
    this.animationId = this.canvas.requestAnimationFrame(this.animate.bind(this));
  },

  // 绘制波形（三波叠加效果）
  drawWaves: function(time) {
    if (!this.ctx) {
      console.error('[Simulator] No context in drawWaves');
      return;
    }
    
    var ctx = this.ctx;
    var width = this.data.canvasWidth;
    var height = this.data.canvasHeight;
    var n = this.data.n;
    
    if (width <= 0 || height <= 0) {
      console.error('[Simulator] Invalid size in drawWaves:', width, height);
      return;
    }
    
    // 清空画布
    ctx.clearRect(0, 0, width, height);
    
    // 绘制背景网格
    this.drawGrid(ctx, width, height);
    
    // 绘制参考线（y=0）
    this.drawReferenceLine(ctx, width, height);
    
    // 计算波形点
    var points = this.calculateWaves(n, time, width, height);
    
    // 绘制行波
    if (this.data.showTravelingWaves) {
      this.drawIncidentWave(ctx, points, width, height);   // 红色入射波
      this.drawReflectedWave(ctx, points, width, height);  // 蓝色反射波
    }
    
    // 绘制合成驻波
    this.drawStandingWave(ctx, points, width, height);
    
    // 绘制节点/腹点标记
    this.drawNodeAntinodeMarks(ctx, n, width, height);
  },

  // 计算波形数据
  calculateWaves: function(n, time, width, height) {
    var points = [];
    var numPoints = 200;
    var k = n * Math.PI;  // 波数（归一化，L=1）
    var omega = 2 * Math.PI;  // 角频率（固定）
    var A = 0.3;  // 振幅
    
    for (var i = 0; i <= numPoints; i++) {
      var x = i / numPoints;  // 归一化位置 0-1
      var phase = k * x - omega * time;
      
      // 入射波（向右传播）
      var y1 = A * Math.sin(phase);
      // 反射波（向左传播，固定端反射有半波损失）
      var y2 = A * Math.sin(k * x + omega * time + Math.PI);
      // 合成驻波
      var y = y1 + y2;
      
      points.push({
        x: x,
        y1: y1,  // 入射波
        y2: y2,  // 反射波
        y: y     // 合成波
      });
    }
    
    return points;
  },

  // 绘制网格
  drawGrid: function(ctx, width, height) {
    ctx.strokeStyle = '#f0f0f0';
    ctx.lineWidth = 1;
    
    // 垂直网格线（标记半波长位置）
    var n = this.data.n;
    for (var i = 1; i < n * 2; i++) {
      var x = (width / (n * 2)) * i;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
      ctx.stroke();
    }
  },

  // 绘制参考线（y=0）
  drawReferenceLine: function(ctx, width, height) {
    var centerY = height / 2;
    
    ctx.strokeStyle = '#999999';
    ctx.lineWidth = 1;
    
    ctx.beginPath();
    ctx.moveTo(0, centerY);
    ctx.lineTo(width, centerY);
    ctx.stroke();
  },

  // 绘制入射波（红色，向右）
  drawIncidentWave: function(ctx, points, width, height) {
    var centerY = height / 2;
    var amplitudeScale = height * 0.25;
    
    ctx.strokeStyle = 'rgba(220, 38, 38, 0.5)';  // 半透明红色
    ctx.lineWidth = 2;
    ctx.beginPath();
    
    for (var i = 0; i < points.length; i++) {
      var x = points[i].x * width;
      var y = centerY - points[i].y1 * amplitudeScale;
      
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  },

  // 绘制反射波（蓝色，向左）
  drawReflectedWave: function(ctx, points, width, height) {
    var centerY = height / 2;
    var amplitudeScale = height * 0.25;
    
    ctx.strokeStyle = 'rgba(37, 99, 235, 0.5)';  // 半透明蓝色
    ctx.lineWidth = 2;
    ctx.beginPath();
    
    for (var i = 0; i < points.length; i++) {
      var x = points[i].x * width;
      var y = centerY - points[i].y2 * amplitudeScale;
      
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  },

  // 绘制合成驻波（黑色）
  drawStandingWave: function(ctx, points, width, height) {
    var centerY = height / 2;
    var amplitudeScale = height * 0.25;
    
    ctx.strokeStyle = '#0c0a09';  // 黑色
    ctx.lineWidth = 3;
    ctx.beginPath();
    
    for (var i = 0; i < points.length; i++) {
      var x = points[i].x * width;
      var y = centerY - points[i].y * amplitudeScale;
      
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  },

  // 绘制节点/腹点标记
  drawNodeAntinodeMarks: function(ctx, n, width, height) {
    var centerY = height / 2;
    // 振幅缩放：最大振幅(2A=0.6)对应的像素偏移
    var amplitudeScale = height * 0.25 * 0.6;
    
    // 节点位置：x = 0, 1/n, 2/n, ..., 1（共n+1个节点，振幅为0，在x轴上）
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#0c0a09';
    ctx.lineWidth = 2;
    
    
    for (var i = 0; i <= n; i++) {
      var x = (i / n) * width;
      var antinodeY = centerY - amplitudeScale;
      
      // 绘制穿过节点的垂直虚线
      ctx.beginPath();
      ctx.moveTo(x, 10);
      ctx.lineTo(x, height - 10);
      ctx.stroke();
      
      // 节点标记
      ctx.beginPath();
      ctx.arc(x, antinodeY, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  
    
    // 腹点位置：x = 1/2n, 3/2n, ..., (2n-1)/2n（共n个腹点，振幅最大）
    ctx.strokeStyle = '#666666';
    ctx.fillStyle = '#0c0a09';
    ctx.lineWidth = 1;
    ctx.setLineDash([5, 5]);
    
    for (var i = 0; i < n; i++) {
      var x = ((i + 0.5) / n) * width;
      
      // 腹点标记（空心圆，在振幅最大处）
      ctx.beginPath();
      ctx.arc(x, centerY, 5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.setLineDash([]);
    // 绘制文字标签（只在低阶模式显示）
    if (n <= 3) {
      ctx.fillStyle = '#0c0a09';
      ctx.font = '14px sans-serif';
      ctx.textAlign = 'center';
      
      // 标记第一个node
      var nodeX = (1 / n) * width;
      ctx.fillText('node', nodeX, centerY + 25);
      
      // 标记第一个antinode（文字放在波腹标记的上方）
      var antinodeX = (0.5 / n) * width;
      ctx.fillText('antinode', antinodeX, centerY - amplitudeScale - 15);
    }
  },

  // 暂停/继续动画
  togglePlay: function() {
    if (this.data.isPlaying) {
      this.pauseAnimation();
    } else {
      this.resumeAnimation();
    }
  },

  pauseAnimation: function() {
    this.pausedTime = Date.now() - this.startTime;
    this.setData({ isPlaying: false });
    if (this.animationId && this.canvas) {
      this.canvas.cancelAnimationFrame(this.animationId);
    }
  },

  resumeAnimation: function() {
    this.setData({ isPlaying: true });
    this.startTime = Date.now() - this.pausedTime;
    this.animate();
  },

  stopAnimation: function() {
    if (this.animationId && this.canvas) {

      this.canvas.cancelAnimationFrame(this.animationId);
    }
  },

  // 切换行波显示
  toggleTravelingWaves: function() {
    this.setData({
      showTravelingWaves: !this.data.showTravelingWaves
    });
  },

  // 谐波阶数变化
  onNChange: function(e) {
    var n = parseInt(e.currentTarget.dataset.n);
    this.setData({ n: n });
  },

  // 完成学习，返回首页
  onComplete: function() {
    wx.navigateBack();
  },

  // 跳过到实验
  skipToExperiment: function() {
    wx.redirectTo({
      url: '/pages/connect/connect'
    });
  }
});
