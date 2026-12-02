/**
 * Goertzel数据处理模块
 * 处理从ESP32接收的Goertzel原始数据
 * 
 * @module goertzelProcessor
 * @version 1.0.0
 */

/**
 * 数据归一化 - 将原始值转换为相对百分比
 * @param {Array} dataPoints - 数据点数组 [{x, amp}]
 * @returns {Object} {normalizedPoints, maxValue, minValue}
 */
function normalizeData(dataPoints) {
  if (!dataPoints || dataPoints.length === 0) {
    return { normalizedPoints: [], maxValue: 0, minValue: 0 };
  }

  // 找到最大值和最小值
  let maxValue = 0;
  let minValue = Infinity;

  for (let i = 0; i < dataPoints.length; i++) {
    const amp = dataPoints[i].amp;
    if (amp > maxValue) maxValue = amp;
    if (amp < minValue) minValue = amp;
  }

  // 归一化到0-100%
  const normalizedPoints = dataPoints.map(function(point) {
    return {
      x: point.x,
      amp: point.amp,
      normalized: maxValue > 0 ? (point.amp / maxValue) * 100 : 0
    };
  });

  return {
    normalizedPoints: normalizedPoints,
    maxValue: maxValue,
    minValue: minValue
  };
}

/**
 * 转换为相对dB
 * @param {Array} dataPoints - 数据点数组 [{x, amp}]
 * @returns {Array} 带dB值的数据点 [{x, amp, db}]
 */
function convertToDb(dataPoints) {
  if (!dataPoints || dataPoints.length === 0) return [];

  // 找到最大值
  let maxValue = 0;
  for (let i = 0; i < dataPoints.length; i++) {
    if (dataPoints[i].amp > maxValue) maxValue = dataPoints[i].amp;
  }

  if (maxValue <= 0) return dataPoints;

  // 转换为dB（以最大值为0dB参考）
  return dataPoints.map(function(point) {
    const ratio = point.amp / maxValue;
    // 避免log(0)
    const db = ratio > 0.0001 ? 20 * Math.log10(ratio) : -80;
    return {
      x: point.x,
      amp: point.amp,
      db: db
    };
  });
}

/**
 * 检测局部极值点（波峰和波节）
 * @param {Array} dataPoints - 数据点数组 [{x, amp}]
 * @returns {Object} {peaks: [{x, amp, index}], nodes: [{x, amp, index}]}
 */
function findExtrema(dataPoints) {
  if (!dataPoints || dataPoints.length < 3) {
    return { peaks: [], nodes: [] };
  }

  const peaks = [];
  const nodes = [];

  for (let i = 1; i < dataPoints.length - 1; i++) {
    const prev = dataPoints[i - 1].amp;
    const curr = dataPoints[i].amp;
    const next = dataPoints[i + 1].amp;

    // 波峰：大于左右邻居
    if (curr > prev && curr > next) {
      peaks.push({
        x: dataPoints[i].x,
        amp: curr,
        index: i
      });
    }

    // 波节：小于左右邻居
    if (curr < prev && curr < next) {
      nodes.push({
        x: dataPoints[i].x,
        amp: curr,
        index: i
      });
    }
  }

  return { peaks: peaks, nodes: nodes };
}

/**
 * 抛物线插值 - 精确定位极值位置
 * @param {Array} dataPoints - 数据点数组
 * @param {number} centerIndex - 中心点索引（极值点）
 * @returns {Object} {x, amp} 插值后的精确位置
 */
