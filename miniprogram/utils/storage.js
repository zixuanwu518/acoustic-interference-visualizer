/**
 * 本地存储管理模块
 * 管理用户数据、学习进度、实验记录
 * 
 * @module storage
 * @version 1.0.0
 */

const STORAGE_KEY = 'standingWaveLab';
const MAX_HISTORY_COUNT = 10;
const HISTORY_MAX_AGE_DAYS = 30;

/**
 * 获取完整存储数据
 * @returns {Object} 存储数据对象
 */
function getStorage() {
  try {
    const data = wx.getStorageSync(STORAGE_KEY);
    return data || createDefaultStorage();
  } catch (e) {
    console.error('[Storage] 读取失败:', e);
    return createDefaultStorage();
  }
}

/**
 * 创建默认存储结构
 * @returns {Object} 默认存储对象
 */
function createDefaultStorage() {
  return {
    user: null,
    theoryProgress: {
      conceptCompleted: false,
      derivationCompleted: false,
      simulatorUsed: false,
      lastVisitTime: null
    },
    currentExperiment: null,
    history: []
  };
}

/**
 * 保存完整存储数据
 * @param {Object} data - 存储数据
 */
function setStorage(data) {
  try {
    wx.setStorageSync(STORAGE_KEY, data);
  } catch (e) {
    console.error('[Storage] 保存失败:', e);
  }
}

// ==================== 用户相关 ====================

/**
 * 获取用户信息
 * @returns {Object|null} 用户信息
 */
function getUser() {
  const storage = getStorage();
  return storage.user;
}

/**
 * 检查用户是否已绑定学号
 * @returns {boolean}
 */
function isUserBound() {
  const user = getUser();
  return !!(user && user.studentId);
}

/**
 * 绑定用户信息
 * @param {string} studentId - 学号（必填）
 * @param {string} userName - 姓名（可选）
 * @returns {boolean} 是否成功
 */
function bindUser(studentId, userName) {
  if (!studentId || studentId.trim() === '') {
    return false;
  }
  
  const storage = getStorage();
  storage.user = {
    studentId: studentId.trim(),
    userName: userName ? userName.trim() : '',
    bindTime: Date.now()
  };
  setStorage(storage);
  return true;
}

/**
 * 获取学号
 * @returns {string|null}
 */
function getStudentId() {
  const user = getUser();
  return user ? user.studentId : null;
}

// ==================== 学习进度相关 ====================

/**
 * 获取理论学习进度
 * @returns {Object}
 */
function getTheoryProgress() {
  const storage = getStorage();
  return storage.theoryProgress || createDefaultStorage().theoryProgress;
}

/**
 * 标记概念讲解完成
 */
function markConceptCompleted() {
  const storage = getStorage();
  storage.theoryProgress.conceptCompleted = true;
  storage.theoryProgress.lastVisitTime = Date.now();
  setStorage(storage);
}

/**
 * 标记公式推导完成
 */
function markDerivationCompleted() {
  const storage = getStorage();
  storage.theoryProgress.derivationCompleted = true;
  storage.theoryProgress.lastVisitTime = Date.now();
  setStorage(storage);
}

/**
 * 标记使用过模拟器
 */
function markSimulatorUsed() {
  const storage = getStorage();
  storage.theoryProgress.simulatorUsed = true;
  storage.theoryProgress.lastVisitTime = Date.now();
  setStorage(storage);
}

// ==================== 当前实验相关（防丢失）====================

/**
 * 获取当前进行中的实验
 * @returns {Object|null}
 */
function getCurrentExperiment() {
  const storage = getStorage();
  return storage.currentExperiment;
}

/**
 * 开始新实验
 * @param {Object} params - 实验参数
 * @returns {string} experimentId
 */
function startExperiment(params) {
  const storage = getStorage();
  const experimentId = 'exp_' + Date.now();
  
  storage.currentExperiment = {
    experimentId: experimentId,
    experimentName: generateExperimentName(),
    startTime: Date.now(),
    lastSaveTime: Date.now(),
    params: params,
    testGroups: [],
    isCompleted: false
  };
  
  setStorage(storage);
  return experimentId;
}

/**
 * 更新当前实验数据（自动保存）
 * @param {Object} data - 更新的数据
 */
function updateCurrentExperiment(data) {
  const storage = getStorage();
  if (!storage.currentExperiment) return;
  
  Object.assign(storage.currentExperiment, data);
  storage.currentExperiment.lastSaveTime = Date.now();
  setStorage(storage);
}

/**
 * 添加测试组到当前实验
 * @param {Object} group - 测试组数据
 */
function addTestGroupToCurrent(group) {
  const storage = getStorage();
  if (!storage.currentExperiment) return;
  
  storage.currentExperiment.testGroups.push(group);
  storage.currentExperiment.lastSaveTime = Date.now();
  setStorage(storage);
}

/**
 * 完成当前实验
 * @param {boolean} isCompleted - 是否正常完成
 */
function completeCurrentExperiment(isCompleted) {
  const storage = getStorage();
  if (!storage.currentExperiment) return;
  
  storage.currentExperiment.isCompleted = isCompleted;
  storage.currentExperiment.endTime = Date.now();
  
  // 保存到历史记录
  saveToHistory(storage.currentExperiment);
  
  // 清空当前实验
  storage.currentExperiment = null;
  setStorage(storage);
}

/**
 * 放弃当前实验（不清空历史）
 */
