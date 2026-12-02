/**
 * 图表绘制模块
 * 封装 Canvas 2D 绘图操作
 * 
 * @module chart
 * @version 1.0.0
 */

// 颜色调色板 - 每组测试分配一个颜色
const COLOR_PALETTE = [
  { main: '#FF6B6B', light: '#FFB4B4', alpha: 'rgba(255,107,107,0.3)' },
  { main: '#4ECDC4', light: '#A8E6E1', alpha: 'rgba(78,205,196,0.3)' },
  { main: '#45B7D1', light: '#A2DDF0', alpha: 'rgba(69,183,209,0.3)' },
  { main: '#FFA07A', light: '#FFD4C4', alpha: 'rgba(255,160,122,0.3)' },
  { main: '#98D8C8', light: '#CCECE3', alpha: 'rgba(152,216,200,0.3)' },
  { main: '#F7DC6F', light: '#FBEFB9', alpha: 'rgba(247,220,111,0.3)' },
  { main: '#BB8FCE', light: '#E0C3F0', alpha: 'rgba(187,143,206,0.3)' },
  { main: '#85C1E2', light: '#C5E0F5', alpha: 'rgba(133,193,226,0.3)' }
];

// 理想曲线颜色
const IDEAL_CURVE_COLOR = { main: '#2C3E50', light: '#95A5A6', alpha: 'rgba(44,62,80,0.2)' };

// 默认画布配置
const DEFAULT_CONFIG = {
  padding: { top: 40, right: 20, bottom: 50, left: 50 },
  gridColor: '#E5E5EA',
  axisColor: '#1C1C1E',
  textColor: '#3A3A3C',
  labelColor: '#8E8E93',
  backgroundColor: '#FAFAFA'
};

/**
 * 初始化 Canvas
 * @param {string} canvasId - Canvas ID
 * @param {Object} page - 页面实例（this）
 * @returns {Promise<Object>} Canvas 上下文和尺寸信息
 */
function initCanvas(canvasId, page) {
  return new Promise(function(resolve, reject) {
    if (!canvasId || !page) {
      reject(new Error('canvasId 和 page 参数必填'));
      return;
    }
    
    const query = wx.createSelectorQuery().in(page);
    query.select('#' + canvasId)
      .fields({ node: true, size: true })
      .exec(function(res) {
        if (!res || !res[0] || !res[0].node) {
          reject(new Error('Canvas 元素未找到: ' + canvasId));
          return;
        }
        
        const canvas = res[0].node;
        const ctx = canvas.getContext('2d');
        const dpr = wx.getWindowInfo().pixelRatio || 1;
        
        // 设置画布尺寸（考虑设备像素比）
        canvas.width = res[0].width * dpr;
        canvas.height = res[0].height * dpr;
        ctx.scale(dpr, dpr);
        
        resolve({
          canvas: canvas,
          ctx: ctx,
          width: res[0].width,
          height: res[0].height,
          dpr: dpr
        });
      });
  });
}

/**
 * 计算理想驻波曲线数据
 * @param {number} maxX - 最大X值（扫描范围）
 * @param {number} numPoints - 计算点数
 * @param {number} freq - 频率(Hz)
 * @param {number} soundSpeed - 声速(mm/s)
 * @returns {Object} 曲线数据 {points, wavelength}
 */
function calculateIdealCurve(maxX, numPoints, freq, soundSpeed, fittedBiasModel) {
  if (!maxX || maxX <= 0) maxX = 100;
  if (!numPoints || numPoints <= 0) numPoints = 100;
  if (!freq || freq <= 0) freq = 2000;
  if (!soundSpeed || soundSpeed <= 0) soundSpeed = 340000;
  
  const wavelength = soundSpeed / freq; // mm
  const points = [];
  
  // 使用带偏置的修正正弦模型（如果提供了拟合参数）
  if (fittedBiasModel && fittedBiasModel.k > 0 && fittedBiasModel.A_amplitude > 0) {
    const { A_offset, A_amplitude, k, phi } = fittedBiasModel;
    for (let i = 0; i <= numPoints; i++) {
      const x = (i / numPoints) * maxX;
      // p(x) = A_offset + A_amplitude * |sin(k*x + phi)|
      const rawAmp = A_offset + A_amplitude * Math.abs(Math.sin(k * x + phi));
      // 归一化到 0-1，与简单模型输出范围一致
      const amp = (rawAmp - A_offset) / A_amplitude;
      points.push({ x: x, amp: amp });
    }
  } else {
    // 回退到简单模型
    for (let i = 0; i <= numPoints; i++) {
      const x = (i / numPoints) * maxX;
      const amp = Math.abs(Math.sin(2 * Math.PI * x / wavelength));
      points.push({ x: x, amp: amp });
    }
  }
  
  return { points: points, wavelength: wavelength };
}

