/**
 * 蓝牙通信模块
 * 封装BLE通信相关操作，处理分包/粘包问题
 * 
 * @module bluetooth
 * @version 1.1.0
 * 
 * 
 * - 全局监听器只注册一次（防止重复注册导致前一个闭包失效）
 * - 增加 pendingData 缓存，解决 START 指令与页面加载的竞态条件
 * - reset() 不再替换 callbacks 对象（避免闭包引用失效）
 * - 新增 setCallbacks() 方法，允许页面切换时仅更新回调
 */

var app = getApp();

// 数据缓冲区，用于处理分包/粘包
var bufferQueue = [];

// 蓝牙连接状态
var isConnected = false;

// 全局监听器是否已注册
var isListenerRegistered = false;

// 待处理的数据缓存（解决竞态条件：数据在回调注册前到达）
var pendingData = [];
var pendingComplete = null;  // 'done' 或 'fail'

// 回调函数存储（不替换对象，仅修改属性，保证闭包引用有效）
var callbacks = {
  onData: null,
  onComplete: null,
  onError: null,
  onConnectChange: null
};

/**
 * ArrayBuffer 转字符串
 * @param {ArrayBuffer} buffer - 二进制数据
 * @returns {string} 转换后的字符串
 */
function ab2hexString(buffer) {
  if (!buffer || buffer.byteLength === 0) {
    return '';
  }
  var uint8Array = new Uint8Array(buffer);
  var result = '';
  for (var i = 0; i < uint8Array.length; i++) {
    result += String.fromCharCode(uint8Array[i]);
  }
  return result;
}

/**
 * 字符串转 ArrayBuffer
 * @param {string} str - 字符串
 * @returns {ArrayBuffer} 转换后的二进制数据
 */
function string2ab(str) {
  if (!str || str.length === 0) {
    return new ArrayBuffer(0);
  }
  var buffer = new ArrayBuffer(str.length);
  var dataView = new DataView(buffer);
  for (var i = 0; i < str.length; i++) {
    dataView.setUint8(i, str.charCodeAt(i));
  }
  return buffer;
}

/**
 * 解析数据行
 * 支持两种格式（兼容旧版和新版ESP32固件）：
 *   新版（紧凑）: "R,xxx.xx,xxxxx.xx"     → {x, amp}
 *   旧版（详细）: "RES,X:xxx.xx,AMP:xxxxx.xx" → {x, amp}
 * @param {string} line - 数据行
 * @returns {Object|null} 解析结果 {x, amp} 或 null
 */
function parseDataLine(line) {
  if (!line || typeof line !== 'string') {
    return null;
  }
  
  var trimmed = line.trim();
  
  // 新版紧凑格式: "R,xxx.xx,xxxxx.xx"
  if (trimmed.indexOf('R,') === 0) {
    var parts = trimmed.split(',');
    if (parts.length >= 3) {
      var x = parseFloat(parts[1]);
      var amp = parseFloat(parts[2]);
      if (!isNaN(x) && !isNaN(amp)) {
        return { x: x, amp: amp };
      }
    }
    console.warn('[BLE] 紧凑格式解析失败: [' + trimmed + ']');
    return null;
  }
  
  // 旧版详细格式: "RES,X:xxx.xx,AMP:xxxxx.xx"
  if (trimmed.indexOf('RES') === 0) {
    var parts = trimmed.split(',');
    if (parts.length >= 2) {
      var xMatch = parts[0].match(/X:([\d.]+)/);
      var ampMatch = parts[1].match(/AMP:([\d.]+)/);
      if (xMatch && ampMatch) {
        var x = parseFloat(xMatch[1]);
        var amp = parseFloat(ampMatch[1]);
        if (!isNaN(x) && !isNaN(amp)) {
          return { x: x, amp: amp };
        }
      }
    }
    console.warn('[BLE] 详细格式解析失败: [' + trimmed + ']');
    return null;
  }
  
  return null;
}