function abandonCurrentExperiment() {
  const storage = getStorage();
  if (storage.currentExperiment && storage.currentExperiment.testGroups.length > 0) {
    // 有数据则保存为中断状态
    completeCurrentExperiment(false);
  } else {
    // 无数据直接清空
    storage.currentExperiment = null;
    setStorage(storage);
  }
}

/**
 * 检查是否有进行中的实验
 * @returns {boolean}
 */
function hasCurrentExperiment() {
  const storage = getStorage();
  return !!(storage.currentExperiment && storage.currentExperiment.testGroups.length > 0);
}

/**
 * 恢复实验到结果页
 * @returns {Object|null}
 */
function restoreCurrentExperiment() {
  return getCurrentExperiment();
}

// ==================== 历史记录相关 ====================

/**
 * 生成实验名称
 * @returns {string}
 */
function generateExperimentName() {
  const now = new Date();
  const date = now.getFullYear() + '-' + 
               String(now.getMonth() + 1).padStart(2, '0') + '-' + 
               String(now.getDate()).padStart(2, '0');
  const time = String(now.getHours()).padStart(2, '0') + ':' + 
               String(now.getMinutes()).padStart(2, '0');
  return '实验 ' + date + ' ' + time;
}

/**
 * 保存实验到历史记录
 * @param {Object} experiment - 实验数据
 */
function saveToHistory(experiment) {
  const storage = getStorage();
  
  // 添加新记录到开头
  storage.history.unshift({
    experimentId: experiment.experimentId,
    experimentName: experiment.experimentName,
    startTime: experiment.startTime,
    endTime: experiment.endTime,
    testGroupsCount: experiment.testGroups.length,
    isCompleted: experiment.isCompleted,
    params: experiment.params,
    testGroups: experiment.testGroups
  });
  
  // 清理旧记录
  cleanupHistory(storage);
  
  setStorage(storage);
}

/**
 * 直接保存实验数据到历史记录（供页面层调用）
 * @param {Object} experimentData - 实验数据对象
 * @returns {boolean}
 */
function saveExperiment(experimentData) {
  const storage = getStorage();

  // 检查是否已存在（通过experimentId或experimentName匹配）
  var existingIndex = -1;
  for (var i = 0; i < storage.history.length; i++) {
    if (storage.history[i].experimentId === experimentData.experimentId ||
        storage.history[i].experimentName === experimentData.experimentName) {
      existingIndex = i;
      break;
    }
  }

  if (existingIndex >= 0) {
    // 更新现有记录
    storage.history[existingIndex] = experimentData;
  } else {
    // 添加新记录到开头
    storage.history.unshift(experimentData);
  }

  // 清理旧记录
  cleanupHistory(storage);

  setStorage(storage);
  return true;
}

/**
 * 清理历史记录
 * @param {Object} storage - 存储对象
 */
function cleanupHistory(storage) {
  const now = Date.now();
  const maxAge = HISTORY_MAX_AGE_DAYS * 24 * 60 * 60 * 1000;
  
  // 过滤掉过期记录
  storage.history = storage.history.filter(item => {
    return (now - item.startTime) < maxAge;
  });
  
  // 限制数量
  if (storage.history.length > MAX_HISTORY_COUNT) {
    storage.history = storage.history.slice(0, MAX_HISTORY_COUNT);
  }
}

/**
 * 获取历史记录列表
 * @returns {Array}
 */
function getHistory() {
  const storage = getStorage();
  return storage.history || [];
}

/**
 * 根据ID获取历史实验
 * @param {string} experimentId
 * @returns {Object|null}
 */
function getHistoryById(experimentId) {
  const history = getHistory();
  return history.find(item => item.experimentId === experimentId) || null;
}

/**
 * 删除历史记录
 * @param {string} experimentId
 * @returns {boolean}
 */
function deleteHistory(experimentId) {
  const storage = getStorage();
  const index = storage.history.findIndex(item => item.experimentId === experimentId);
  if (index > -1) {
    storage.history.splice(index, 1);
    setStorage(storage);
    return true;
  }
  return false;
}

/**
 * 清空所有历史记录
 */
function clearAllHistory() {
  const storage = getStorage();
  storage.history = [];
  setStorage(storage);
}

/**
 * 清空所有数据（包括用户绑定）
 */
function clearAllData() {
  try {
    wx.removeStorageSync(STORAGE_KEY);
  } catch (e) {
    console.error('[Storage] 清除失败:', e);
  }
}

// ==================== 导出模块 ====================

module.exports = {
  // 用户相关
  getUser: getUser,
  isUserBound: isUserBound,
  bindUser: bindUser,
  getStudentId: getStudentId,
  
  // 学习进度
  getTheoryProgress: getTheoryProgress,
  markConceptCompleted: markConceptCompleted,
  markDerivationCompleted: markDerivationCompleted,
  markSimulatorUsed: markSimulatorUsed,
  
  // 当前实验（防丢失）
  getCurrentExperiment: getCurrentExperiment,
  startExperiment: startExperiment,
  updateCurrentExperiment: updateCurrentExperiment,
  addTestGroupToCurrent: addTestGroupToCurrent,
  completeCurrentExperiment: completeCurrentExperiment,
  abandonCurrentExperiment: abandonCurrentExperiment,
  hasCurrentExperiment: hasCurrentExperiment,
  restoreCurrentExperiment: restoreCurrentExperiment,
  
  // 历史记录
  getHistory: getHistory,
  getHistoryById: getHistoryById,
  saveExperiment: saveExperiment,
  deleteHistory: deleteHistory,
  clearAllHistory: clearAllHistory,
  clearAllData: clearAllData
};
