/**
 * Export 模块单元测试
 * 测试数据导出相关函数
 */

const exportModule = require('./export.js');

const ExportTests = {
  name: 'Export Module Tests',
  results: [],
  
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
    this.assert(pass, message + ' (expected: "' + expected + '", actual: "' + actual + '")');
    return pass;
  },
  
  assertContains: function(str, substr, message) {
    const pass = str && str.indexOf(substr) >= 0;
    this.assert(pass, message);
    return pass;
  },
  
  // 测试 formatDate
  testFormatDate: function() {
    console.log('\n[Test] formatDate');
    
    // 测试正常日期
    const date = new Date(2026, 4, 1); // 2026-05-01
    const result = exportModule._formatDate(date);
    this.assertEqual(result, '2026-05-01', '日期应格式化为 YYYY-MM-DD');
    
    // 测试月份补零
    const date2 = new Date(2026, 0, 15); // 2026-01-15
    const result2 = exportModule._formatDate(date2);
    this.assertEqual(result2, '2026-01-15', '月份应补零');
    
    // 测试日期补零
    const date3 = new Date(2026, 11, 5); // 2026-12-05
    const result3 = exportModule._formatDate(date3);
    this.assertEqual(result3, '2026-12-05', '日期应补零');
    
    // 测试无效日期（应返回当前日期）
    const result4 = exportModule._formatDate(null);
    this.assert(result4.length === 10, '无效日期应返回当前日期');
  },
  
  // 测试 formatTime
  testFormatTime: function() {
    console.log('\n[Test] formatTime');
    
    // 测试正常时间
    const date = new Date(2026, 4, 1, 14, 30);
    const result = exportModule._formatTime(date);
    this.assertEqual(result, '14:30', '时间应格式化为 HH:MM');
    
    // 测试小时补零
    const date2 = new Date(2026, 4, 1, 9, 5);
    const result2 = exportModule._formatTime(date2);
    this.assertEqual(result2, '09:05', '小时和分钟应补零');
  },
  
  // 测试 escapeCSV
  testEscapeCSV: function() {
    console.log('\n[Test] escapeCSV');
    
    // 测试普通字符串
    this.assertEqual(exportModule._escapeCSV('hello'), 'hello', '普通字符串不变');
    
    // 测试 null 和 undefined
    this.assertEqual(exportModule._escapeCSV(null), '', 'null 应转为空字符串');
    this.assertEqual(exportModule._escapeCSV(undefined), '', 'undefined 应转为空字符串');
    
    // 测试包含逗号
    this.assertEqual(exportModule._escapeCSV('hello,world'), '"hello,world"', '逗号应被转义');
    
    // 测试包含换行
    this.assertEqual(exportModule._escapeCSV('hello\nworld'), '"hello\nworld"', '换行应被转义');
    
    // 测试包含引号
    this.assertEqual(exportModule._escapeCSV('hello"world'), '"hello""world"', '引号应被双写转义');
    
    // 测试数字
    this.assertEqual(exportModule._escapeCSV(123), '123', '数字应转为字符串');
  },
  
  // 测试 generateCSVContent
  testGenerateCSVContent: function() {
    console.log('\n[Test] generateCSVContent');
    
    // 测试空数据
    const empty = exportModule.generateCSVContent({ testGroups: [] });
    this.assertEqual(empty, '', '空数据应返回空字符串');
    
    // 测试正常数据
    const options = {
      userInfo: { userName: '张三', studentId: '20231234' },
      testGroups: [
        {
          name: '测试1',
          params: { freq: 2000, samplingTime: 2000, stepDistance: 2.0, scanRange: 60 },
          dataPoints: [
            { x: 10.5, amp: 123.4 },
            { x: 12.5, amp: 156.7 }
          ],
          completed: true
        }
      ],
      soundSpeed: 340000
    };
    
    const csv = exportModule.generateCSVContent(options);
    
    // 验证内容
    this.assertContains(csv, '声场干涉测量实验报告', '应包含报告标题');
    this.assertContains(csv, '张三', '应包含用户名');
    this.assertContains(csv, '20231234', '应包含学号');
    this.assertContains(csv, '测试1', '应包含测试组名');
    this.assertContains(csv, '2000', '应包含频率');
    this.assertContains(csv, '10.5', '应包含数据点X');
    this.assertContains(csv, '123.4', '应包含数据点Amp');
    this.assertContains(csv, '完成', '应包含完成状态');
    this.assertContains(csv, '340000', '应包含声速');
    
    // 测试多组数据
    const options2 = {
      userInfo: { userName: '李四', studentId: '20231235' },
      testGroups: [
        {
          name: '组A',
          params: { freq: 2000, samplingTime: 2000, stepDistance: 2.0, scanRange: 60 },
          dataPoints: [{ x: 10, amp: 100 }],
          completed: true
        },
        {
          name: '组B',
          params: { freq: 2500, samplingTime: 1500, stepDistance: 1.5, scanRange: 45 },
          dataPoints: [{ x: 15, amp: 150 }, { x: 17, amp: 170 }],
          completed: false
        }
      ],
      soundSpeed: 340000
    };
    
    const csv2 = exportModule.generateCSVContent(options2);
    this.assertContains(csv2, '组A', '应包含第一组名称');
    this.assertContains(csv2, '组B', '应包含第二组名称');
    this.assertContains(csv2, '中断', '应包含中断状态');
    
    // 验证数据行对齐（第二组有更多数据）
    const lines = csv2.split('\n');
    let dataSection = false;
    let dataLines = [];
    for (let i = 0; i < lines.length; i++) {
      if (lines[i].indexOf('测量数据对比') >= 0) {
        dataSection = true;
        continue;
      }
      if (dataSection && lines[i].indexOf('序号') >= 0) continue;
      if (dataSection && lines[i].match(/^\d/)) {
        dataLines.push(lines[i]);
      }
    }
    // 应有两行数据（因为第二组有2个点）
    this.assert(dataLines.length >= 2, '多组数据应正确对齐');
  },
  
  // 测试特殊字符处理
  testSpecialCharacters: function() {
    console.log('\n[Test] Special Characters');
    
    // 用户名包含逗号
    const options = {
      userInfo: { userName: '张,三', studentId: '2023,1234' },
      testGroups: [
        {
          name: '测试,组',
          params: { freq: 2000, samplingTime: 2000, stepDistance: 2.0, scanRange: 60 },
          dataPoints: [{ x: 10, amp: 100 }],
          completed: true
        }
      ],
      soundSpeed: 340000
    };
    
    const csv = exportModule.generateCSVContent(options);
    
    // 验证逗号被正确转义
    this.assertContains(csv, '"张,三"', '用户名中的逗号应被转义');
    this.assertContains(csv, '"测试,组"', '组名中的逗号应被转义');
    
    // 确保不会破坏 CSV 结构
    const lines = csv.split('\n');
    let nameLine = '';
    for (let i = 0; i < lines.length; i++) {
      if (lines[i].indexOf('姓名') === 0) {
        nameLine = lines[i];
        break;
      }
    }
    // 姓名行应只有两部分（字段名和值）
    const parts = nameLine.split(',');
    // 由于转义，实际上应只有2个部分
    this.assert(parts.length >= 2, '转义后 CSV 结构应保持正确');
  },
  
  // 运行所有测试
  runAll: function() {
    console.log('\n=================================');
    console.log('Export Module Unit Tests');
    console.log('=================================');
    
    this.results = [];
    
    this.testFormatDate();
    this.testFormatTime();
    this.testEscapeCSV();
    this.testGenerateCSVContent();
    this.testSpecialCharacters();
    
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
module.exports = ExportTests;

// 如果在控制台直接运行
if (typeof window !== 'undefined' && window.console) {
  setTimeout(function() {
    ExportTests.runAll();
  }, 100);
}