/**
 * 处理缓冲区数据，解析完整的数据包
 * @param {string} newData - 新接收的数据
 */
function processBuffer(newData) {
  if (!newData || typeof newData !== 'string') {
    return;
  }
  
  // 将新数据加入缓冲区
  bufferQueue.push(newData);
  
  // 合并缓冲区内容
  var raw = bufferQueue.join('');
  
  // 按换行符分割（支持 \r\n 或 \n）
  var lines = raw.split(/\r?\n/);
  
  // 保留最后一段（可能不完整）
  var lastFragment = lines.pop();
  bufferQueue = lastFragment ? [lastFragment] : [];
  
  // 处理完整的行
  for (var i = 0; i < lines.length; i++) {
    var line = lines[i].trim();
    if (!line) {
      continue;
    }
    
    console.log('[BLE] 处理行: [' + line + ']');
    
    // 解析数据
    var parsed = parseDataLine(line);
    if (parsed) {
      console.log('[BLE] 解析成功: x=' + parsed.x + ', amp=' + parsed.amp);
      if (callbacks.onData) {
        callbacks.onData(parsed);
      } else {
        // 回调尚未注册，缓存数据
        console.log('[BLE] 回调未注册，缓存数据 (pendingData.length=' + (pendingData.length + 1) + ')');
        pendingData.push(parsed);
      }
      continue;
    }
    
    // 检查完成标记
    if (line === 'DONE') {
      console.log('[BLE] 收到DONE');
      clearBuffer();
      if (callbacks.onComplete) {
        callbacks.onComplete(true);
      } else {
        pendingComplete = 'done';
      }
      continue;
    }
    
    // 检查失败标记
    if (line === 'HOME_FAIL') {
      console.log('[BLE] 收到HOME_FAIL');
      clearBuffer();
      if (callbacks.onComplete) {
        callbacks.onComplete(false);
      } else {
        pendingComplete = 'fail';
      }
      continue;
    }
    
    // 未识别的行
    if (line.indexOf('R,') === 0 || line.indexOf('RES') === 0 || line.indexOf('AMP') !== -1) {
      console.warn('[BLE] 行包含数据标记但解析失败: [' + line + ']');
    }
  }
}

/**
 * 清空缓冲区
 */
function clearBuffer() {
  bufferQueue = [];
}

/**
 * 注册全局 BLE 监听器（只注册一次）
 * 在 BLE 连接建立、通知使能后尽早调用
 */
function registerGlobalListeners() {
  if (isListenerRegistered) {
    return;
  }
  isListenerRegistered = true;
  
  // 监听蓝牙数据
  wx.onBLECharacteristicValueChange(function(res) {
    if (!res || !res.characteristicId) {
      console.warn('[BLE] 收到空通知');
      return;
    }
    
    var txUuid = app.globalData.TX_UUID ? app.globalData.TX_UUID.toUpperCase() : '';
    var resUuid = res.characteristicId.toUpperCase();
    console.log('[BLE] 收到通知, UUID=' + resUuid + ', 期望=' + txUuid);
    
    if (resUuid === txUuid) {
      var data = ab2hexString(res.value);
      console.log('[BLE] 解码数据: [' + data + ']');
      if (data) {
        processBuffer(data);
      }
    } else {
      console.warn('[BLE] UUID不匹配, 跳过');
    }
  });
  
  // 监听蓝牙连接状态变化
  wx.onBLEConnectionStateChange(function(res) {
    isConnected = res.connected;
    if (callbacks.onConnectChange) {
      callbacks.onConnectChange(res.connected);
    }
    if (!res.connected && callbacks.onError) {
      callbacks.onError('disconnected');
    }
  });
}

/**
 * 初始化蓝牙监听（兼容旧接口）
 * 注册全局监听器 + 设置回调
 * @param {Object} options - 配置选项
 */
function initBluetoothListener(options) {
  // 先注册全局监听器（只注册一次）
  registerGlobalListeners();
  
  // 设置回调
  setCallbacks(options);
}