/**
 * 计算坐标范围
 * @param {Array} groups - 测试组数组
 * @param {number} scanRange - 扫描范围
 * @param {boolean} showIdeal - 是否显示理想曲线
 * @param {string} displayMode - 显示模式: 'raw' | 'percent' | 'db'
 * @returns {Object} 坐标范围 {maxX, minAmp, maxAmp}
 */
function calculateRange(groups, scanRange, showIdeal, displayMode) {
  let maxX = 0;
  let minAmp = Infinity;
  let maxAmp = 0;
  
  // 根据显示模式设置默认范围
  if (displayMode === 'percent') {
    minAmp = 0;
    maxAmp = 100;
  } else if (displayMode === 'db') {
    minAmp = -60;
    maxAmp = 0;
  }
  
  // 收集所有可见数据
  if (groups && groups.length > 0) {
    for (let i = 0; i < groups.length; i++) {
      const group = groups[i];
      if (!group.visible || !group.dataPoints) continue;
      
      // 计算该组最大幅值
      let groupMaxAmp = 0;
      for (let j = 0; j < group.dataPoints.length; j++) {
        if (group.dataPoints[j].amp > groupMaxAmp) groupMaxAmp = group.dataPoints[j].amp;
      }
      
      for (let j = 0; j < group.dataPoints.length; j++) {
        const p = group.dataPoints[j];
        if (p.x > maxX) maxX = p.x;
        
        // 根据显示模式转换幅值
        const displayAmp = convertAmpByDisplayMode(p.amp, groupMaxAmp, displayMode);
        if (displayAmp > maxAmp) maxAmp = displayAmp;
        if (displayAmp < minAmp) minAmp = displayAmp;
      }
    }
  }
  
  // 考虑理想曲线
  if (showIdeal && scanRange) {
    if (scanRange > maxX) maxX = scanRange;
    // 理想曲线在 percent 模式下最大为 100，db 模式下为 0
    if (displayMode !== 'percent' && displayMode !== 'db') {
      if (maxAmp < 1) maxAmp = 1;
    }
  }
  
  // 默认值
  if (maxX <= 0) maxX = 100;
  if (maxAmp <= 0) maxAmp = 1;
  if (minAmp === Infinity) minAmp = 0;
  
  // 添加边距
  maxX = maxX * 1.05;
  
  return { maxX: maxX, minAmp: minAmp, maxAmp: maxAmp };
}

/**
 * 绘制网格
 * @param {Object} ctx - Canvas 上下文
 * @param {Object} options - 绘图选项
 */
function drawGrid(ctx, options) {
  const config = DEFAULT_CONFIG;
  const width = options.width;
  const height = options.height;
  const padding = options.padding || config.padding;
  const drawWidth = width - padding.left - padding.right;
  const drawHeight = height - padding.top - padding.bottom;
  
  ctx.strokeStyle = config.gridColor;
  ctx.lineWidth = 0.5;
  ctx.beginPath();
  
  // 垂直网格线（5等分）
  for (let i = 0; i <= 5; i++) {
    const x = padding.left + (i / 5) * drawWidth;
    ctx.moveTo(x, padding.top);
    ctx.lineTo(x, padding.top + drawHeight);
  }
  
  // 水平网格线（4等分）
  for (let j = 0; j <= 4; j++) {
    const y = padding.top + (j / 4) * drawHeight;
    ctx.moveTo(padding.left, y);
    ctx.lineTo(padding.left + drawWidth, y);
  }
  
  ctx.stroke();
}

/**
 * 绘制坐标轴
 * @param {Object} ctx - Canvas 上下文
 * @param {Object} options - 绘图选项
 */
