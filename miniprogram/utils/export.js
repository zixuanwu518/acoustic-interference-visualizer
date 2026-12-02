/**
 * 数据导出模块
 * 支持 CSV 格式本地导出，Excel 格式通过云函数生成
 * 
 * @module export
 * @version 1.0.0
 */

/**
 * 格式化日期时间
 * @param {Date} date - 日期对象
 * @returns {string} 格式化字符串 YYYY-MM-DD
 */
function formatDate(date) {
  if (!date || !(date instanceof Date)) {
    date = new Date();
  }
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return year + '-' + month + '-' + day;
}

/**
 * 格式化时间
 * @param {Date} date - 日期对象
 * @returns {string} 格式化字符串 HH:MM
 */
function formatTime(date) {
  if (!date || !(date instanceof Date)) {
    date = new Date();
  }
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  return hours + ':' + minutes;
}

/**
 * 根据实测数据计算声速
 * @param {Array} dataPoints - 数据点数组 [{x, amp}]
 * @param {number} freq - 频率(Hz)
 * @returns {Object} {speed: 声速(m/s), wavelength: 波长(mm), peakCount: 峰值数量, error: 错误信息}
 */
function calculateSpeedFromData(dataPoints, freq) {
  if (!dataPoints || dataPoints.length < 3 || !freq || freq <= 0) {
    return { speed: null, wavelength: null, peakCount: 0, error: '数据不足' };
  }
  
  // 找出所有峰值点
  const peaksX = [];
  for (let i = 1; i < dataPoints.length - 1; i++) {
    if (dataPoints[i].amp > dataPoints[i - 1].amp && dataPoints[i].amp > dataPoints[i + 1].amp) {
      peaksX.push(dataPoints[i].x);
    }
  }
  
  if (peaksX.length < 2) {
    return { speed: null, wavelength: null, peakCount: peaksX.length, error: '峰值点不足(需至少2个)' };
  }
  
  // 计算相邻峰值的平均距离（半波长）
  let totalDist = 0;
  for (let j = 1; j < peaksX.length; j++) {
    totalDist += Math.abs(peaksX[j] - peaksX[j - 1]);
  }
  const avgHalfWavelength = totalDist / (peaksX.length - 1);
  const wavelength_mm = 2 * avgHalfWavelength; // 全波长 = 2 * 半波长
  
  // 计算声速 v = f * λ
  const speed_m_s = freq * (wavelength_mm / 1000.0);
  
  return {
    speed: speed_m_s,
    wavelength: wavelength_mm,
    peakCount: peaksX.length,
    error: null
  };
}

/**
 * 转义 CSV 字段
 * @param {string} field - 字段值
 * @returns {string} 转义后的字段
 */