function parabolicInterpolation(dataPoints, centerIndex) {
  if (!dataPoints || centerIndex < 1 || centerIndex >= dataPoints.length - 1) {
    return null;
  }

  const x1 = dataPoints[centerIndex - 1].x;
  const y1 = dataPoints[centerIndex - 1].amp;
  const x2 = dataPoints[centerIndex].x;
  const y2 = dataPoints[centerIndex].amp;
  const x3 = dataPoints[centerIndex + 1].x;
  const y3 = dataPoints[centerIndex + 1].amp;

  // 抛物线插值公式
  const denominator = 2 * (y1 - 2 * y2 + y3);
  if (Math.abs(denominator) < 1e-10) {
    // 三点共线或接近共线，返回中心点
    return { x: x2, amp: y2 };
  }

  // 计算偏移量
  const delta = (y1 - y3) / denominator;
  const interpolatedX = x2 + delta * (x3 - x1) / 2;

  // 计算插值后的幅度
  const interpolatedAmp = y2 - (y1 - y3) * (y1 - y3) / (8 * denominator);

  return {
    x: interpolatedX,
    amp: interpolatedAmp
  };
}

/**
 * 使用插值精确定位所有极值点
 * @param {Array} dataPoints - 数据点数组
 * @returns {Object} {peaks: [{x, amp}], nodes: [{x, amp}]}
 */
function findPreciseExtrema(dataPoints) {
  const extrema = findExtrema(dataPoints);

  // 对波峰进行插值
  const precisePeaks = extrema.peaks.map(function(peak) {
    const interpolated = parabolicInterpolation(dataPoints, peak.index);
    return interpolated || { x: peak.x, amp: peak.amp };
  });

  // 对波节进行插值
  const preciseNodes = extrema.nodes.map(function(node) {
    const interpolated = parabolicInterpolation(dataPoints, node.index);
    return interpolated || { x: node.x, amp: node.amp };
  });

  return {
    peaks: precisePeaks,
    nodes: preciseNodes
  };
}

/**
 * 计算波长（使用波节间距）
 * @param {Array} nodes - 波节位置数组 [{x, amp}]
 * @returns {Object} {wavelength, halfWavelength, nodeSpacings: [间距数组]}
 */
function calculateWavelength(nodes) {
  if (!nodes || nodes.length < 2) {
    console.log('[Goertzel] 波节数量不足:', nodes ? nodes.length : 0);
    return { wavelength: 0, halfWavelength: 0, nodeSpacings: [] };
  }

  // 计算相邻波节间距
  const spacings = [];
  for (let i = 1; i < nodes.length; i++) {
    const spacing = Math.abs(nodes[i].x - nodes[i - 1].x);
    spacings.push(spacing);
  }

  // 平均间距 = 半波长
  const avgSpacing = spacings.reduce(function(sum, s) { return sum + s; }, 0) / spacings.length;

  console.log('[Goertzel] 波节间距计算:', {
    nodeCount: nodes.length,
    spacings: spacings,
    avgSpacing: avgSpacing,
    wavelength: avgSpacing * 2
  });

  return {
    wavelength: avgSpacing * 2,
    halfWavelength: avgSpacing,
    nodeSpacings: spacings
  };
}

/**
 * 计算声速
 * @param {number} freq - 频率(Hz)
 * @param {number} wavelength - 波长(mm)
 * @returns {number} 声速(m/s)
 */
function calculateSoundSpeed(freq, wavelength) {
  if (!freq || freq <= 0 || !wavelength || wavelength <= 0) {
    return 0;
  }
  // v = f * λ，波长从mm转换为m
  return freq * (wavelength / 1000);
}

/**
 * 完整的驻波分析
 * @param {Array} dataPoints - 原始数据点 [{x, amp}]
 * @param {number} freq - 测试频率(Hz)
 * @returns {Object} 完整分析结果
 */
