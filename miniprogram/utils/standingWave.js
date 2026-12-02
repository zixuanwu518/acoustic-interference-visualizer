/**
 * 驻波计算核心模块
 * 提供驻波模拟所需的数学计算函数
 * 
 * @module standingWave
 * @version 1.0.0
 */

/**
 * 计算某时刻驻波波形
 * @param {number} n - 谐波阶数
 * @param {number} L - 弦长
 * @param {number} f - 驱动频率
 * @param {number} A - 振幅
 * @param {number} time - 当前时间
 * @param {number} numPoints - 计算点数
 * @returns {Array} 波形点数组 [{x, y}]
 */
function calculateWave(n, L, f, A, time, numPoints) {
  if (!numPoints || numPoints <= 0) numPoints = 200;
  
  const points = [];
  const omega = 2 * Math.PI * f;
  
  for (let i = 0; i <= numPoints; i++) {
    const x = (i / numPoints) * L;
    // y(x,t) = 2A * sin(nπx/L) * cos(ωt)
    const spatial = Math.sin(n * Math.PI * x / L);
    const temporal = Math.cos(omega * time);
    const y = 2 * A * spatial * temporal;
    points.push({ x: x, y: y });
  }
  
  return points;
}

/**
 * 计算行波分解（入射波+反射波）
 * @param {number} n - 谐波阶数
 * @param {number} L - 弦长
 * @param {number} f - 驱动频率
 * @param {number} A - 振幅
 * @param {number} time - 当前时间
 * @param {number} numPoints - 计算点数
 * @returns {Object} {incident: [{x,y}], reflected: [{x,y}], standing: [{x,y}]}
 */
function calculateTravelingWaves(n, L, f, A, time, numPoints) {
  if (!numPoints || numPoints <= 0) numPoints = 200;
  
  const incident = [];
  const reflected = [];
  const standing = [];
  
  const omega = 2 * Math.PI * f;
  const k = n * Math.PI / L;
  
  for (let i = 0; i <= numPoints; i++) {
    const x = (i / numPoints) * L;
    
    // 入射波：向右传播 y1 = A*sin(kx - ωt)
    const y1 = A * Math.sin(k * x - omega * time);
    
    // 反射波：向左传播 y2 = A*sin(kx + ωt)
    const y2 = A * Math.sin(k * x + omega * time);
    
    // 合成驻波
    const y = y1 + y2;
    
    incident.push({ x: x, y: y1 });
    reflected.push({ x: x, y: y2 });
    standing.push({ x: x, y: y });
  }
  
  return { incident, reflected, standing };
}

/**
 * 分析某位置是节点、腹点还是普通点
 * @param {number} x - 位置
 * @param {number} n - 谐波阶数
 * @param {number} L - 弦长
 * @returns {Object} {type, reason}
 */
function analyzePoint(x, n, L) {
  const sinVal = Math.sin(n * Math.PI * x / L);
  const absSin = Math.abs(sinVal);
  
  // 判断容差
  if (absSin < 0.1) {
    // 节点
    const m = Math.round(x * n / L);
    return {
      type: 'node',
      name: '节点',
      reason: '该点位移始终为 0，因为 sin(nπx/L)=0 → x = ' + m + '·L/' + n
    };
  } else if (absSin > 0.9) {
    // 腹点
    const m = Math.round(x * n / L - 0.5);
    return {
      type: 'antinode',
      name: '腹点',
      reason: '该点振幅最大，因为 |sin(nπx/L)|=1 → x = (' + m + '+1/2)·L/' + n
    };
  } else {
    // 普通点
    return {
      type: 'normal',
      name: '普通位置',
      reason: '该点振幅 = 2A·|sin(nπx/L)| = ' + absSin.toFixed(3)
    };
  }
}

/**
 * 获取所有节点位置
 * @param {number} n - 谐波阶数
 * @param {number} L - 弦长
 * @returns {Array} 节点位置数组
 */
function getNodes(n, L) {
  const nodes = [];
  for (let m = 0; m <= n; m++) {
    nodes.push(m * L / n);
  }
  return nodes;
}

/**
 * 获取所有腹点位置
 * @param {number} n - 谐波阶数
 * @param {number} L - 弦长
 * @returns {Array} 腹点位置数组
 */
function getAntinodes(n, L) {
  const antinodes = [];
  for (let m = 0; m < n; m++) {
    antinodes.push((m + 0.5) * L / n);
  }
  return antinodes;
}

/**
 * 判断是否满足驻波条件（共振）
 * @param {number} n - 谐波阶数
 * @param {number} L - 弦长
 * @param {number} v - 波速
 * @param {number} f - 驱动频率
 * @returns {Object} {isResonant, theoryFreq, detune}
 */
function isResonant(n, L, v, f) {
  const theoryFreq = n * v / (2 * L);
  const detune = Math.abs(f - theoryFreq) / theoryFreq;
  
  return {
    isResonant: detune < 0.05,  // 5%容差
    theoryFreq: theoryFreq,
    detune: detune,
    detunePercent: (detune * 100).toFixed(1)
  };
}

/**
 * 计算理论谐频
 * @param {number} n - 谐波阶数
 * @param {number} L - 弦长
 * @param {number} v - 波速
 * @returns {number} 理论频率
 */
function getTheoryFreq(n, L, v) {
  return n * v / (2 * L);
}

/**
 * 计算某位置的瞬时位移
 * @param {number} x - 位置
 * @param {number} n - 谐波阶数
 * @param {number} L - 弦长
 * @param {number} f - 频率
 * @param {number} A - 振幅
 * @param {number} time - 时间
 * @returns {number} 位移值
 */
function getDisplacement(x, n, L, f, A, time) {
  const omega = 2 * Math.PI * f;
  const spatial = Math.sin(n * Math.PI * x / L);
  const temporal = Math.cos(omega * time);
  return 2 * A * spatial * temporal;
}

// 导出模块
module.exports = {
  calculateWave: calculateWave,
  calculateTravelingWaves: calculateTravelingWaves,
  analyzePoint: analyzePoint,
  getNodes: getNodes,
  getAntinodes: getAntinodes,
  isResonant: isResonant,
  getTheoryFreq: getTheoryFreq,
  getDisplacement: getDisplacement
};