function drawAxes(ctx, options) {
  const config = DEFAULT_CONFIG;
  const width = options.width;
  const height = options.height;
  const padding = options.padding || config.padding;
  const drawWidth = width - padding.left - padding.right;
  const drawHeight = height - padding.top - padding.bottom;
  
  ctx.strokeStyle = config.axisColor;
  ctx.lineWidth = 2;
  ctx.beginPath();
  
  // X轴
  ctx.moveTo(padding.left, padding.top + drawHeight);
  ctx.lineTo(padding.left + drawWidth, padding.top + drawHeight);
  
  // Y轴
  ctx.moveTo(padding.left, padding.top);
  ctx.lineTo(padding.left, padding.top + drawHeight);
  
  ctx.stroke();
  
  // 坐标轴标签
  ctx.fillStyle = config.textColor;
  ctx.font = '12px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('X (mm)', width / 2, height - 10);
  
  // Y轴标签（旋转）
  ctx.save();
  ctx.translate(15, height / 2);
  ctx.rotate(-Math.PI / 2);
  ctx.fillText('振幅 (RMS)', 0, 0);
  ctx.restore();
}

/**
 * 绘制刻度
 * @param {Object} ctx - Canvas 上下文
 * @param {Object} options - 绘图选项
 */
function drawTicks(ctx, options) {
  const config = DEFAULT_CONFIG;
  const width = options.width;
  const height = options.height;
  const padding = options.padding || config.padding;
  const drawWidth = width - padding.left - padding.right;
  const drawHeight = height - padding.top - padding.bottom;
  const maxX = options.maxX;
  const minAmp = options.minAmp;
  const maxAmp = options.maxAmp;
  const ampRange = maxAmp - minAmp;
  
  ctx.fillStyle = config.labelColor;
  ctx.font = '12px sans-serif';
  
  // X轴刻度
  ctx.textAlign = 'center';
  for (let i = 0; i <= 5; i++) {
    const x = padding.left + (i / 5) * drawWidth;
    const val = (i / 5) * maxX;
    ctx.fillText(val.toFixed(0), x, padding.top + drawHeight + 18);
  }
  
  // Y轴刻度
  ctx.textAlign = 'right';
  for (let j = 0; j <= 4; j++) {
    const y = padding.top + drawHeight - (j / 4) * drawHeight;
    const val = minAmp + (j / 4) * ampRange;
    ctx.fillText(val.toFixed(0), padding.left - 8, y + 4);
  }
}

/**
 * 绘制理想曲线
 * @param {Object} ctx - Canvas 上下文
 * @param {Object} options - 绘图选项
 */
function drawIdealCurve(ctx, options) {
  const padding = options.padding || DEFAULT_CONFIG.padding;
  const drawWidth = options.width - padding.left - padding.right;
  const drawHeight = options.height - padding.top - padding.bottom;
  const maxX = options.maxX;
  const minAmp = options.minAmp;
  const maxAmp = options.maxAmp;
  const ampRange = maxAmp - minAmp;
  
  // 计算理想曲线（传入拟合参数以使用修正模型）
  const idealData = calculateIdealCurve(maxX, 200, options.freq, options.soundSpeed, options.fittedBiasModel);
  const idealPoints = idealData.points;
  
  // 坐标转换函数
  function toCanvasX(x) {
    return padding.left + (x / maxX) * drawWidth;
  }
  function toCanvasY(amp) {
    return padding.top + drawHeight - ((amp - minAmp) / ampRange) * drawHeight;
  }
  
  // 归一化理想曲线
  ctx.strokeStyle = IDEAL_CURVE_COLOR.main;
  ctx.lineWidth = 2;
  ctx.setLineDash([5, 5]);
  ctx.beginPath();
  
  for (let i = 0; i < idealPoints.length; i++) {
    const normalizedAmp = minAmp + idealPoints[i].amp * ampRange;
    const cx = toCanvasX(idealPoints[i].x);
    const cy = toCanvasY(normalizedAmp);
    
    if (i === 0) {
      ctx.moveTo(cx, cy);
    } else {
      ctx.lineTo(cx, cy);
    }
  }
  
  ctx.stroke();
  ctx.setLineDash([]);
  
  // 标注波长
  ctx.fillStyle = IDEAL_CURVE_COLOR.main;
  ctx.font = '11px sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('λ=' + idealData.wavelength.toFixed(1) + 'mm', padding.left + 5, padding.top + 15);
}