function escapeCSV(field) {
  if (field === null || field === undefined) {
    return '';
  }
  const str = String(field);
  // 如果包含逗号、换行或引号，需要转义
  if (str.indexOf(',') >= 0 || str.indexOf('\n') >= 0 || str.indexOf('"') >= 0) {
    return '"' + str.replace(/"/g, '""') + '"';
  }
  return str;
}

/**
 * 生成 CSV 内容
 * 注意：CSV格式不支持嵌入图片，如需图表请单独导出图片
 * @param {Object} options - 导出选项
 * @param {Object} options.userInfo - 用户信息 {userName, studentId}
 * @param {Array} options.testGroups - 测试组数组
 * @param {number} options.soundSpeed - 声速
 * @returns {string} CSV 内容
 */
function generateCSVContent(options) {
  if (!options || !options.testGroups || options.testGroups.length === 0) {
    return '';
  }

  const userInfo = options.userInfo || { userName: '未知', studentId: '未知' };
  const testGroups = options.testGroups;
  const soundSpeed = options.soundSpeed || 340000;
  const now = new Date();

  let csv = '';

  // 报告头
  csv += '声场干涉测量实验报告（多组对比）\n';
  csv += '姓名,' + escapeCSV(userInfo.userName) + '\n';
  csv += '学号,' + escapeCSV(userInfo.studentId) + '\n';
  csv += '实验日期,' + formatDate(now) + ' ' + formatTime(now) + '\n';
  csv += '声速(mm/s),' + soundSpeed + '\n';
  csv += '\n';

  // 各组参数对比表
  csv += '各组实验参数对比\n';
  csv += '组别,频率(Hz),采样时间(ms),步进距离(mm),测试点数,扫描范围(mm),理论波长(mm),状态,实测声速(m/s),计算说明\n';

  for (let i = 0; i < testGroups.length; i++) {
    const g = testGroups[i];
    const lambda = soundSpeed / (g.params.freq || 1);
    // 计算实测声速
    const calcResult = calculateSpeedFromData(g.dataPoints, g.params.freq);
    const speedStr = calcResult.speed !== null ? calcResult.speed.toFixed(2) : 'N/A';
    const calcNote = calcResult.error ? calcResult.error : ('基于' + calcResult.peakCount + '个峰值');
    
    csv += escapeCSV(g.name) + ',';
    csv += (g.params.freq || 0) + ',';
    csv += (g.params.samplingTime || 0) + ',';
    csv += (g.params.stepDistance || 0) + ',';
    csv += (g.dataPoints ? g.dataPoints.length : 0) + ',';
    csv += (g.params.scanRange || 0) + ',';
    csv += lambda.toFixed(2) + ',';
    csv += (g.completed ? '完成' : '中断') + ',';
    csv += speedStr + ',';
    csv += escapeCSV(calcNote) + '\n';
  }
  csv += '\n';

  // 各组详细数据
  for (let gi = 0; gi < testGroups.length; gi++) {
    const g = testGroups[gi];
    const lambda = soundSpeed / (g.params.freq || 1);
    // 计算该组的实测声速
    const calcResult = calculateSpeedFromData(g.dataPoints, g.params.freq);
    
    csv += '--- ' + escapeCSV(g.name) + ' (f=' + (g.params.freq || 0) + 'Hz, λ=' + lambda.toFixed(2) + 'mm) ---\n';
    csv += '序号,X(mm),实测振幅,理想振幅\n';

    if (g.dataPoints) {
      for (let i = 0; i < g.dataPoints.length; i++) {
        const p = g.dataPoints[i];
        const idealAmp = Math.abs(Math.sin(2 * Math.PI * p.x / lambda));
        csv += (i + 1) + ',' + p.x + ',' + p.amp + ',' + idealAmp.toFixed(4) + '\n';
      }
    }
    
    // 添加该组的声速计算结果
    csv += '\n该组声速计算结果:\n';
    if (calcResult.error) {
      csv += '计算失败,' + escapeCSV(calcResult.error) + '\n';
    } else {
      csv += '实测声速(v=f*λ),' + calcResult.speed.toFixed(2) + ',m/s\n';
      csv += '估算波长(2*峰间距),' + calcResult.wavelength.toFixed(2) + ',mm\n';
      csv += '识别峰值数量,' + calcResult.peakCount + ',个\n';
    }
    csv += '\n';
  }

  // 声速计算汇总分析
  csv += '声速计算汇总分析\n';
  csv += '组别,频率(Hz),实测声速(m/s),估算波长(mm),峰值数量,理论声速(m/s),相对误差\n';
  
  let validSpeedCount = 0;
  let totalSpeed = 0;
  
  for (let i = 0; i < testGroups.length; i++) {
    const g = testGroups[i];
    const calcResult = calculateSpeedFromData(g.dataPoints, g.params.freq);
    const theorySpeed = soundSpeed / 1000; // mm/s to m/s
    
    csv += escapeCSV(g.name) + ',';
    csv += (g.params.freq || 0) + ',';
    
    if (calcResult.speed !== null) {
      csv += calcResult.speed.toFixed(2) + ',';
      csv += calcResult.wavelength.toFixed(2) + ',';
      csv += calcResult.peakCount + ',';
      csv += theorySpeed.toFixed(2) + ',';
      const error = ((calcResult.speed - theorySpeed) / theorySpeed * 100);
      csv += error.toFixed(2) + '%\n';
      validSpeedCount++;
      totalSpeed += calcResult.speed;
    } else {
      csv += 'N/A,N/A,' + calcResult.peakCount + ',' + theorySpeed.toFixed(2) + ',N/A\n';
    }
  }
  
  if (validSpeedCount > 0) {
    const avgSpeed = totalSpeed / validSpeedCount;
    const theorySpeed = soundSpeed / 1000;
    const avgError = ((avgSpeed - theorySpeed) / theorySpeed * 100);
    csv += '\n平均实测声速,' + avgSpeed.toFixed(2) + ',m/s\n';
    csv += '理论声速,' + theorySpeed.toFixed(2) + ',m/s\n';
    csv += '平均相对误差,' + avgError.toFixed(2) + ',%\n';
  }
  csv += '\n';

  // 所有组数据汇总对比
  csv += '所有组数据汇总对比\n';

  let maxPoints = 0;
  for (let i = 0; i < testGroups.length; i++) {
    const len = testGroups[i].dataPoints ? testGroups[i].dataPoints.length : 0;
    if (len > maxPoints) maxPoints = len;
  }

  csv += '序号';
  for (let i = 0; i < testGroups.length; i++) {
    const g = testGroups[i];
    csv += ',' + escapeCSV(g.name) + '_X(mm),' + escapeCSV(g.name) + '_Amp';
  }
  csv += '\n';

  for (let i = 0; i < maxPoints; i++) {
    csv += (i + 1);
    for (let j = 0; j < testGroups.length; j++) {
      const g = testGroups[j];
      if (g.dataPoints && i < g.dataPoints.length) {
        csv += ',' + g.dataPoints[i].x + ',' + g.dataPoints[i].amp;
      } else {
        csv += ',,';
      }
    }
    csv += '\n';
  }

  return csv;
}

/**
 * 导出为 CSV（本地生成）
 * 注意：CSV格式不支持嵌入图片，如需图表请使用 chart.saveChartImage() 单独导出
 * @param {Object} options - 导出选项
 * @param {Object} options.userInfo - 用户信息
 * @param {Array} options.testGroups - 测试组数组
 * @param {number} options.soundSpeed - 声速
 * @returns {Promise<Object>} {filePath, fileName}
 */
function exportToCSV(options) {
  return new Promise(function(resolve, reject) {
    if (!options || !options.testGroups || options.testGroups.length === 0) {
      reject(new Error('没有数据可导出'));
      return;
    }

    const csvContent = generateCSVContent(options);
    if (!csvContent) {
      reject(new Error('生成 CSV 失败'));
      return;
    }

    const userInfo = options.userInfo || { userName: '未知', studentId: '未知' };
    const now = new Date();
    const dateStr = formatDate(now);
    const fileName = 'Acoustic_' + (userInfo.userName || 'unknown') + '_' + dateStr + '.csv';
    const tempPath = wx.env.USER_DATA_PATH + '/' + fileName;

    const fs = wx.getFileSystemManager();

    try {
      fs.writeFileSync(tempPath, csvContent, 'utf8');
      resolve({
        filePath: tempPath,
        fileName: fileName
      });
    } catch (err) {
      reject(new Error('写入文件失败: ' + (err.message || '未知错误')));
    }
  });
}

/**
 * 导出为 Excel（通过云函数）
 * 流程：调用云函数 -> 生成xlsx -> 上传云存储 -> 返回fileID -> 下载
 * @param {Object} options - 导出选项
 * @param {string} options.experimentId - 实验ID（优先）
 * @param {Object} options.data - 直接传递的数据
 * @returns {Promise<string>} 云存储文件ID
 */
function exportToExcel(options) {
  return new Promise(function(resolve, reject) {
    if (!wx.cloud || !wx.cloud.callFunction) {
      reject(new Error('云开发未启用'));
      return;
    }
    
    wx.cloud.callFunction({
      name: 'exportToExcel',
      data: {
        experimentId: options.experimentId,
        data: options.data
      },
      success: function(res) {
        if (res.result && res.result.code === 0) {
          resolve(res.result.data.fileID);
        } else {
          reject(new Error(res.result.message || '导出失败'));
        }
      },
      fail: function(err) {
        reject(new Error(err.message || '调用云函数失败'));
      }
    });
  });
}

/**
 * 分享文件
 * @param {string} filePath - 文件路径
 * @param {string} fileName - 文件名
 * @returns {Promise}
 */
function shareFile(filePath, fileName) {
  return new Promise(function(resolve, reject) {
    if (wx.shareFileMessage) {
      wx.shareFileMessage({
        filePath: filePath,
        fileName: fileName,
        success: resolve,
        fail: reject
      });
    } else {
      // 不支持分享，尝试打开文件
      openFile(filePath).then(resolve).catch(reject);
    }
  });
}

/**
 * 打开文件
 * @param {string} filePath - 文件路径
 * @param {string} fileType - 文件类型，默认 'csv'
 * @returns {Promise}
 */
function openFile(filePath, fileType) {
  return new Promise(function(resolve, reject) {
    wx.openDocument({
      filePath: filePath,
      fileType: fileType || 'csv',
      showMenu: true,
      success: resolve,
      fail: reject
    });
  });
}

/**
 * 下载云存储文件
 * @param {string} fileID - 云存储文件ID
 * @returns {Promise<string>} 临时文件路径
 */
function downloadCloudFile(fileID) {
  return new Promise(function(resolve, reject) {
    wx.cloud.downloadFile({
      fileID: fileID,
      success: function(res) {
        resolve(res.tempFilePath);
      },
      fail: function(err) {
        reject(new Error(err.message || '下载失败'));
      }
    });
  });
}

/**
 * 保存图表图片到相册
 * @param {Object} canvas - Canvas 节点
 * @returns {Promise}
 */
function saveChartToAlbum(canvas) {
  return new Promise(function(resolve, reject) {
    if (!canvas) {
      reject(new Error('Canvas 不能为空'));
      return;
    }
    
    // 先导出为临时文件
    wx.canvasToTempFilePath({
      canvas: canvas,
      success: function(res) {
        // 保存到相册
        wx.saveImageToPhotosAlbum({
          filePath: res.tempFilePath,
          success: resolve,
          fail: function(err) {
            if (err.errMsg && err.errMsg.indexOf('auth deny') >= 0) {
              reject(new Error('需要授权保存到相册'));
            } else {
              reject(err);
            }
          }
        });
      },
      fail: reject
    });
  });
}

// 导出模块
module.exports = {
  generateCSVContent: generateCSVContent,
  exportToCSV: exportToCSV,
  exportToExcel: exportToExcel,
  shareFile: shareFile,
  openFile: openFile,
  downloadCloudFile: downloadCloudFile,
  saveChartToAlbum: saveChartToAlbum,
  // 工具函数导出（用于测试）
  _formatDate: formatDate,
  _formatTime: formatTime,
  _escapeCSV: escapeCSV
};
