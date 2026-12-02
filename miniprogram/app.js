App({
  onLaunch: function() {
    // 小程序启动时初始化
    console.log('驻波干涉自动扫描仪 启动');
    
    // 从本地存储加载用户信息
    var userInfo = wx.getStorageSync('userInfo');
    if (userInfo) {
      this.globalData.userInfo = userInfo;
      console.log('已加载用户信息:', userInfo.userName, userInfo.studentId);
    }
  },

  globalData: {
    // 用户信息
    userInfo: null,  // { userName: '姓名', studentId: '学号', loginTime: 'ISO时间' }
    
    // 蓝牙设备信息
    deviceId: '',
    connected: false,
    SERVICE_UUID: '6E400001-B5A3-F393-E0A9-E50E24DCCA9E',
    RX_UUID: '6E400002-B5A3-F393-E0A9-E50E24DCCA9E',
    TX_UUID: '6E400003-B5A3-F393-E0A9-E50E24DCCA9E'
  }
});
