/**
 * Goertzel处理器单元测试
 */

var processor = require('./goertzelProcessor.js');

function assert(condition, message) {
  if (!condition) {
    console.error('ASSERT FAILED: ' + message);
    return false;
  }
  console.log('PASS: ' + message);
  return true;
}

function runTests() {
  console.log('=== Goertzel Processor Tests ===\n');

  var allPassed = true;

  // 测试1: 归一化
  console.log('--- Test 1: normalizeData ---');
  var testData = [
    { x: 0, amp: 100 },
    { x: 10, amp: 200 },
    { x: 20, amp: 50 }
  ];
  var norm = processor.normalizeData(testData);
  allPassed = assert(norm.maxValue === 200, 'Max value should be 200') && allPassed;
  allPassed = assert(norm.minValue === 50, 'Min value should be 50') && allPassed;
  allPassed = assert(norm.normalizedPoints[1].normalized === 100, 'Peak should be 100%') && allPassed;

  // 测试2: dB转换
  console.log('\n--- Test 2: convertToDb ---');
  var dbData = processor.convertToDb(testData);
  allPassed = assert(Math.abs(dbData[1].db - 0) < 0.1, 'Max should be 0dB') && allPassed;
  allPassed = assert(dbData[0].db < 0, 'Non-max should be negative dB') && allPassed;

  // 测试3: 极值检测
  console.log('\n--- Test 3: findExtrema ---');
  var waveData = [
    { x: 0, amp: 0 },
    { x: 5, amp: 100 },
    { x: 10, amp: 0 },
    { x: 15, amp: 100 },
    { x: 20, amp: 0 }
  ];
  var extrema = processor.findExtrema(waveData);
  allPassed = assert(extrema.peaks.length === 2, 'Should find 2 peaks') && allPassed;
  allPassed = assert(extrema.nodes.length === 1, 'Should find 1 node (only internal points)') && allPassed;

  // 测试4: 插值
  console.log('\n--- Test 4: parabolicInterpolation ---');
  var interp = processor.parabolicInterpolation(waveData, 1);
  allPassed = assert(interp !== null, 'Interpolation should return result') && allPassed;
  allPassed = assert(interp.x >= 5 && interp.x <= 5, 'Interpolated x near center') && allPassed;

  // 测试5: 波长计算
  console.log('\n--- Test 5: calculateWavelength ---');
  var nodes = [{ x: 10, amp: 0 }, { x: 20, amp: 0 }];
  var wave = processor.calculateWavelength(nodes);
  allPassed = assert(wave.halfWavelength === 10, 'Half wavelength should be 10') && allPassed;
  allPassed = assert(wave.wavelength === 20, 'Wavelength should be 20') && allPassed;

  // 测试6: 声速计算
  console.log('\n--- Test 6: calculateSoundSpeed ---');
  var speed = processor.calculateSoundSpeed(1000, 340);
  allPassed = assert(Math.abs(speed - 340) < 0.1, 'Speed should be 340m/s') && allPassed;

  // 测试7: 完整分析
  console.log('\n--- Test 7: analyzeStandingWave ---');
  var analysis = processor.analyzeStandingWave(waveData, 1000);
  allPassed = assert(analysis.peakCount === 2, 'Analysis should find 2 peaks') && allPassed;
  // 注意：测试数据只有5个点，波节数量不足以计算波长
  allPassed = assert(analysis.wavelength >= 0, 'Wavelength should be calculated or 0') && allPassed;

  // 测试8: 频率验证
  console.log('\n--- Test 8: validateFrequency ---');
  var valid = processor.validateFrequency(10000);
  allPassed = assert(valid.valid === true, '10kHz should be valid') && allPassed;

  var invalid = processor.validateFrequency(3000);
  allPassed = assert(invalid.valid === false, '3kHz should be invalid') && allPassed;

  // 测试9: 推荐参数
  console.log('\n--- Test 9: getRecommendedParams ---');
  var rec = processor.getRecommendedParams(15000);
  allPassed = assert(rec.stepDistance === 0.5, '15kHz should recommend 0.5mm step') && allPassed;
  allPassed = assert(rec.samplingTime === 300, '15kHz should recommend 300ms') && allPassed;

  console.log('\n=== Test Summary ===');
  if (allPassed) {
    console.log('All tests PASSED!');
  } else {
    console.log('Some tests FAILED!');
  }

  return allPassed;
}

module.exports = { runTests: runTests };

// 如果直接运行此文件
if (typeof wx === 'undefined') {
  runTests();
}