/**
 * 计算实测数据对应的理想驻波振幅（用于拟合曲线）
 * @param {number} x - 位置(mm)
 * @param {number} freq - 频率(Hz)
 * @param {number} soundSpeed - 声速(mm/s)
 * @returns {number} 理想振幅(0-1归一化)
 */
function calculateIdealAmpAtX(x, freq, soundSpeed) {
  if (!freq || freq <= 0 || !soundSpeed || soundSpeed <= 0) return 0;
  const wavelength = soundSpeed / freq; // mm
  // 驻波振幅分布: A(x) = |sin(2πx/λ)|
  return Math.abs(Math.sin(2 * Math.PI * x / wavelength));
}

/**
 * 绘制实测数据对应的理想拟合曲线（细线）
 * @param {Object} ctx - Canvas 上下文
 * @param {Object} options - 绘图选项
 */
function drawFittedCurve(ctx, options) {
  const padding = options.padding || DEFAULT_CONFIG.padding;
  const drawWidth = options.width - padding.left - padding.right;
  const drawHeight = options.height - padding.top - padding.bottom;
  const maxX = options.maxX;
  const minAmp = options.minAmp;
  const maxAmp = options.maxAmp;
  const ampRange = maxAmp - minAmp;
  const soundSpeed = options.soundSpeed || 340000;
  
  // 坐标转换函数
  function toCanvasX(x) {
    return padding.left + (x / maxX) * drawWidth;
  }
  function toCanvasY(amp) {
    return padding.top + drawHeight - ((amp - minAmp) / ampRange) * drawHeight;
  }
  
  const groups = options.groups || [];
  
  for (let g = 0; g < groups.length; g++) {
    const group = groups[g];
    if (!group.visible || !group.dataPoints || group.dataPoints.length < 2) {
      continue;
    }
    
    const color = COLOR_PALETTE[group.colorIndex % COLOR_PALETTE.length];
    const pts = group.dataPoints;
    const freq = group.params ? group.params.freq : 2000;
    
    // 绘制理想拟合曲线（细线）
    ctx.strokeStyle = color.main;
    ctx.lineWidth = 1; // 细线
    ctx.globalAlpha = 0.6; // 稍微透明
    ctx.beginPath();
    
    for (let i = 0; i < pts.length; i++) {
      const x = pts[i].x;
      const idealAmp = calculateIdealAmpAtX(x, freq, soundSpeed);
      // 将归一化的理想振幅映射到实际振幅范围
      const normalizedAmp = minAmp + idealAmp * ampRange;
      const cx = toCanvasX(x);
      const cy = toCanvasY(normalizedAmp);
      
      if (i === 0) {
        ctx.moveTo(cx, cy);
      } else {
        ctx.lineTo(cx, cy);
      }
    }
    
    ctx.stroke();
    ctx.globalAlpha = 1.0; // 恢复不透明度
  }
}

/**
 * 根据显示模式转换幅值
 * @param {number} amp - 原始幅值
 * @param {number} maxAmp - 最大幅值（用于百分比和dB计算）
 * @param {string} displayMode - 显示模式: 'raw' | 'percent' | 'db'
 * @returns {number} 转换后的幅值
 */
function convertAmpByDisplayMode(amp, maxAmp, displayMode) {
  if (displayMode === 'percent') {
    return maxAmp > 0 ? (amp / maxAmp) * 100 : 0;
  } else if (displayMode === 'db') {
    // dB = 20 * log10(amp / maxAmp)
    if (maxAmp <= 0 || amp <= 0) return -60;
    const db = 20 * Math.log10(amp / maxAmp);
    return Math.max(-60, db); // 限制最小-60dB
  }
  return amp; // raw 模式直接返回原始值
}

/**
 * 绘制测试组数据（只绘制数据点，不连线）
 * @param {Object} ctx - Canvas 上下文
 * @param {Object} options - 绘图选项
 */
