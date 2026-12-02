/**
 * 实验结果页面
 * 支持同一测试集内多组不同频率测试
 * 图表模式
 */

var app = getApp();
var bluetooth = require('../../utils/bluetooth.js');
var chart = require('../../utils/chart.js');
var exportModule = require('../../utils/export.js');
var storage = require('../../utils/storage.js');
var goertzelProcessor = require('../../utils/goertzelProcessor.js');

var COLOR_PALETTE = chart.COLOR_PALETTE;

function getColorStyle(colorIndex, visible) {
  if (!visible) return '#C7C7CC';
  return COLOR_PALETTE[colorIndex % COLOR_PALETTE.length].main;
}

Page({
  data: {
    // 当前测试参数（用于正在进行的测试）
    freq: 2000,
    samplingTime: 2000,
    stepDistance: 2.0,
    totalPoints: 30,
    scanRange: 60.0,

    // 环境参数
    temperature: 25.0,

    // 测试状态
    statusMsg: '等待开始测试',
    isTesting: false,
    calculatedSpeed: '',

    // 当前采集中的实时数据点
    currentDataPoints: [],

    // 测试组管理
    testGroups: [],
    nextGroupId: 1,

    // 图表模式：'overview' 总览 / 'single' 单组
    chartMode: 'overview',
    // 单组模式时选中的组ID
    selectedGroupId: null,

    // 显示选项
    showDataPoints: false,
    showGrid: true,

    // 声速
    soundSpeed: 340000,

    // 显示模式：'raw'原始值 / 'percent'百分比 / 'db'dB
    displayMode: 'raw',

    // 分析结果
    analysisResult: null,

    // 新测试参数弹窗
    showNewTestModal: false,
    newFreq: '',
    newSamplingTime: '',
    newStepDistance: '',
    newTotalPoints: ''
  },

  canvasInfo: null,

  onLoad: function(options) {
    this.parseOptions(options);
    this.initBluetooth();
  },

  onReady: function() {
    this.initChart();
  },

  onUnload: function() {
    bluetooth.reset();
  },

  // ================== 参数解析 ==================

  parseOptions: function(options) {
    if (!options) return;
    var data = {};
    if (options.freq) data.freq = parseInt(options.freq) || 2000;
    if (options.time) data.samplingTime = parseInt(options.time) || 2000;
    if (options.dist) data.stepDistance = parseFloat(options.dist) || 2.0;
    if (options.total) data.totalPoints = parseInt(options.total) || 30;
    if (options.temp) data.temperature = parseFloat(options.temp) || 25.0;
    // speed 参数从 params 页面传来，单位为 m/s；内部 soundSpeed 使用 mm/s
    if (options.speed) data.soundSpeed = (parseInt(options.speed) || 346) * 1000;
    data.scanRange = (data.stepDistance || this.data.stepDistance) *
                     (data.totalPoints || this.data.totalPoints);
    // 从params页面跳转过来时，自动设置为测试状态
    if (options.freq && options.time && options.dist && options.total) {
      data.isTesting = true;
      data.statusMsg = '正在步进采集...';
      data.currentDataPoints = [];
    }
    this.setData(data);
  },

  // ================== 蓝牙通信 ==================

  initBluetooth: function() {
    var self = this;

    bluetooth.setCallbacks({
      onData: function(parsed) {
        if (!self.data.isTesting) {
          console.log('[Result] 已停止，忽略数据');
          return;
        }
        var currentData = self.data.currentDataPoints;
        currentData.push(parsed);
        self.setData({ currentDataPoints: currentData });
        self.drawChart();

        if (currentData.length % 5 === 0) {
          self.backupExperimentData();
        }
      },
      onComplete: function(isSuccess) {
        if (!self.data.isTesting) {
          console.log('[Result] 已停止，忽略完成信号');
          return;
        }
        self.saveCurrentGroup(isSuccess);
        self.setData({
          isTesting: false,
          statusMsg: isSuccess ? '测试完成，可开始下一组' : '测试结束（复位失败）',
          currentDataPoints: []
        });
        // 计算分析结果并自动展示
        self.finalizeAnalysis();
        if (!isSuccess) {
          wx.showModal({
            title: '复位失败',
            content: '电机未能完全返回起始位置，请手动检查设备状态。',
            showCancel: false
          });
        }
      },
      onError: function(errorType) {
        if (errorType === 'disconnected') {
          wx.showModal({
            title: '蓝牙断开',
            content: '设备连接已断开，实验数据已自动保存。',
            showCancel: false
          });
        }
      }
    });
  },

  sendStopCommand: function() {
    var self = this;
    bluetooth.sendStopCommand().then(function() {
      bluetooth.clearBuffer();
      if (self.data.currentDataPoints.length > 0) {
        self.saveCurrentGroup(false);
      }
      self.setData({
        statusMsg: '已强制停止',
        isTesting: false,
        currentDataPoints: []
      });
      // 停止后也要计算分析结果并展示
      self.finalizeAnalysis();
    }).catch(function() {
      wx.showToast({ title: '停止指令发送失败', icon: 'none' });
    });
  },

  // ================== 新测试（页内发起，不跳转） ==================

  openNewTestModal: function() {
    if (this.data.isTesting) return;
    this.setData({
      showNewTestModal: true,
      newFreq: String(this.data.freq),
      newSamplingTime: String(this.data.samplingTime),
      newStepDistance: String(this.data.stepDistance),
      newTotalPoints: String(this.data.totalPoints)
    });
  },

  closeNewTestModal: function() {
    this.setData({ showNewTestModal: false });
  },

  onModalContentTap: function(e) {
    // 阻止事件冒泡，防止点击弹窗内容时关闭弹窗
    // console.log('[Modal] Content tapped, preventing close');
  },

  onNewFreqInput: function(e) { this.setData({ newFreq: e.detail.value }); },
  onNewTimeInput: function(e) { this.setData({ newSamplingTime: e.detail.value }); },
  onNewDistInput: function(e) { this.setData({ newStepDistance: e.detail.value }); },
  onNewNumInput: function(e) { this.setData({ newTotalPoints: e.detail.value }); },

  confirmNewTest: function() {
    var freq = parseInt(this.data.newFreq) || 2000;
    var samplingTime = parseInt(this.data.newSamplingTime) || 2000;
    var stepDistance = parseFloat(this.data.newStepDistance) || 2.0;
    var totalPoints = parseInt(this.data.newTotalPoints) || 30;
    var scanRange = stepDistance * totalPoints;

    if (freq <= 0 || samplingTime <= 0 || stepDistance <= 0 || totalPoints <= 0) {
      wx.showToast({ title: '参数无效', icon: 'none' }); return;
    }
    if (!app.globalData.connected) {
      wx.showToast({ title: '设备未连接', icon: 'none' }); return;
    }

    // 频率验证
    var validation = goertzelProcessor.validateFrequency(freq);
    if (!validation.valid) {
      wx.showModal({ title: '频率无效', content: validation.message, showCancel: false });
      return;
    }

    // 扫描范围安全检查（设备安全行程240mm：260mm-20mm）
    var MAX_SCAN_RANGE = 240.0;
    if (scanRange > MAX_SCAN_RANGE) {
      var self = this;
      wx.showModal({
        title: '扫描范围超出安全行程',
        content: '当前扫描范围' + scanRange.toFixed(1) + 'mm超过设备安全行程' + MAX_SCAN_RANGE + 'mm，测试可能在中途触发限位而终止。建议将总点数降至' + Math.floor(MAX_SCAN_RANGE / stepDistance) + '以下。是否仍要继续？',
        success: function(res) {
          if (res.confirm) {
            self.doStartNewTest(freq, samplingTime, stepDistance, totalPoints);
          }
        }
      });
      return;
    }

    this.doStartNewTest(freq, samplingTime, stepDistance, totalPoints);
  },

  doStartNewTest: function(freq, samplingTime, stepDistance, totalPoints) {
    var scanRangeStr = (stepDistance * totalPoints).toFixed(1);
    this.setData({
      freq: freq, samplingTime: samplingTime, stepDistance: stepDistance,
      totalPoints: totalPoints, scanRange: scanRangeStr,
      showNewTestModal: false, isTesting: true,
      statusMsg: '正在步进采集...', currentDataPoints: [],
      analysisResult: null
    });
    var cmd = 'START FREQ:' + freq + ',TIME:' + samplingTime +
              ',DIST:' + stepDistance + ',NUM:' + totalPoints;
    var self = this;
    wx.writeBLECharacteristicValue({
      deviceId: app.globalData.deviceId,
      serviceId: app.globalData.SERVICE_UUID,
      characteristicId: app.globalData.RX_UUID,
      value: this.string2ab(cmd),
      success: function() { console.log('[TEST] START sent: ' + cmd); },
      fail: function() {
        self.setData({ isTesting: false, statusMsg: '指令发送失败' });
        wx.showToast({ title: '指令发送失败', icon: 'none' });
      }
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

  // ================== 数据备份 ==================

  backupExperimentData: function() {
    wx.setStorageSync('experiment_backup', {
      params: { freq: this.data.freq, samplingTime: this.data.samplingTime,
                stepDistance: this.data.stepDistance, totalPoints: this.data.totalPoints,
                scanRange: this.data.scanRange },
      dataPoints: this.data.currentDataPoints,
      existingGroups: this.data.testGroups,
      timestamp: Date.now(), status: 'in_progress'
    });
  },

  // ================== 测试组管理 ==================

  saveCurrentGroup: function(completed) {
    var groups = this.data.testGroups;
    var colorIndex = groups.length % COLOR_PALETTE.length;

    var newGroup = {
      id: this.data.nextGroupId,
      name: this.data.freq + 'Hz',
      colorIndex: colorIndex,
      colorStyle: getColorStyle(colorIndex, true),
      params: {
        freq: this.data.freq,
        samplingTime: this.data.samplingTime,
        stepDistance: this.data.stepDistance,
        totalPoints: this.data.totalPoints,
        scanRange: this.data.scanRange,
        temperature: this.data.temperature,
        soundSpeed: this.data.soundSpeed
      },
      dataPoints: this.data.currentDataPoints.slice(),
      timestamp: new Date().toISOString(),
      completed: completed,
      visible: true,
      calculatedSpeed: undefined,
      wavelength: undefined,
      peakCount: undefined,
      nodeCount: undefined
    };

    groups.push(newGroup);

    this.setData({
      testGroups: groups,
      nextGroupId: this.data.nextGroupId + 1,
      selectedGroupId: newGroup.id,
      chartMode: 'single'
    });

    // 同步保存到历史记录
    this.saveToHistory();

    wx.showToast({ title: '已保存 ' + newGroup.name, icon: 'success', duration: 1500 });
  },

  /**
   * 保存当前实验到历史记录（统一使用storage模块）
   */
  saveToHistory: function() {
    var groups = this.data.testGroups;
    if (groups.length === 0) return;

    // 构建实验数据对象
    var experimentData = {
      experimentId: 'exp_' + Date.now(),
      experimentName: this.generateExperimentName(),
      startTime: groups[0].timestamp ? new Date(groups[0].timestamp).getTime() : Date.now(),
      endTime: Date.now(),
      testGroupsCount: groups.length,
      isCompleted: groups.some(function(g) { return g.completed; }),
      params: {
        freq: groups[0].params.freq,
        samplingTime: groups[0].params.samplingTime,
        totalPoints: groups[0].params.totalPoints
      },
      testGroups: groups
    };

    // 使用 storage 模块统一保存（与 history 页面读取保持一致）
    storage.saveExperiment(experimentData);
    console.log('[Result] 实验已保存到历史记录:', experimentData.experimentName);
  },

  /**
   * 生成实验名称
   */
  generateExperimentName: function() {
    var now = new Date();
    var date = now.getFullYear() + '-' + 
               String(now.getMonth() + 1).padStart(2, '0') + '-' + 
               String(now.getDate()).padStart(2, '0');
    var time = String(now.getHours()).padStart(2, '0') + ':' + 
               String(now.getMinutes()).padStart(2, '0');
    return '实验 ' + date + ' ' + time;
  },

  toggleGroupVisibility: function(e) {
    var groupId = e.currentTarget.dataset.id;
    var groups = this.data.testGroups;
    var group = groups.find(function(g) { return g.id === groupId; });

    if (group) {
      group.visible = !group.visible;
      group.colorStyle = getColorStyle(group.colorIndex, group.visible);
      this.setData({ testGroups: groups });
      this.drawChart();
    }
  },

  deleteGroup: function(e) {
    var self = this;
    var groupId = e.currentTarget.dataset.id;
    var group = this.data.testGroups.find(function(g) { return g.id === groupId; });

    wx.showModal({
      title: '确认删除',
      content: '确定删除 ' + (group ? group.name : '该组') + ' 数据吗？',
      success: function(res) {
        if (res.confirm) {
          var groups = self.data.testGroups.filter(function(g) { return g.id !== groupId; });
          var selectedId = self.data.selectedGroupId;
          if (selectedId === groupId) selectedId = null;
          self.setData({ testGroups: groups, selectedGroupId: selectedId });
          self.drawChart();
        }
      }
    });
  },

  selectGroup: function(e) {
    var groupId = e.currentTarget.dataset.id;
    this.setData({
      selectedGroupId: groupId,
      chartMode: 'single',
      analysisResult: null
    });
    this.drawChart();
  },

  clearAllGroups: function() {
    var self = this;
    wx.showModal({
      title: '确认清空',
      content: '确定清空所有测试数据吗？此操作不可恢复。',
      success: function(res) {
        if (res.confirm) {
          self.setData({
            testGroups: [],
            nextGroupId: 1,
            selectedGroupId: null,
            chartMode: 'overview',
            analysisResult: null
          });
          self.drawChart();
        }
      }
    });
  },

  // ================== 图表模式切换 ==================

  switchToOverview: function() {
    this.setData({ chartMode: 'overview', selectedGroupId: null, analysisResult: null });
    this.drawChart();
  },

  switchToSingle: function() {
    // 切到最后一组
    var groups = this.data.testGroups;
    if (groups.length > 0) {
      this.setData({
        chartMode: 'single',
        selectedGroupId: groups[groups.length - 1].id
      });
    }
    this.drawChart();
  },

  // ================== 显示选项 ==================

  toggleDataPoints: function() {
    this.setData({ showDataPoints: !this.data.showDataPoints });
    this.drawChart();
  },

  toggleGrid: function() {
    this.setData({ showGrid: !this.data.showGrid });
    this.drawChart();
  },

  // ================== 图表绘制 ==================

  initChart: function() {
    var self = this;
    chart.initCanvas('waveCanvas', this).then(function(info) {
      self.canvasInfo = info;
      self.drawChart();
    }).catch(function(err) {
      console.error('Canvas init failed', err);
    });
  },

  drawChart: function() {
    if (!this.canvasInfo) return;

    var groups = this.data.testGroups;
    var mode = this.data.chartMode;
    var selectedId = this.data.selectedGroupId;

    // 正在采集的数据也要显示
    var currentGroup = null;
    if (this.data.isTesting && this.data.currentDataPoints.length > 0) {
      currentGroup = {
        id: -1,
        name: this.data.freq + 'Hz',
        colorIndex: groups.length % COLOR_PALETTE.length,
        visible: true,
        dataPoints: this.data.currentDataPoints,
        params: {
          freq: this.data.freq,
          samplingTime: this.data.samplingTime,
          stepDistance: this.data.stepDistance,
          totalPoints: this.data.totalPoints,
          scanRange: this.data.scanRange
        }
      };
    }

    var options = {
      width: this.canvasInfo.width,
      height: this.canvasInfo.height,
      soundSpeed: this.data.soundSpeed,
      showDataPoints: this.data.showDataPoints,
      showGrid: this.data.showGrid,
      chartMode: mode,
      displayMode: this.data.displayMode
    };

    if (mode === 'single' && selectedId) {
      // 单组模式：只显示选中组 + 理想曲线
      var selected = groups.find(function(g) { return g.id === selectedId; });
      if (!selected && !currentGroup) {
        // 没找到选中组，回退到总览
        this.setData({ chartMode: 'overview' });
        this.drawChart();
        return;
      }
      var displayGroup = selected || currentGroup;
        options.groups = [displayGroup];
        options.showIdeal = true;
        options.fittedBiasModel = displayGroup.fittedBiasModel || null;
        options.freq = displayGroup.params.freq;
      options.scanRange = parseFloat(displayGroup.params.scanRange);
    } else {
      // 总览模式：所有可见组叠加，不画理想曲线
      var displayGroups = groups.filter(function(g) { return g.visible; });
      if (currentGroup) displayGroups.push(currentGroup);
      options.groups = displayGroups;
      options.showIdeal = false;
      options.freq = this.data.freq;
      options.scanRange = parseFloat(this.data.scanRange);
    }

    chart.drawWaveChart(this.canvasInfo.ctx, options);
  },

  // ================== 数据导出 ==================

  exportData: function() {
    var self = this;

    if (this.data.testGroups.length === 0) {
      wx.showToast({ title: '暂无数据', icon: 'none' });
      return;
    }

    // 显示导出选项
    wx.showActionSheet({
      itemList: ['导出数据(CSV)', '导出当前图表', '批量导出所有图表(含水印)'],
      success: function(res) {
        if (res.tapIndex === 0) {
          self.exportCSVOnly();
        } else if (res.tapIndex === 1) {
          self.exportChartImageOnly();
        } else if (res.tapIndex === 2) {
          self.exportAllCharts();
        }
      }
    });
  },

  /**
   * 仅导出CSV数据文件
   */
  exportCSVOnly: function() {
    var self = this;
    var userInfo = app.globalData.userInfo || { userName: '未知', studentId: '未知' };

    wx.showLoading({ title: '生成CSV...', mask: true });

    exportModule.exportToCSV({
      userInfo: userInfo,
      testGroups: self.data.testGroups,
      soundSpeed: self.data.soundSpeed
    }).then(function(result) {
      wx.hideLoading();
      self.showFileOptions(result.filePath, result.fileName, 'csv');
    }).catch(function(err) {
      wx.hideLoading();
      console.error('[Export] CSV导出失败:', err);
      wx.showToast({ title: err.message || '导出失败', icon: 'none' });
    });
  },

  /**
   * 仅导出图表图片
   */
  exportChartImageOnly: function() {
    var self = this;

    if (!this.canvasInfo || !this.canvasInfo.canvas) {
      wx.showToast({ title: '图表未初始化', icon: 'none' });
      return;
    }

    wx.showLoading({ title: '生成图表...', mask: true });

    chart.saveChartImage(this.canvasInfo.canvas).then(function(tempFilePath) {
      wx.hideLoading();
      var now = new Date();
      var dateStr = now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0') + '-' + String(now.getDate()).padStart(2, '0');
      var fileName = 'Acoustic_Chart_' + dateStr + '.png';
      self.showFileOptions(tempFilePath, fileName, 'png');
    }).catch(function(err) {
      wx.hideLoading();
      console.error('[Export] 图表导出失败:', err);
      wx.showToast({ title: '图表导出失败', icon: 'none' });
    });
  },

  /**
   * 导出全部：CSV + 图表图片
   */
  exportAll: function() {
    var self = this;
    var userInfo = app.globalData.userInfo || { userName: '未知', studentId: '未知' };

    if (!this.canvasInfo || !this.canvasInfo.canvas) {
      wx.showToast({ title: '图表未初始化', icon: 'none' });
      return;
    }

    wx.showLoading({ title: '生成文件...', mask: true });

    // 先导出图表图片
    chart.saveChartImage(this.canvasInfo.canvas).then(function(chartPath) {
      // 再导出CSV
      return exportModule.exportToCSV({
        userInfo: userInfo,
        testGroups: self.data.testGroups,
        soundSpeed: self.data.soundSpeed
      }).then(function(csvResult) {
        wx.hideLoading();
        // 显示文件选择，让用户选择先分享哪个
        self.showMultiFileOptions(csvResult.filePath, csvResult.fileName, chartPath);
      });
    }).catch(function(err) {
      wx.hideLoading();
      console.error('[Export] 导出失败:', err);
      wx.showToast({ title: err.message || '导出失败', icon: 'none' });
    });
  },

  /**
   * 显示单个文件操作选项
   */
  showFileOptions: function(filePath, fileName, fileType) {
    var self = this;
    wx.showActionSheet({
      itemList: ['分享到微信', '保存到相册', '用其他应用打开'],
      success: function(res) {
        if (res.tapIndex === 0) {
          // 分享
          if (wx.shareFileMessage) {
            wx.shareFileMessage({
              filePath: filePath,
              fileName: fileName,
              success: function() {
                wx.showToast({ title: '分享成功', icon: 'success' });
              },
              fail: function(err) {
                console.error('[Export] 分享失败:', err);
                wx.showToast({ title: '分享失败', icon: 'none' });
              }
            });
          } else {
            wx.showToast({ title: '当前平台不支持分享', icon: 'none' });
          }
        } else if (res.tapIndex === 1) {
          // 保存到相册（仅图片）
          if (fileType === 'png') {
            wx.saveImageToPhotosAlbum({
              filePath: filePath,
              success: function() {
                wx.showToast({ title: '已保存到相册', icon: 'success' });
              },
              fail: function(err) {
                if (err.errMsg && err.errMsg.indexOf('auth deny') >= 0) {
                  wx.showModal({
                    title: '需要授权',
                    content: '请授权保存图片到相册',
                    success: function(modalRes) {
                      if (modalRes.confirm) {
                        wx.openSetting();
                      }
                    }
                  });
                } else {
                  wx.showToast({ title: '保存失败', icon: 'none' });
                }
              }
            });
          } else {
            wx.showToast({ title: 'CSV文件请用分享功能', icon: 'none' });
          }
        } else if (res.tapIndex === 2) {
          // 用其他应用打开
          exportModule.openFile(filePath, fileType).then(function() {
            wx.showToast({ title: '已打开文件', icon: 'success' });
          }).catch(function(err) {
            wx.showToast({ title: '打开失败', icon: 'none' });
          });
        }
      }
    });
  },

  /**
   * 显示多个文件操作选项
   */
  showMultiFileOptions: function(csvPath, csvName, chartPath) {
    var self = this;
    wx.showActionSheet({
      itemList: ['分享CSV数据', '分享图表图片', '保存图表到相册'],
      success: function(res) {
        if (res.tapIndex === 0) {
          // 分享CSV
          if (wx.shareFileMessage) {
            wx.shareFileMessage({
              filePath: csvPath,
              fileName: csvName,
              success: function() {
                wx.showToast({ title: 'CSV分享成功', icon: 'success' });
              },
              fail: function() {
                wx.showToast({ title: '分享失败', icon: 'none' });
              }
            });
          }
        } else if (res.tapIndex === 1) {
          // 分享图表
          if (wx.shareFileMessage) {
            wx.shareFileMessage({
              filePath: chartPath,
              fileName: 'Acoustic_Chart.png',
              success: function() {
                wx.showToast({ title: '图表分享成功', icon: 'success' });
              },
              fail: function() {
                wx.showToast({ title: '分享失败', icon: 'none' });
              }
            });
          }
        } else if (res.tapIndex === 2) {
          // 保存图表到相册
          wx.saveImageToPhotosAlbum({
            filePath: chartPath,
            success: function() {
              wx.showToast({ title: '图表已保存到相册', icon: 'success' });
            },
            fail: function(err) {
              if (err.errMsg && err.errMsg.indexOf('auth deny') >= 0) {
                wx.showModal({
                  title: '需要授权',
                  content: '请授权保存图片到相册',
                  success: function(modalRes) {
                    if (modalRes.confirm) {
                      wx.openSetting();
                    }
                  }
                });
              } else {
                wx.showToast({ title: '保存失败', icon: 'none' });
              }
            }
          });
        }
      }
    });
  },

  // ================== 声速计算 ==================

  /**
   * 计算单组声速（使用Goertzel处理器，波节优先）
   * @param {Object} group - 测试组
   * @returns {Object|null} {speed, wavelength, peakCount, nodeCount}
   */
  calculateGroupSpeed: function(group) {
    if (!group || !group.dataPoints || group.dataPoints.length < 3) {
      console.log('[Result] calculateGroupSpeed: 数据不足');
      return null;
    }

    // 使用Goertzel处理器分析
    var analysis = goertzelProcessor.analyzeStandingWave(
      group.dataPoints,
      group.params.freq
    );

    console.log('[Result] analyzeStandingWave 返回:', analysis);
    console.log('[Result] soundSpeed:', analysis.soundSpeed, '类型:', typeof analysis.soundSpeed);
    console.log('[Result] wavelength:', analysis.wavelength, '类型:', typeof analysis.wavelength);

    // 强制转换为数字，确保不是 undefined
    var speed = Number(analysis.soundSpeed);
    var wavelength = Number(analysis.wavelength);
    var peakCount = Number(analysis.peakCount);
    var nodeCount = Number(analysis.nodeCount);

    console.log('[Result] 转换后 speed:', speed, 'wavelength:', wavelength);

    // 只要有分析结果就返回（包括波长为0的情况），让页面显示计算过的状态
    return {
      speed: isNaN(speed) ? 0 : speed,
      wavelength: isNaN(wavelength) ? 0 : wavelength,
      peakCount: isNaN(peakCount) ? 0 : peakCount,
      nodeCount: isNaN(nodeCount) ? 0 : nodeCount,
      fittedBiasModel: analysis.fittedBiasModel || null
    };
  },

  /**
   * 计算并更新所有组的声速
   */
  calculateSpeedOfSound: function() {
    var groups = this.data.testGroups;
    var hasCalculated = false;

    console.log('[Result] calculateSpeedOfSound, 组数:', groups.length);

    for (var i = 0; i < groups.length; i++) {
      var result = this.calculateGroupSpeed(groups[i]);
      console.log('[Result] 组', i, '计算结果:', result);
      if (result) {
        groups[i].calculatedSpeed = Number(result.speed);
        groups[i].wavelength = Number(result.wavelength);
        groups[i].peakCount = Number(result.peakCount);
        groups[i].nodeCount = Number(result.nodeCount);
        groups[i].fittedBiasModel = result.fittedBiasModel || null;
        hasCalculated = true;
        console.log('[Result] 组', i, '已设置 calculatedSpeed:', groups[i].calculatedSpeed);
      }
    }

    if (hasCalculated) {
      this.setData({ testGroups: groups });
      console.log('[Result] testGroups 已更新');
    }
  },

  /**
   * 完成分析：计算所有组声速 + 自动展示最新组的详细分析卡
   * 在测试完成(onComplete)和强制停止(sendStopCommand)时统一调用
   */
  finalizeAnalysis: function() {
    var groups = this.data.testGroups;
    if (groups.length === 0) return;

    // 1. 计算所有组的声速
    this.calculateSpeedOfSound();

    // 2. 自动展示最新组的详细分析结果
    var latestGroup = groups[groups.length - 1];
    if (latestGroup && latestGroup.dataPoints && latestGroup.dataPoints.length >= 3) {
      console.log('[Result] 开始分析, 数据点数:', latestGroup.dataPoints.length);
      var analysis = goertzelProcessor.analyzeStandingWave(
        latestGroup.dataPoints,
        latestGroup.params.freq
      );
      console.log('[Result] 分析结果:', analysis);
      // 只有分析有效（有wavelength字段且大于0）才设置analysisResult
      if (analysis && analysis.wavelength > 0) {
        this.setData({
          analysisResult: analysis,
          selectedGroupId: latestGroup.id,
          chartMode: 'single'
        });
        this.drawChart();
      } else {
        console.log('[Result] 分析结果无效, wavelength:', analysis ? analysis.wavelength : 'undefined');
        // 即使无效也设置，让页面显示提示信息
        this.setData({
          analysisResult: analysis,
          selectedGroupId: latestGroup.id,
          chartMode: 'single'
        });
      }
    }
  },

  // ================== 显示模式切换 ==================

  /**
   * 切换显示模式
   */
  switchDisplayMode: function(e) {
    var mode = e.currentTarget.dataset.mode;
    this.setData({ displayMode: mode });
    this.drawChart();
  },

  /**
   * 分析当前选中的测试组
   */
  analyzeSelectedGroup: function() {
    var groups = this.data.testGroups;
    var selectedId = this.data.selectedGroupId;

    if (!selectedId || groups.length === 0) {
      wx.showToast({ title: '请先选择测试组', icon: 'none' });
      return;
    }

    var group = groups.find(function(g) { return g.id === selectedId; });
    if (!group || !group.dataPoints || group.dataPoints.length < 3) {
      wx.showToast({ title: '数据不足，无法分析', icon: 'none' });
      return;
    }

    // 使用Goertzel处理器分析
    var analysis = goertzelProcessor.analyzeStandingWave(
      group.dataPoints,
      group.params.freq
    );

    this.setData({ analysisResult: analysis });

    // 更新组的计算结果（确保有默认值）
    group.calculatedSpeed = analysis.soundSpeed || 0;
    group.wavelength = analysis.wavelength || 0;
    group.peakCount = analysis.peakCount || 0;
    group.nodeCount = analysis.nodeCount || 0;

    this.setData({ testGroups: groups });
  },

  // ================== 批量导出图表（带水印）====================

  /**
   * 批量导出所有图表（总览+各组单组）
   */
  exportAllCharts: function() {
    var self = this;

    if (this.data.testGroups.length === 0) {
      wx.showToast({ title: '暂无数据', icon: 'none' });
      return;
    }

    if (!this.canvasInfo || !this.canvasInfo.canvas) {
      wx.showToast({ title: '图表未初始化', icon: 'none' });
      return;
    }

    wx.showLoading({ title: '生成图表...', mask: true });

    var images = [];
    var studentId = storage.getStudentId() || 'unknown';
    var timestamp = this.formatTimestamp(new Date());

    // 1. 生成总览图
    this.setData({ chartMode: 'overview', selectedGroupId: null });
    this.drawChart();

    setTimeout(function() {
      self.saveChartWithWatermark(studentId, timestamp, '总览').then(function(path) {
        images.push({ path: path, name: '总览图' });

        // 2. 依次为每组生成单组图
        self.exportGroupChartsRecursive(0, images, studentId, timestamp);
      }).catch(function(err) {
        wx.hideLoading();
        wx.showToast({ title: '导出失败', icon: 'none' });
      });
    }, 300);
  },

  /**
   * 递归导出各组图表
   */
  exportGroupChartsRecursive: function(index, images, studentId, timestamp) {
    var self = this;
    var groups = this.data.testGroups;

    if (index >= groups.length) {
      // 全部完成
      wx.hideLoading();
      this.showBatchExportOptions(images);
      return;
    }

    var group = groups[index];
    this.setData({
      chartMode: 'single',
      selectedGroupId: group.id
    });
    this.drawChart();

    setTimeout(function() {
      self.saveChartWithWatermark(studentId, timestamp, group.name).then(function(path) {
        images.push({ path: path, name: group.name });
        self.exportGroupChartsRecursive(index + 1, images, studentId, timestamp);
      }).catch(function(err) {
        wx.hideLoading();
        wx.showToast({ title: '导出失败', icon: 'none' });
      });
    }, 300);
  },

  /**
   * 保存带水印的图表
   */
  saveChartWithWatermark: function(studentId, timestamp, groupName) {
    var self = this;
    return new Promise(function(resolve, reject) {
      // 先获取Canvas临时文件
      wx.canvasToTempFilePath({
        canvas: self.canvasInfo.canvas,
        success: function(res) {
          // 创建临时canvas添加水印
          self.addWatermarkToImage(res.tempFilePath, studentId, timestamp, groupName)
            .then(resolve)
            .catch(reject);
        },
        fail: reject
      });
    });
  },

  /**
   * 为图片添加水印
   */
  addWatermarkToImage: function(imagePath, studentId, timestamp, groupName) {
    var self = this;
    return new Promise(function(resolve, reject) {
      var query = wx.createSelectorQuery().in(self);
      query.select('#watermarkCanvas')
        .fields({ node: true, size: true })
        .exec(function(res) {
          if (!res || !res[0] || !res[0].node) {
            // 如果没有水印canvas，直接返回原图
            resolve(imagePath);
            return;
          }

          var canvas = res[0].node;
          var ctx = canvas.getContext('2d');
          var width = res[0].width || 600;
          var height = res[0].height || 400;
          var dpr = wx.getWindowInfo().pixelRatio || 1;

          canvas.width = width * dpr;
          canvas.height = height * dpr;
          ctx.scale(dpr, dpr);

          // 绘制原图
          var img = canvas.createImage();
          img.src = imagePath;
          img.onload = function() {
            ctx.drawImage(img, 0, 0, width, height);

            // 添加水印背景条
            ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
            ctx.fillRect(0, height - 50, width, 50);

            // 绘制水印文字
            ctx.fillStyle = '#0c0a09';
            ctx.font = '14px Inter, sans-serif';
            ctx.textAlign = 'left';
            ctx.fillText('学号: ' + studentId, 12, height - 28);
            ctx.fillText('时间: ' + timestamp + (groupName ? ' | ' + groupName : ''), 12, height - 12);

            // 导出
            wx.canvasToTempFilePath({
              canvas: canvas,
              success: function(res) {
                resolve(res.tempFilePath);
              },
              fail: reject
            });
          };
          img.onerror = function() {
            resolve(imagePath); // 失败则返回原图
          };
        });
    });
  },

  /**
   * 格式化时间戳
   */
  formatTimestamp: function(date) {
    var year = date.getFullYear();
    var month = String(date.getMonth() + 1).padStart(2, '0');
    var day = String(date.getDate()).padStart(2, '0');
    var hours = String(date.getHours()).padStart(2, '0');
    var minutes = String(date.getMinutes()).padStart(2, '0');
    var seconds = String(date.getSeconds()).padStart(2, '0');
    return year + '-' + month + '-' + day + ' ' + hours + ':' + minutes + ':' + seconds;
  },

  /**
   * 显示批量导出选项 - 一键导出所有图到相册并提供分享
   */
  showBatchExportOptions: function(images) {
    var self = this;
    
    // 直接保存所有图片到相册
    wx.showLoading({ title: '保存到相册...', mask: true });
    
    var saveCount = 0;
    var failCount = 0;
    
    function saveNext(index) {
      if (index >= images.length) {
        wx.hideLoading();
        // 显示后续操作选项
        wx.showActionSheet({
          itemList: ['分享所有图片', '返回'],
          success: function(res) {
            if (res.tapIndex === 0) {
              self.showShareOptions(images);
            }
          }
        });
        return;
      }
      
      wx.saveImageToPhotosAlbum({
        filePath: images[index].path,
        success: function() {
          saveCount++;
          saveNext(index + 1);
        },
        fail: function(err) {
          failCount++;
          console.error('[Export] 保存图片失败:', err);
          saveNext(index + 1);
        }
      });
    }
    
    saveNext(0);
  },

  /**
   * 显示分享选项
   */
  showShareOptions: function(images) {
    var self = this;
    var items = images.map(function(img) {
      return '分享: ' + img.name;
    });
    items.push('取消');

    wx.showActionSheet({
      itemList: items,
      success: function(res) {
        if (res.tapIndex < images.length) {
          self.shareImage(images[res.tapIndex].path);
        }
      }
    });
  },

  /**
   * 分享图片
   */
  shareImage: function(imagePath) {
    if (wx.shareFileMessage) {
      wx.shareFileMessage({
        filePath: imagePath,
        fileName: '驻波曲线图.png',
        success: function() {
          wx.showToast({ title: '分享成功', icon: 'success' });
        },
        fail: function() {
          wx.showToast({ title: '分享失败', icon: 'none' });
        }
      });
    } else {
      wx.showToast({ title: '当前平台不支持分享', icon: 'none' });
    }
  },

  /**
   * 保存图片到相册
   */
  saveImageToAlbum: function(imagePath) {
    wx.saveImageToPhotosAlbum({
      filePath: imagePath,
      success: function() {
        wx.showToast({ title: '已保存到相册', icon: 'success' });
      },
      fail: function(err) {
        if (err.errMsg && err.errMsg.indexOf('auth deny') >= 0) {
          wx.showModal({
            title: '需要授权',
            content: '请授权保存图片到相册',
            success: function(res) {
              if (res.confirm) {
                wx.openSetting();
              }
            }
          });
        } else {
          wx.showToast({ title: '保存失败', icon: 'none' });
        }
      }
    });
  }
});