function analyzeStandingWave(dataPoints, freq) {
  if (!dataPoints || dataPoints.length < 3) {
    return {
      error: '数据点不足，无法分析'
    };
  }

  // 1. 归一化
  const normalized = normalizeData(dataPoints);

  // 2. 转换为dB
  const dbData = convertToDb(dataPoints);

  // 3. 检测极值点
  const extrema = findPreciseExtrema(dataPoints);

  // 4. 计算波长（优先使用波节）
  const waveResult = calculateWavelength(extrema.nodes);

  // 5. 计算声速
  const speed = calculateSoundSpeed(freq, waveResult.wavelength);

  // 6. 使用波峰验证
  const peakWaveResult = calculateWavelength(extrema.peaks);
  const peakSpeed = calculateSoundSpeed(freq, peakWaveResult.wavelength);

  // 7. 拟合带偏置修正正弦模型
  const fittedBiasModel = fitBiasSineModel(extrema, freq, speed * 1000 || 340000);

  return {
    // 原始数据
    rawData: dataPoints,
    normalizedData: normalized.normalizedPoints,
    dbData: dbData,

    // 极值点
    peaks: extrema.peaks,
    nodes: extrema.nodes,
    peakCount: extrema.peaks.length,
    nodeCount: extrema.nodes.length,

    // 波长计算（波节优先）
    wavelength: waveResult.wavelength,
    halfWavelength: waveResult.halfWavelength,
    nodeSpacings: waveResult.nodeSpacings,

    // 声速
    soundSpeed: speed,

    // 验证（波峰计算结果）
    peakWavelength: peakWaveResult.wavelength,
    peakSoundSpeed: peakSpeed,

    // 数据范围
    maxValue: normalized.maxValue,
    minValue: normalized.minValue,

    // 带偏置修正正弦模型拟合参数
    fittedBiasModel: fittedBiasModel
  };
}

/**
 * 设备物理常量
 * 行程：最右侧(测量起始点) 260mm，最左侧 20mm，可用行程 240mm
 */
var DEVICE_CONST = {
  SAFE_RANGE_MM: 240,
  MIN_FREQ: 700,
  WARN_FREQ: 1000,
  MAX_FREQ: 20000,
  SOUND_SPEED: 340
};

/**
 * 根据频率计算推荐步距（保证每个半波长至少10个采样点）
 */
function calcRecommendedStep(freq) {
  if (freq < 2000) return 5.0;
  if (freq < 6000) return 2.0;
  if (freq < 12000) return 1.0;
  return 0.5;
}

/**
 * 根据频率计算推荐采样时间
 */
function calcRecommendedTime(freq) {
  if (freq < 3000) return 1000;
  if (freq < 12000) return 500;
  return 300;
}

/**
 * 获取推荐测试参数（基于230mm可用行程：250mm-20mm）
 * @param {number} freq - 频率(Hz)
 * @returns {Object} 推荐参数
 */
function getRecommendedParams(freq) {
  var C = DEVICE_CONST;
  var stepDistance = calcRecommendedStep(freq);
  var samplingTime = calcRecommendedTime(freq);
  var totalPoints = Math.floor(C.SAFE_RANGE_MM / stepDistance);

  return {
    minFreq: C.MIN_FREQ,
    maxFreq: C.MAX_FREQ,
    warnFreq: C.WARN_FREQ,
    stepDistance: stepDistance,
    samplingTime: samplingTime,
    totalPoints: totalPoints,
    safeRange: C.SAFE_RANGE_MM,
    isValid: freq >= C.MIN_FREQ && freq <= C.MAX_FREQ
  };
}

/**
 * 验证频率是否在有效范围内
 * @param {number} freq - 频率(Hz)
 * @returns {Object} {valid, level, message}
 *   level: 'ok' | 'warning' | 'error'
 */
function validateFrequency(freq) {
  var C = DEVICE_CONST;

  if (!freq || freq <= 0) {
    return { valid: false, level: 'error', message: '请输入有效的频率值' };
  }

  if (freq > C.MAX_FREQ) {
    return {
      valid: false,
      level: 'error',
      message: '频率过高：' + freq + 'Hz。最高可测频率为' + C.MAX_FREQ + 'Hz（受48kHz采样率限制）'
    };
  }

  if (freq < C.MIN_FREQ) {
    return {
      valid: false,
      level: 'error',
      message: '频率过低：' + freq + 'Hz。最低可测频率为' + C.MIN_FREQ + 'Hz（240mm行程内无法观测完整半周期）'
    };
  }

  if (freq < C.WARN_FREQ) {
    return {
      valid: true,
      level: 'warning',
      message: '频率较低：' + freq + 'Hz，建议' + C.WARN_FREQ + 'Hz以上以获得更精确的波长测量（当前可测但波节数较少）'
    };
  }

  return { valid: true, level: 'ok', message: '' };
}