function drawGroups(ctx, options) {
  const padding = options.padding || DEFAULT_CONFIG.padding;
  const drawWidth = options.width - padding.left - padding.right;
  const drawHeight = options.height - padding.top - padding.bottom;
  const maxX = options.maxX;
  const minAmp = options.minAmp;
  const maxAmp = options.maxAmp;
  const ampRange = maxAmp - minAmp;
  const displayMode = options.displayMode || 'raw';
  
  // 坐标转换函数
  function toCanvasX(x) {
    return padding.left + (x / maxX) * drawWidth;
  }
  function toCanvasY(amp) {
    return padding.top + drawHeight - ((amp - minAmp) / ampRange) * drawHeight;
  }
  
  const groups = options.groups || [];
  const showDataPoints = options.showDataPoints !== false;
  
  for (let g = 0; g < groups.length; g++) {
    const group = groups[g];
    if (!group.visible || !group.dataPoints || group.dataPoints.length < 1) {
      continue;
    }
    
    const color = COLOR_PALETTE[group.colorIndex % COLOR_PALETTE.length];
    const pts = group.dataPoints;
    
    // 计算该组的最大幅值（用于百分比/dB转换）
    let groupMaxAmp = 0;
    for (let i = 0; i < pts.length; i++) {
      if (pts[i].amp > groupMaxAmp) groupMaxAmp = pts[i].amp;
    }
    
    // 不绘制实测数据的连线，只绘制数据点
    // 移除原来的连线代码
    
    // 绘制数据点
    if (showDataPoints) {
      ctx.fillStyle = color.main;
      for (let i = 0; i < pts.length; i++) {
        const displayAmp = convertAmpByDisplayMode(pts[i].amp, groupMaxAmp, displayMode);
        const cx = toCanvasX(pts[i].x);
        const cy = toCanvasY(displayAmp);
        ctx.beginPath();
        ctx.arc(cx, cy, 3, 0, 2 * Math.PI);
        ctx.fill();
      }
    }
  }
  
  // 绘制理想拟合曲线（细线）
  drawFittedCurve(ctx, options);
}

/**
 * 绘制图例
 * @param {Object} ctx - Canvas 上下文
 * @param {Object} options - 绘图选项
 */
function drawLegend(ctx, options) {
  const padding = options.padding || DEFAULT_CONFIG.padding;
  const width = options.width;
  const legendY = padding.top - 25;
  const itemWidth = 90;

  let startX = padding.left;
  const groups = options.groups || [];
  const visibleGroups = [];
  for (let i = 0; i < groups.length; i++) {
    if (groups[i].visible) visibleGroups.push(groups[i]);
  }

  // 单组模式：显示理想曲线图例 + 组名
  if (options.showIdeal && visibleGroups.length === 1) {
    ctx.strokeStyle = IDEAL_CURVE_COLOR.main;
    ctx.lineWidth = 2;
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.moveTo(startX, legendY);
    ctx.lineTo(startX + 20, legendY);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = '#3A3A3C';
    ctx.font = '11px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('理想曲线', startX + 25, legendY + 4);

    startX += 80;

    // 组名
    const group = visibleGroups[0];
    const color = COLOR_PALETTE[group.colorIndex % COLOR_PALETTE.length];
    ctx.fillStyle = color.main;
    ctx.fillRect(startX, legendY - 5, 12, 10);
    ctx.fillStyle = '#3A3A3C';
    ctx.font = '10px sans-serif';
    ctx.fillText(group.name + ' 实测', startX + 16, legendY + 3);
  } else {
    // 总览模式：只显示各组名称+频率
    for (let i = 0; i < visibleGroups.length; i++) {
      const group = visibleGroups[i];
      const color = COLOR_PALETTE[group.colorIndex % COLOR_PALETTE.length];
      const x = startX + i * itemWidth;

      ctx.fillStyle = color.main;
      ctx.fillRect(x, legendY - 5, 12, 10);

      ctx.fillStyle = '#3A3A3C';
      ctx.font = '10px sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(group.name, x + 16, legendY + 3);
    }
  }
}

/**
 * 绘制完整波形图
 * @param {Object} ctx - Canvas 上下文
 * @param {Object} options - 绘图选项
 * @param {number} options.width - 画布宽度
 * @param {number} options.height - 画布高度
 * @param {Array} options.groups - 测试组数组
 * @param {number} options.freq - 频率
 * @param {number} options.soundSpeed - 声速
 * @param {number} options.scanRange - 扫描范围
 * @param {boolean} options.showIdeal - 显示理想曲线
 * @param {boolean} options.showDataPoints - 显示数据点
 * @param {boolean} options.showGrid - 显示网格
 */
