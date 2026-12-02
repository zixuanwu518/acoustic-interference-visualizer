# Utils 模块使用说明

## 模块列表

### 1. bluetooth.js - 蓝牙通信模块

**功能**：封装 BLE 蓝牙通信，处理分包/粘包问题

**使用示例**：
```javascript
const bluetooth = require('../../utils/bluetooth.js');

// 初始化监听
bluetooth.initBluetoothListener({
  onData: function(parsed) {
    // parsed = { x: 10.5, amp: 123.4 }
    console.log('收到数据:', parsed);
  },
  onComplete: function(isSuccess) {
    console.log('测试完成:', isSuccess);
  },
  onError: function(errorType) {
    console.log('错误:', errorType);
  }
});

// 发送停止指令
bluetooth.sendStopCommand().then(() => {
  console.log('停止成功');
}).catch(err => {
  console.error('停止失败:', err);
});

// 发送自定义指令
bluetooth.sendCommand('START FREQ:2000,TIME:2000').then(() => {
  console.log('指令发送成功');
});
```

**单元测试**：`bluetooth.test.js`
```javascript
const tests = require('./bluetooth.test.js');
tests.runAll();
```

---

### 2. chart.js - 图表绘制模块

**功能**：Canvas 2D 波形图绘制

**使用示例**：
```javascript
const chart = require('../../utils/chart.js');

// 初始化 Canvas
chart.initCanvas('waveCanvas', this).then(info => {
  this.canvasInfo = info;
});

// 绘制波形图
chart.drawWaveChart(ctx, {
  width: 375,
  height: 280,
  groups: testGroups,        // 测试组数组
  freq: 2000,                // 频率
  soundSpeed: 340000,        // 声速
  scanRange: 60,             // 扫描范围
  showIdeal: true,           // 显示理想曲线
  showDataPoints: true,      // 显示数据点
  showGrid: true             // 显示网格
});

// 计算理想曲线
const ideal = chart.calculateIdealCurve(100, 50, 2000, 340000);
console.log('波长:', ideal.wavelength);

// 保存图表为图片
chart.saveChartImage(canvas).then(filePath => {
  console.log('图片已保存:', filePath);
});
```

**单元测试**：`chart.test.js`
```javascript
const tests = require('./chart.test.js');
tests.runAll();
```

---

### 3. export.js - 数据导出模块

**功能**：CSV 本地导出、Excel 云函数导出、保存图表

**使用示例**：
```javascript
const exportModule = require('../../utils/export.js');

// 导出为 CSV
exportModule.exportToCSV({
  userInfo: { userName: '张三', studentId: '20231234' },
  testGroups: groups,
  soundSpeed: 340000
}).then(result => {
  console.log('文件路径:', result.filePath);
  console.log('文件名:', result.fileName);
});

// 生成 CSV 内容（不保存）
const csvContent = exportModule.generateCSVContent({
  userInfo: { userName: '张三', studentId: '20231234' },
  testGroups: groups,
  soundSpeed: 340000
});

// 分享文件
exportModule.shareFile(filePath, fileName).then(() => {
  console.log('分享成功');
});

// 保存图表到相册
exportModule.saveChartToAlbum(canvas).then(() => {
  console.log('已保存到相册');
});
```

**单元测试**：`export.test.js`
```javascript
const tests = require('./export.test.js');
tests.runAll();
```

---

## 设计规范

详见 `app.wxss` CSS 变量定义：

```css
/* 颜色 */
var(--color-canvas);        /* #f5f5f5 - 页面背景 */
var(--color-surface-card);  /* #ffffff - 卡片背景 */
var(--color-primary);       /* #292524 - 主按钮 */
var(--color-ink);           /* #0c0a09 - 主文字 */
var(--color-muted);         /* #777169 - 次要文字 */

/* 间距 */
var(--spacing-base);        /* 16rpx */
var(--spacing-md);          /* 20rpx */
var(--spacing-lg);          /* 24rpx */

/* 圆角 */
var(--rounded-md);          /* 8rpx - 输入框 */
var(--rounded-xl);          /* 16rpx - 卡片 */
var(--rounded-pill);        /* 9999rpx - 按钮 */
```

---

## 输入框样式要求

**禁用色块，使用边框样式**：

```css
.form-input {
  background: #ffffff;                    /* 纯白背景 */
  border: 1.5px solid #d6d3d1;            /* 清晰边框 */
  border-radius: 8rpx;
  padding: 24rpx 32rpx;
  height: 96rpx;
  font-size: 16px;
  color: #0c0a09;
}

.form-input:focus {
  border-color: #292524;                  /* 聚焦加深 */
  border-width: 2px;
}
```

---

## 无 Emoji 规范

界面中**禁止**使用 emoji，改用：
- 纯文字（如 "开始"、"停止"）
- 图标字体
- 简单的 ASCII 符号（如 ">"）

---

## 文件变更汇总

| 文件 | 类型 | 说明 |
|------|------|------|
| `utils/bluetooth.js` | 新增 | 蓝牙通信模块 |
| `utils/bluetooth.test.js` | 新增 | 蓝牙模块单元测试 |
| `utils/chart.js` | 新增 | 图表绘制模块 |
| `utils/chart.test.js` | 新增 | 图表模块单元测试 |
| `utils/export.js` | 新增 | 数据导出模块 |
| `utils/export.test.js` | 新增 | 导出模块单元测试 |
| `pages/result/result.js` | 修改 | 重构，使用新模块 |
| `app.wxss` | 修改 | 添加设计规范变量 |

---

**重构后 result.js 行数**：~320 行（原 758 行）
