var app = getApp();
var bluetooth = require('../../utils/bluetooth.js');
var TARGET_DEVICE_NAME = 'Acoustic_Instrument';
var SEARCH_TIMEOUT = 15000; // 搜索超时 15 秒

Page({
  data: {
    isConnecting: false,
    connected: false,
    statusMsg: '请打开设备电源并连接蓝牙'
  },

  searchTimer: null,

  startConnect: function() {
    var self = this;
    this.setData({ isConnecting: true, statusMsg: '初始化蓝牙...' });

    wx.openBluetoothAdapter({
      success: function() {
        self.startDeviceDiscovery();
      },
      fail: function() {
        self.setData({ isConnecting: false, statusMsg: '请开启手机蓝牙' });
      }
    });
  },

  startDeviceDiscovery: function() {
    var self = this;
    this.setData({ statusMsg: '正在搜索设备...' });

    wx.startBluetoothDevicesDiscovery({
      allowDuplicatesKey: false,
      success: function() {
        self.searchTimer = setTimeout(function() {
          self.handleSearchTimeout();
        }, SEARCH_TIMEOUT);

        wx.onBluetoothDeviceFound(function(res) {
          var devices = res.devices || [];
          for (var i = 0; i < devices.length; i++) {
            var device = devices[i];
            if (device.name === TARGET_DEVICE_NAME || device.localName === TARGET_DEVICE_NAME) {
              clearTimeout(self.searchTimer);
              self.searchTimer = null;
              wx.stopBluetoothDevicesDiscovery();
              self.connectToDevice(device.deviceId);
              break;
            }
          }
        });
      },
      fail: function() {
        self.setData({ isConnecting: false, statusMsg: '搜索启动失败' });
      }
    });
  },

  handleSearchTimeout: function() {
    wx.stopBluetoothDevicesDiscovery();
    this.setData({ isConnecting: false, statusMsg: '搜索超时，请确认设备已开机' });
    wx.showToast({ title: '未找到设备', icon: 'none' });
  },

  connectToDevice: function(deviceId) {
    var self = this;
    this.setData({ statusMsg: '正在建立连接...' });

    wx.createBLEConnection({
      deviceId: deviceId,
      timeout: 10000,
      success: function() {
        app.globalData.deviceId = deviceId;
        app.globalData.connected = true;
        self.setData({ connected: true, isConnecting: false, statusMsg: '连接成功！' });
        
        // 检查用户是否已登录
        if (!app.globalData.userInfo) {
          wx.showModal({
            title: '未登录',
            content: '请先返回登录页面输入姓名和学号',
            showCancel: false,
            success: function() {
              wx.redirectTo({ url: '/pages/login/login' });
            }
          });
          return;
        }
        
        self.getDeviceServices(deviceId);
      },
      fail: function() {
        self.setData({ isConnecting: false, statusMsg: '连接失败，请重试' });
      }
    });
  },

  getDeviceServices: function(deviceId) {
    var self = this;
    wx.getBLEDeviceServices({
      deviceId: deviceId,
      success: function() {
        wx.getBLEDeviceCharacteristics({
          deviceId: deviceId,
          serviceId: app.globalData.SERVICE_UUID,
          success: function() {
            wx.notifyBLECharacteristicValueChange({
              state: true,
              deviceId: deviceId,
              serviceId: app.globalData.SERVICE_UUID,
              characteristicId: app.globalData.TX_UUID,
              success: function() {
                // 尝试协商更大的MTU（BLE 4.0默认仅20字节有效载荷）
                wx.setBLEMTU({
                  deviceId: deviceId,
                  mtu: 512,
                  complete: function(res) {
                    console.log('[BLE] MTU协商结果:', res);
                    // 无论MTU协商是否成功，都继续初始化监听器
                    // 通知使能后，立即注册全局BLE数据监听器
                    bluetooth.initBluetoothListener({});
                    wx.showToast({ title: '设备就绪' });
                    setTimeout(function() {
                      wx.navigateTo({ url: '/pages/params/params' });
                    }, 1000);
                  }
                });
              },
              fail: function() {
                wx.showToast({ title: '通知订阅失败', icon: 'none' });
              }
            });
          },
          fail: function() {
            wx.showToast({ title: '获取特征值失败', icon: 'none' });
          }
        });
      },
      fail: function() {
        wx.showToast({ title: '获取服务失败', icon: 'none' });
      }
    });
  },

  onUnload: function() {
    if (this.searchTimer) {
      clearTimeout(this.searchTimer);
      this.searchTimer = null;
    }
    if (!this.data.connected) {
      wx.stopBluetoothDevicesDiscovery();
    }
  }
});