function drawWaveChart(ctx, options) {
  if (!ctx || !options) {
    console.error('drawWaveChart: ctx 和 options 必填');
    return;
  }
  
  const width = options.width;
  const height = options.height;
  
  if (!width || !height) {
    console.error('drawWaveChart: width 和 height 必填');
    return;
  }
  
  const padding = options.padding || DEFAULT_CONFIG.padding;
  const groups = options.groups || [];
  
  // 检查是否有数据
  let hasData = false;
  for (let i = 0; i < groups.length; i++) {
    if (groups[i].visible && groups[i].dataPoints && groups[i].dataPoints.length > 0) {
      hasData = true;
      break;
    }
  }
  
  if (!hasData && !options.showIdeal) {
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = '#8E8E93';
    ctx.font = '14px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('暂无数据', width / 2, height / 2);
    return;
  }
  
  // 获取显示模式
  const displayMode = options.displayMode || 'raw';
  
  // 计算坐标范围（考虑显示模式）
  const range = calculateRange(groups, options.scanRange, options.showIdeal, displayMode);
  
  // 清空画布
  ctx.clearRect(0, 0, width, height);
  
  // 绘制背景
  ctx.fillStyle = DEFAULT_CONFIG.backgroundColor;
  ctx.fillRect(padding.left, padding.top, width - padding.left - padding.right, height - padding.top - padding.bottom);
  
  // 绘制网格
  if (options.showGrid !== false) {
    drawGrid(ctx, { width: width, height: height, padding: padding });
  }
  
  // 绘制坐标轴
  drawAxes(ctx, { width: width, height: height, padding: padding });
  
  // 绘制刻度
  drawTicks(ctx, {
    width: width,
    height: height,
    padding: padding,
    maxX: range.maxX,
    minAmp: range.minAmp,
    maxAmp: range.maxAmp
  });
  
  // 绘制理想曲线（仅在单组模式下且非dB模式，因为理想曲线是归一化的）
  if (options.showIdeal && groups.length === 1 && displayMode !== 'db') {
    drawIdealCurve(ctx, {
      width: width,
      height: height,
      padding: padding,
      maxX: range.maxX,
      minAmp: range.minAmp,
      maxAmp: range.maxAmp,
      freq: groups[0].params ? groups[0].params.freq : (options.freq || 2000),
      soundSpeed: options.soundSpeed || 340000
    });
  }
  
  // 绘制测试组数据
  drawGroups(ctx, {
    width: width,
    height: height,
    padding: padding,
    maxX: range.maxX,
    minAmp: range.minAmp,
    maxAmp: range.maxAmp,
    groups: groups,
    showDataPoints: options.showDataPoints,
    displayMode: displayMode
  });
  
  // 绘制图例
  drawLegend(ctx, {
    width: width,
    padding: padding,
    showIdeal: options.showIdeal,
    groups: groups
  });
}

/**
 * 保存图表为图片
 * @param {Object} canvas - Canvas 节点
 * @returns {Promise<string>} 临时文件路径
 */
function saveChartImage(canvas) {
  return new Promise(function(resolve, reject) {
    if (!canvas) {
      reject(new Error('Canvas 不能为空'));
      return;
    }
    
    wx.canvasToTempFilePath({
      canvas: canvas,
      success: function(res) {
        resolve(res.tempFilePath);
      },
      fail: function(err) {
        reject(err);
      }
    });
  });
}

/**
 * 获取颜色
 * @param {number} index - 颜色索引
 * @returns {Object} 颜色对象
 */
function getColor(index) {
  return COLOR_PALETTE[index % COLOR_PALETTE.length];
}

// 导出模块
module.exports = {
  initCanvas: initCanvas,
  drawWaveChart: drawWaveChart,
  calculateIdealCurve: calculateIdealCurve,
  saveChartImage: saveChartImage,
  getColor: getColor,
  COLOR_PALETTE: COLOR_PALETTE,
  IDEAL_CURVE_COLOR: IDEAL_CURVE_COLOR,
  // 内部方法导出（用于测试）
  _calculateRange: calculateRange,
  _parseDataLine: function() { return null; }
};
