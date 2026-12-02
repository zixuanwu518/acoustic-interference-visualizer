var app = getApp();
var goertzelProcessor = require('../../utils/goertzelProcessor.js');

Page({
  data: {
    freq: '10000',
    samplingTime: '500',
    stepDistance: '1.0',
    totalPoints: '240',
    scanRange: '240.0',
    estimatedTime: 120,

    // 环境参数
    temperature: '25.0',
    soundSpeed: 346, // 25°C时的理论声速 (331.3 + 0.6*25)

    // 频率限制提示
    freqWarning: '',
    freqWarningType: '', // 'error' | 'warning' | 'info' | ''

    // 推荐参数显示
    recommendedStep: '',
    recommendedTime: '',
    recommendedPoints: ''
  },

  onLoad: function(options) {
    // 页面加载时立即计算一次预览值
    this.updatePreview();
  },

  onFreqInput: function(e) {
    var value = e.detail.value;
    this.setData({ freq: value });
    this.validateFreq(value);
    this.updatePreview();
  },

  onFreqBlur: function(e) {
    var value = e.detail.value;
    var freq = parseInt(value) || 0;

    // 验证频率并显示提示（含推荐参数自动填充）
    this.validateFreq(value);

    // 获取推荐参数并自动填充
    var rec = goertzelProcessor.getRecommendedParams(freq);
    if (rec.isValid) {
      this.setData({
        stepDistance: String(rec.stepDistance),
        samplingTime: String(rec.samplingTime),
        totalPoints: String(rec.totalPoints),
        recommendedStep: rec.stepDistance + 'mm',
        recommendedTime: rec.samplingTime + 'ms',
        recommendedPoints: rec.totalPoints + '点'
      });
    }

    if (!value || freq <= 0) {
      value = '10000';
    }
    this.setData({ freq: value });
    this.updatePreview();
  },

  /**
   * 验证频率并显示提示
   */
  validateFreq: function(value) {
    var freq = parseInt(value) || 0;
    if (!freq) {
      this.setData({ freqWarning: '', freqWarningType: '' });
      return;
    }

    var validation = goertzelProcessor.validateFrequency(freq);
    var rec = goertzelProcessor.getRecommendedParams(freq);

    if (validation.level === 'error') {
      this.setData({
        freqWarning: validation.message,
        freqWarningType: 'error'
      });
    } else if (validation.level === 'warning') {
      this.setData({
        freqWarning: validation.message + ' | 推荐步距' + rec.stepDistance + 'mm，采样' + rec.samplingTime + 'ms',
        freqWarningType: 'warning'
      });
    } else {
      this.setData({
        freqWarning: '推荐方案：步距' + rec.stepDistance + 'mm，采样' + rec.samplingTime + 'ms，共' + rec.totalPoints + '点（覆盖约' + rec.safeRange + 'mm）',
        freqWarningType: 'info'
      });
    }
  },

  onTimeInput: function(e) {
    var value = e.detail.value;
    this.setData({ samplingTime: value });
    this.updatePreview();
  },

  onTimeBlur: function(e) {
    var value = e.detail.value;
    if (!value || parseInt(value) <= 0) {
      value = '2000';
    }
    this.setData({ samplingTime: value });
    this.updatePreview();
  },

  onDistInput: function(e) {
    var value = e.detail.value;
    this.setData({ stepDistance: value });
    this.updatePreview();
  },

  onDistBlur: function(e) {
    var value = e.detail.value;
    if (!value || parseFloat(value) <= 0) {
      value = '2.0';
    }
    this.setData({ stepDistance: value });
    this.updatePreview();
  },

  onNumInput: function(e) {
    var value = e.detail.value;
    this.setData({ totalPoints: value });
    this.updatePreview();
  },

  onNumBlur: function(e) {
    var value = e.detail.value;
    if (!value || parseInt(value) <= 0) {
      value = '30';
    }
    this.setData({ totalPoints: value });
    this.updatePreview();
  },

  onTempInput: function(e) {
    var value = e.detail.value;
    this.setData({ temperature: value });
    this.updateSoundSpeed();
  },

  onTempBlur: function(e) {
    var value = e.detail.value;
    var temp = parseFloat(value);
    if (!value || isNaN(temp)) {
      temp = 25.0;
    }
    // 限制温度范围 
    if (temp < -20) temp = -20;
    if (temp > 50) temp = 50;
    this.setData({ temperature: String(temp) });
    this.updateSoundSpeed();
  },

  updateSoundSpeed: function() {
    var temp = parseFloat(this.data.temperature) || 25;
    // 声速与温度关系：v = 331.3 + 0.6 * T (m/s)
    var speed = Math.round(331.3 + 0.6 * temp);
    this.setData({ soundSpeed: speed });
  },

  updatePreview: function() {
    var dist = parseFloat(this.data.stepDistance) || 0;
    var num = parseInt(this.data.totalPoints) || 0;
    var time = parseInt(this.data.samplingTime) || 0;
    this.setData({
      scanRange: (dist * num).toFixed(1),
      estimatedTime: Math.round(time * num / 1000)
    });
  },

  string2ab: function(str) {
    var buffer = new ArrayBuffer(str.length);
    var dataView = new DataView(buffer);
    for (var i = 0; i < str.length; i++) {
      dataView.setUint8(i, str.charCodeAt(i));
    }
    return buffer;
  },

  sendStartCommand: function() {
    var self = this;
    if (!app.globalData.connected) {
      wx.showToast({ title: '请先连接设备', icon: 'none' });
      return;
    }

    var freq = parseInt(this.data.freq) || 0;
    var samplingTime = this.data.samplingTime;
    var stepDistance = parseFloat(this.data.stepDistance) || 0;
    var totalPoints = parseInt(this.data.totalPoints) || 0;
    var scanRange = stepDistance * totalPoints;

    // 验证频率范围
    var validation = goertzelProcessor.validateFrequency(freq);
    if (!validation.valid) {
      wx.showModal({
        title: '频率无效',
        content: validation.message,
        showCancel: false
      });
      return;
    }

    // 扫描范围
    var MAX_SCAN_RANGE = 240.0;
    if (scanRange > MAX_SCAN_RANGE) {
      wx.showModal({
        title: '扫描范围超出安全行程',
        content: '当前扫描范围' + scanRange.toFixed(1) + 'mm超过设备安全行程' + MAX_SCAN_RANGE + 'mm，测试可能在中途触发限位而终止。建议将总点数降至' + Math.floor(MAX_SCAN_RANGE / stepDistance) + '以下，或增大步距。是否仍要继续？',
        success: function(res) {
          if (res.confirm) {
            self.doSendStartCommand(freq, samplingTime, stepDistance, totalPoints);
          }
        }
      });
      return;
    }

    this.doSendStartCommand(freq, samplingTime, stepDistance, totalPoints);
  },

  doSendStartCommand: function(freq, samplingTime, stepDistance, totalPoints) {
    var cmd = 'START FREQ:' + freq + ',TIME:' + samplingTime + ',DIST:' + stepDistance + ',NUM:' + totalPoints;
    var buffer = this.string2ab(cmd);

    var temperature = parseFloat(this.data.temperature) || 25;
    var soundSpeed = this.data.soundSpeed || 346;

    wx.writeBLECharacteristicValue({
      deviceId: app.globalData.deviceId,
      serviceId: app.globalData.SERVICE_UUID,
      characteristicId: app.globalData.RX_UUID,
      value: buffer,
      success: function() {
        var url = '/pages/result/result?freq=' + freq +
                  '&time=' + samplingTime +
                  '&dist=' + stepDistance +
                  '&total=' + totalPoints +
                  '&temp=' + temperature +
                  '&speed=' + soundSpeed;
        wx.navigateTo({ url: url });
      },
      fail: function() {
        wx.showToast({ title: '指令下发失败', icon: 'none' });
      }
    });
  }
});