/**
 * 仅设置回调函数（不重复注册全局监听器）
 * 用于页面切换时更新回调，处理缓存的数据
 * @param {Object} options - 配置选项
 * @param {Function} options.onData - 数据回调，参数: {x, amp}
 * @param {Function} options.onComplete - 完成回调，参数: isSuccess
 * @param {Function} options.onError - 错误回调，参数: errorType
 * @param {Function} options.onConnectChange - 连接状态变化回调，参数: isConnected
 */
function setCallbacks(options) {
  callbacks.onData = options && options.onData ? options.onData : null;
  callbacks.onComplete = options && options.onComplete ? options.onComplete : null;
  callbacks.onError = options && options.onError ? options.onError : null;
  callbacks.onConnectChange = options && options.onConnectChange ? options.onConnectChange : null;
  
  // 处理缓存的数据（解决竞态条件）
  if (pendingData.length > 0 && callbacks.onData) {
    var data = pendingData.slice();
    pendingData = [];
    for (var i = 0; i < data.length; i++) {
      callbacks.onData(data[i]);
    }
  }
  
  // 处理缓存的完成状态
  if (pendingComplete && callbacks.onComplete) {
    var complete = pendingComplete;
    pendingComplete = null;
    callbacks.onComplete(complete === 'done');
  }
}

/**
 * 发送停止指令
 * @returns {Promise<Object>} 发送结果
 */
function sendStopCommand() {
  return new Promise(function(resolve, reject) {
    if (!app.globalData.connected || !app.globalData.deviceId) {
      reject(new Error('设备未连接'));
      return;
    }
    
    var buffer = string2ab('STOP');
    
    wx.writeBLECharacteristicValue({
      deviceId: app.globalData.deviceId,
      serviceId: app.globalData.SERVICE_UUID,
      characteristicId: app.globalData.RX_UUID,
      value: buffer,
      success: function(res) {
        resolve(res);
      },
      fail: function(err) {
        reject(err);
      }
    });
  });
}

/**
 * 发送自定义指令
 * @param {string} command - 指令字符串
 * @returns {Promise<Object>} 发送结果
 */
function sendCommand(command) {
  return new Promise(function(resolve, reject) {
    if (!command || typeof command !== 'string') {
      reject(new Error('指令不能为空'));
      return;
    }
    
    if (!app.globalData.connected || !app.globalData.deviceId) {
      reject(new Error('设备未连接'));
      return;
    }
    
    var buffer = string2ab(command);
    
    wx.writeBLECharacteristicValue({
      deviceId: app.globalData.deviceId,
      serviceId: app.globalData.SERVICE_UUID,
      characteristicId: app.globalData.RX_UUID,
      value: buffer,
      success: function(res) {
        resolve(res);
      },
      fail: function(err) {
        reject(err);
      }
    });
  });
}

/**
 * 获取当前连接状态
 * @returns {boolean} 是否连接
 */
function getConnectionStatus() {
  return isConnected && app.globalData.connected;
}

/**
 * 重置模块状态
 * 注意：不替换 callbacks 对象（保证全局监听器闭包引用有效），
 * 仅将属性置空
 */
function reset() {
  clearBuffer();
  isConnected = false;
  pendingData = [];
  pendingComplete = null;
  // 不替换 callbacks 对象，只清空属性
  callbacks.onData = null;
  callbacks.onComplete = null;
  callbacks.onError = null;
  callbacks.onConnectChange = null;
}

// 导出模块
module.exports = {
  initBluetoothListener: initBluetoothListener,
  setCallbacks: setCallbacks,
  sendStopCommand: sendStopCommand,
  sendCommand: sendCommand,
  getConnectionStatus: getConnectionStatus,
  clearBuffer: clearBuffer,
  reset: reset,
  // 内部方法导出（用于测试）
  _ab2hexString: ab2hexString,
  _string2ab: string2ab,
  _parseDataLine: parseDataLine,
  _processBuffer: processBuffer,
  _getBuffer: function() { return bufferQueue; }
};
