/**
 * Bluetooth 模块单元测试
 * 测试所有导出函数的边界情况和核心逻辑
 * 
 * 运行方式：在微信开发者工具控制台中引入执行
 */

// 模拟全局 app 对象
const mockApp = {
  globalData: {
    deviceId: 'test-device-id',
    connected: true,
    SERVICE_UUID: '6E400001-B5A3-F393-E0A9-E50E24DCCA9E',
    RX_UUID: '6E400002-B5A3-F393-E0A9-E50E24DCCA9E',
    TX_UUID: '6E400003-B5A3-F393-E0A9-E50E24DCCA9E'
  }
};

// 模拟微信小程序 API
const mockWx = {
  onBLECharacteristicValueChange: function(fn) { mockWx._bleCallback = fn; },
  onBLEConnectionStateChange: function(fn) { mockWx._connectionCallback = fn; },
  writeBLECharacteristicValue: function(options) {
    setTimeout(function() {
      if (options.success) options.success({ errCode: 0 });
    }, 10);
  },
  _bleCallback: null,
  _connectionCallback: null
};

// 测试套件
const BluetoothTests = {
  name: 'Bluetooth Module Tests',
  results: [],
  
  // 断言辅助函数
  assert: function(condition, message) {
    if (condition) {
      console.log('  ✓ ' + message);
      this.results.push({ pass: true, message: message });
    } else {
      console.error('  ✗ ' + message);
      this.results.push({ pass: false, message: message });
    }
  },
  
  assertEqual: function(actual, expected, message) {
    const pass = actual === expected;
    this.assert(pass, message + ' (expected: ' + expected + ', actual: ' + actual + ')');
    return pass;
  },
  
  assertNotNull: function(value, message) {
    this.assert(value !== null && value !== undefined, message);
  },
  
  // 测试 ab2hexString
  testAb2HexString: function() {
    console.log('\n[Test] ab2hexString');
    
    // 测试空值
    this.assertEqual(bluetooth._ab2hexString(null), '', '空值应返回空字符串');
    this.assertEqual(bluetooth._ab2hexString(new ArrayBuffer(0)), '', '空buffer应返回空字符串');
    
    // 测试正常转换（使用实际ESP32协议格式）
    const str = 'RES,X:10.5,AMP:123.4';
    const buffer = bluetooth._string2ab(str);
    const result = bluetooth._ab2hexString(buffer);
    this.assertEqual(result, str, '字符串应正确转换回原文');
    
    // 测试特殊字符
    const special = 'DONE\nHOME_FAIL';
    const specialBuffer = bluetooth._string2ab(special);
    const specialResult = bluetooth._ab2hexString(specialBuffer);
    this.assertEqual(specialResult, special, '特殊字符应正确转换');
  },
  
  // 测试 string2ab
  testString2ab: function() {
    console.log('\n[Test] string2ab');
    
    // 测试空值
    this.assertEqual(bluetooth._string2ab('').byteLength, 0, '空字符串应返回空buffer');
    this.assertEqual(bluetooth._string2ab(null).byteLength, 0, 'null应返回空buffer');
    
    // 测试正常转换
    const str = 'START FREQ:2000';
    const buffer = bluetooth._string2ab(str);
    this.assertEqual(buffer.byteLength, str.length, 'buffer长度应等于字符串长度');
    
    // 验证数据正确性
    const view = new DataView(buffer);
    this.assertEqual(view.getUint8(0), str.charCodeAt(0), '首字符应正确编码');
  },
  
  // 测试 parseDataLine
  testParseDataLine: function() {
    console.log('\n[Test] parseDataLine');
    
    // 测试空值
    this.assertEqual(bluetooth._parseDataLine(null), null, 'null应返回null');
    this.assertEqual(bluetooth._parseDataLine(''), null, '空字符串应返回null');
    this.assertEqual(bluetooth._parseDataLine('   '), null, '空白字符串应返回null');
    
    // 测试正确数据格式（ESP32发送格式：RES,X:10.5,AMP:123.4）
    const valid = bluetooth._parseDataLine('RES,X:10.5,AMP:123.4');
    this.assertNotNull(valid, '有效数据应解析成功');
    this.assertEqual(valid.x, 10.5, 'X值应正确解析');
    this.assertEqual(valid.amp, 123.4, 'Amp值应正确解析');
    
    // 测试不同数值
    const valid2 = bluetooth._parseDataLine('RES,X:0,AMP:0');
    this.assertEqual(valid2.x, 0, '零值应正确解析');
    this.assertEqual(valid2.amp, 0, '零值应正确解析');
    
    // 测试带空格
    const withSpace = bluetooth._parseDataLine('  RES,X:99.99,AMP:999.9  ');
    this.assertNotNull(withSpace, '带空格的数据应解析成功');
    this.assertEqual(withSpace.x, 99.99, '带空格时应正确解析X');
    
    // 测试错误格式
    this.assertEqual(bluetooth._parseDataLine('RES'), null, '不完整数据应返回null');
    this.assertEqual(bluetooth._parseDataLine('X:10.5'), null, '缺少RES前缀应返回null');
    this.assertEqual(bluetooth._parseDataLine('RES,X:abc,AMP:123'), null, '非数字应返回null');
    this.assertEqual(bluetooth._parseDataLine('DONE'), null, 'DONE不是数据行');
    this.assertEqual(bluetooth._parseDataLine('HOME_FAIL'), null, 'HOME_FAIL不是数据行');
  },
  
  // 测试 processBuffer - 分包粘包处理
  testProcessBuffer: function() {
    console.log('\n[Test] processBuffer - 分包粘包处理');
    
    let receivedData = [];
    let completed = false;
    let success = false;
    
    // 初始化监听
    bluetooth.initBluetoothListener({
      onData: function(data) { receivedData.push(data); },
      onComplete: function(isSuccess) { completed = true; success = isSuccess; }
    });
    
    bluetooth.clearBuffer();
    receivedData = [];
    completed = false;
    
    // 测试单条完整数据
    bluetooth._processBuffer('RES,X:10.5,AMP:123.4\n');
    this.assertEqual(receivedData.length, 1, '单条数据应被解析');
    this.assertEqual(receivedData[0].x, 10.5, '第一条数据X应正确');
    
    // 测试粘包 - 多条数据在一起
    bluetooth.clearBuffer();
    receivedData = [];
    bluetooth._processBuffer('RES,X:1,AMP:100\nRES,X:2,AMP:200\n');
    this.assertEqual(receivedData.length, 2, '粘包数据应正确分割');
    this.assertEqual(receivedData[0].x, 1, '第一条应正确');
    this.assertEqual(receivedData[1].x, 2, '第二条应正确');
    
    // 测试分包 - 数据被分成两次接收
    bluetooth.clearBuffer();
    receivedData = [];
    bluetooth._processBuffer('RES,X:3,AMP:');
    this.assertEqual(receivedData.length, 0, '不完整数据应等待');
    bluetooth._processBuffer('300\nRES,X:4,AMP:400\n');
    this.assertEqual(receivedData.length, 2, '分包后应正确合并');
    this.assertEqual(receivedData[0].x, 3, '分包合并后X应正确');
    
    // 测试完成标记
    bluetooth.clearBuffer();
    completed = false;
    bluetooth._processBuffer('DONE\n');
    this.assert(completed, 'DONE应触发完成回调');
    this.assert(success, 'DONE应标记为成功');
    
    // 测试失败标记
    bluetooth.clearBuffer();
    completed = false;
    success = true;
    bluetooth._processBuffer('HOME_FAIL\n');
    this.assert(completed, 'HOME_FAIL应触发完成回调');
    this.assert(!success, 'HOME_FAIL应标记为失败');
    
    // 测试空值
    bluetooth.clearBuffer();
    receivedData = [];
    bluetooth._processBuffer(null);
    bluetooth._processBuffer('');
    this.assertEqual(receivedData.length, 0, '空数据不应产生解析结果');
  },
  
  // 测试 sendCommand 参数验证
  testSendCommandValidation: function() {
    console.log('\n[Test] sendCommand 参数验证');
    
    // 设置模拟环境
    getApp = function() { return mockApp; };
    
    // 测试空指令
    bluetooth.sendCommand('').then(function() {
      console.log('  ✗ 空指令应被拒绝');
    }).catch(function(err) {
      console.log('  ✓ 空指令被正确拒绝');
    });
    
    // 测试 null 指令
    bluetooth.sendCommand(null).then(function() {
      console.log('  ✗ null指令应被拒绝');
    }).catch(function(err) {
      console.log('  ✓ null指令被正确拒绝');
    });
  },
  
  // 运行所有测试
  runAll: function() {
    console.log('\n=================================');
    console.log('Bluetooth Module Unit Tests');
    console.log('=================================');
    
    this.results = [];
    
    this.testAb2HexString();
    this.testString2ab();
    this.testParseDataLine();
    this.testProcessBuffer();
    this.testSendCommandValidation();
    
    // 统计结果
    const passed = this.results.filter(function(r) { return r.pass; }).length;
    const total = this.results.length;
    
    console.log('\n=================================');
    console.log('测试结果: ' + passed + '/' + total + ' 通过');
    console.log('=================================\n');
    
    return { passed: passed, total: total };
  }
};

// 导出测试套件
module.exports = BluetoothTests;

// 如果在控制台直接运行
if (typeof window !== 'undefined' && window.console) {
  // 延迟执行，确保模块已加载
  setTimeout(function() {
    BluetoothTests.runAll();
  }, 100);
}