/**
 * 带偏置的修正正弦模型参数拟合
 * 模型：p(x) = A_offset + A_amplitude * |sin(k*x + phi)|
 * 
 * 参数估计方法：
 *   A_offset   —— 所有波节声压的平均值
 *   A_amplitude —— 所有波腹声压与 A_offset 之差的平均值
 *   phi        —— 根据第一个波腹位置 x_peak 和 k 推算
 *                 |sin(k*x + phi)| = 1 在波腹处 => k*x + phi = π/2 + n*π
 *                 取 n = 0，phi = π/2 - k*x_first_peak，再模 π 归一化到 [0, π)
 *
 * @param {Object} extrema - {peaks: [{x, amp}], nodes: [{x, amp}]}
 * @param {number} freq - 频率(Hz)
 * @param {number} soundSpeed - 声速(mm/s)
 * @returns {Object|null} {A_offset, A_amplitude, phi, k, wavelength}
 */
function fitBiasSineModel(extrema, freq, soundSpeed) {
  if (!extrema) return null;

  const nodes = extrema.nodes || [];
  const peaks = extrema.peaks || [];

  if (nodes.length === 0 && peaks.length === 0) return null;

  // 1. A_offset：所有波节声压的平均值
  let A_offset = 0;
  if (nodes.length > 0) {
    const sum = nodes.reduce(function(s, n) { return s + n.amp; }, 0);
    A_offset = sum / nodes.length;
  } else {
    // 没有波节时，用波腹幅值的最小值作为 A_offset 的近似
    let minPeak = Infinity;
    for (let i = 0; i < peaks.length; i++) {
      if (peaks[i].amp < minPeak) minPeak = peaks[i].amp;
    }
    A_offset = (minPeak !== Infinity) ? minPeak : 0;
  }

  // 2. A_amplitude：所有波腹声压与 A_offset 之差的平均值
  let A_amplitude = 0;
  if (peaks.length > 0) {
    const sum = peaks.reduce(function(s, p) { return s + (p.amp - A_offset); }, 0);
    A_amplitude = sum / peaks.length;
    if (A_amplitude < 0) A_amplitude = 0; // 防御性
  }

  // 3. k = 2π/λ，λ = soundSpeed / freq
  const wavelength = (soundSpeed > 0 && freq > 0) ? soundSpeed / freq : 0;
  const k = wavelength > 0 ? (2 * Math.PI / wavelength) : 0;

  // 4. phi：根据第一个波腹位置推算
  let phi = 0;
  if (peaks.length > 0 && k > 0) {
    const x_first_peak = peaks[0].x;
    // |sin(k*x + phi)| = 1 => k*x + phi = π/2 + n*π
    // 取 n = 0：phi = π/2 - k*x_first_peak
    // 模 π 归一化到 [0, π)
    phi = Math.PI / 2 - k * x_first_peak;
    phi = ((phi % Math.PI) + Math.PI) % Math.PI;
  }

  return {
    A_offset: A_offset,
    A_amplitude: A_amplitude,
    phi: phi,
    k: k,
    wavelength: wavelength
  };
}

// 导出模块
module.exports = {
  normalizeData: normalizeData,
  convertToDb: convertToDb,
  findExtrema: findExtrema,
  parabolicInterpolation: parabolicInterpolation,
  findPreciseExtrema: findPreciseExtrema,
  calculateWavelength: calculateWavelength,
  calculateSoundSpeed: calculateSoundSpeed,
  analyzeStandingWave: analyzeStandingWave,
  fitBiasSineModel: fitBiasSineModel,
  getRecommendedParams: getRecommendedParams,
  validateFrequency: validateFrequency
};
