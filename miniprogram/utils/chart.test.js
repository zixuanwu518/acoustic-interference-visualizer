/**
 * Chart 模块单元测试
 * 测试图表绘制相关函数
 */

const chart = require('./chart.js');

const ChartTests = {
  name: 'Chart Module Tests',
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
    this.assert(pass, message + ' (expected: ' + expected + ', actual: ' + actual + ')');
    return pass;
  },
  
  assertApprox: function(actual, expected, tolerance, message) {
    const pass = Math.abs(actual - expected) <= tolerance;
    this.assert(pass, message + ' (expected: ~' + expected + ', actual: ' + actual + ')');
    return pass;
  },
  
  // 测试 calculateIdealCurve
  testCalculateIdealCurve: function() {
    console.log('\n[Test] calculateIdealCurve');
    
    // 测试默认值
    const defaultResult = chart.calculateIdealCurve(0, 0, 0, 0);
    this.assert(defaultResult.points.length > 0, '默认值应返回有效结果');
    this.assert(defaultResult.wavelength > 0, '波长应大于0');
    
    // 测试正常参数
    const result = chart.calculateIdealCurve(100, 50, 2000, 340000);
    this.assertEqual(result.points.length, 51, '点数应为 numPoints + 1');
    this.assertApprox(result.wavelength, 170, 1, '波长应为 340000/2000 = 170mm');
    
    // 验证驻波公式 A(x) = |sin(2πx/λ)|
    // 当 x = 0 时，amp 应为 0
    this.assertApprox(result.points[0].amp, 0, 0.001, 'x=0 时振幅应为 0');
    
    // 当 x = λ/4 时，amp 应为 1
    const quarterWaveIndex = Math.round((result.wavelength / 4) / 100 * 50);
    if (quarterWaveIndex < result.points.length) {
      this.assertApprox(result.points[quarterWaveIndex].amp, 1, 0.1, 'x=λ/4 时振幅应接近 1');
    }
    
    // 测试边界值
    const edgeResult = chart.calculateIdealCurve(-100, -10, -1000, -1000);
    this.assert(edgeResult.points.length > 0, '负数参数应使用默认值');
  },
  
  // 测试 calculateRange
  testCalculateRange: function() {
    console.log('\n[Test] calculateRange');
    
    // 测试空数组
    const emptyRange = chart._calculateRange([], 0, false);
    this.assertEqual(emptyRange.maxX, 100, '无数据时 maxX 应为默认值 100');
    this.assertEqual(emptyRange.maxAmp, 1, '无数据时 maxAmp 应为默认值 1');
    this.assertEqual(emptyRange.minAmp, 0, '无数据时 minAmp 应为 0');
    
    // 测试有数据的情况
    const groups = [
      {
        visible: true,
        dataPoints: [
          { x: 10, amp: 100 },
          { x: 20, amp: 200 },
          { x: 30, amp: 150 }
        ]
      }
    ];
    const range = chart._calculateRange(groups, 0, false);
    this.assertApprox(range.maxX, 31.5, 1, 'maxX 应为最大 x * 1.05');
    this.assertEqual(range.maxAmp, 200, 'maxAmp 应为最大振幅');
    this.assertEqual(range.minAmp, 100, 'minAmp 应为最小振幅');
    
    // 测试不可见组被忽略
    const hiddenGroup = [
      { visible: false, dataPoints: [{ x: 100, amp: 500 }] },
      { visible: true, dataPoints: [{ x: 10, amp: 50 }] }
    ];
    const hiddenRange = chart._calculateRange(hiddenGroup, 0, false);
    this.assertEqual(hiddenRange.maxAmp, 50, '不可见组应被忽略');
    
    // 测试理想曲线影响范围
    const idealRange = chart._calculateRange([], 200, true);
    this.assertEqual(idealRange.maxX, 210, '理想曲线应扩展 maxX');
    this.assertEqual(idealRange.maxAmp, 1, '理想曲线应设置 maxAmp 最小为 1');
  },
  
  // 测试 getColor
  testGetColor: function() {
    console.log('\n[Test] getColor');
    
    // 测试正常索引
    const color0 = chart.getColor(0);
    this.assert(color0 && color0.main, '索引 0 应返回有效颜色');
    
    const color1 = chart.getColor(1);
    this.assert(color1 && color1.main, '索引 1 应返回有效颜色');
    this.assert(color0.main !== color1.main, '不同索引应返回不同颜色');
    
    // 测试循环
    const paletteLength = chart.COLOR_PALETTE.length;
    const colorCycle = chart.getColor(paletteLength);
    this.assertEqual(colorCycle.main, color0.main, '颜色应循环');
    
    // 测试负数
    const colorNeg = chart.getColor(-1);
    this.assert(colorNeg && colorNeg.main, '负数索引应返回有效颜色');
  },
  
  // 测试常量
  testConstants: function() {
    console.log('\n[Test] Constants');
    
    // 测试颜色调色板
    this.assert(chart.COLOR_PALETTE && chart.COLOR_PALETTE.length > 0, 'COLOR_PALETTE 应存在');
    this.assertEqual(chart.COLOR_PALETTE.length, 8, '应有 8 种颜色');
    
    // 测试每种颜色格式
    for (let i = 0; i < chart.COLOR_PALETTE.length; i++) {
      const color = chart.COLOR_PALETTE[i];
      this.assert(color.main && color.main[0] === '#', '颜色 ' + i + ' 应有 main 属性');
      this.assert(color.light && color.light[0] === '#', '颜色 ' + i + ' 应有 light 属性');
      this.assert(color.alpha && color.alpha.indexOf('rgba') === 0, '颜色 ' + i + ' 应有 alpha 属性');
    }
    
    // 测试理想曲线颜色
    this.assert(chart.IDEAL_CURVE_COLOR && chart.IDEAL_CURVE_COLOR.main, 'IDEAL_CURVE_COLOR 应存在');
  },
  
  // 运行所有测试
  runAll: function() {
    console.log('\n=================================');
    console.log('Chart Module Unit Tests');
    console.log('=================================');
    
    this.results = [];
    
    this.testCalculateIdealCurve();
    this.testCalculateRange();
    this.testGetColor();
    this.testConstants();
    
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
module.exports = ChartTests;

// 如果在控制台直接运行
if (typeof window !== 'undefined' && window.console) {
  setTimeout(function() {
    ChartTests.runAll();
  }, 100);
}
