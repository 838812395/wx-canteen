# Design Document

## Overview

本设计文档描述机关食堂预约点餐小程序增强功能的技术实现方案。基于微信云开发平台，通过云函数、云数据库、云存储和定时触发器实现订阅消息、报表导出、餐次管理、性能优化和用量预测等功能。

### 技术栈
- 前端：微信小程序原生框架
- 后端：微信云函数（Node.js）
- 数据库：微信云数据库（MongoDB-like）
- 存储：微信云存储
- 定时任务：云函数定时触发器

## Architecture

```
┌─────────────────────────────────────────────────────────────┐
│                    微信小程序前端                              │
├─────────────┬─────────────┬─────────────┬──────────────────┤
│   点餐页面   │  订单页面    │  统计页面   │   管理页面        │
│  (缓存优化)  │ (分页加载)   │ (预测展示)  │ (餐次管理/导出)   │
└──────┬──────┴──────┬──────┴──────┬──────┴────────┬─────────┘
       │             │             │               │
       ▼             ▼             ▼               ▼
┌─────────────────────────────────────────────────────────────┐
│                      云函数层                                │
├─────────────┬─────────────┬─────────────┬──────────────────┤
│ orderService│ exportService│ prediction │ mealConfigService│
│  (订单处理)  │ (Excel导出)  │ (用量预测)  │   (餐次配置)      │
├─────────────┴─────────────┴─────────────┴──────────────────┤
│              subscriptionService (订阅消息)                  │
│              scheduledTasks (定时任务)                       │
└──────┬──────────────────────────────────────────────────────┘
       │
       ▼
┌─────────────────────────────────────────────────────────────┐
│                      云数据库                                │
├─────────────┬─────────────┬─────────────┬──────────────────┤
│   orders    │  mealConfig │ predictions │  subscriptions   │
│  (索引优化)  │  (餐次配置)  │ (预测缓存)  │   (订阅记录)      │
└─────────────┴─────────────┴─────────────┴──────────────────┘
```

## Components and Interfaces

### 1. 订阅消息服务 (subscriptionService)

```javascript
// 云函数: subscriptionService
// 功能: 发送订阅消息通知

/**
 * 发送预约成功通知
 * @param {string} openid - 用户openid
 * @param {object} orderInfo - 订单信息
 * @returns {Promise<{success: boolean, errMsg?: string}>}
 */
async function sendBookingSuccessNotice(openid, orderInfo) {
  // 调用 cloud.openapi.subscribeMessage.send
}

/**
 * 发送用餐提醒通知
 * @param {string} openid - 用户openid
 * @param {object} mealInfo - 用餐信息
 * @returns {Promise<{success: boolean, errMsg?: string}>}
 */
async function sendMealReminder(openid, mealInfo) {
  // 调用 cloud.openapi.subscribeMessage.send
}

/**
 * 批量发送当日用餐提醒（定时任务调用）
 * @param {string} date - 日期 YYYY-MM-DD
 * @returns {Promise<{total: number, success: number, failed: number}>}
 */
async function sendDailyReminders(date) {
  // 查询当日所有预约，批量发送提醒
}
```

### 2. Excel导出服务 (exportService)

```javascript
// 云函数: exportService
// 功能: 生成Excel报表并上传云存储

/**
 * 导出订餐统计报表
 * @param {string} startDate - 开始日期
 * @param {string} endDate - 结束日期
 * @param {string} mealType - 餐次类型（可选）
 * @returns {Promise<{success: boolean, fileID?: string, downloadUrl?: string}>}
 */
async function exportOrderReport(startDate, endDate, mealType) {
  // 1. 查询订单数据
  // 2. 使用xlsx库生成Excel
  // 3. 上传云存储
  // 4. 返回下载链接
}
```

### 3. 餐次配置服务 (mealConfigService)

```javascript
// 云函数: mealConfigService
// 功能: 管理餐次开放/关闭状态

/**
 * 设置餐次状态
 * @param {string} date - 日期
 * @param {string} mealType - 餐次
 * @param {boolean} isClosed - 是否关闭
 * @param {string} reason - 关闭原因
 * @returns {Promise<{success: boolean}>}
 */
async function setMealStatus(date, mealType, isClosed, reason) {
  // 更新mealConfig集合
}

/**
 * 获取餐次配置
 * @param {string} date - 日期
 * @returns {Promise<{breakfast: object, lunch: object, dinner: object}>}
 */
async function getMealConfig(date) {
  // 查询指定日期的餐次配置
}
```

### 4. 用量预测服务 (predictionService)

```javascript
// 云函数: predictionService
// 功能: 基于历史数据预测用餐人数

/**
 * 预测指定日期的用餐人数
 * @param {string} date - 预测日期
 * @returns {Promise<{
 *   date: string,
 *   breakfast: {predicted: number, confidence: number},
 *   lunch: {predicted: number, confidence: number},
 *   dinner: {predicted: number, confidence: number},
 *   dataQuality: 'sufficient' | 'limited' | 'insufficient'
 * }>}
 */
async function predictMealCount(date) {
  // 1. 获取过去4周同星期的数据
  // 2. 计算加权平均值
  // 3. 计算置信区间
  // 4. 返回预测结果
}

/**
 * 批量预测未来N天
 * @param {number} days - 预测天数
 * @returns {Promise<Array<PredictionResult>>}
 */
async function predictNextDays(days) {
  // 循环调用predictMealCount
}
```

### 5. 缓存服务 (前端实现)

```javascript
// miniprogram/utils/cache.js
// 功能: 本地数据缓存管理

const CacheService = {
  /**
   * 设置缓存
   * @param {string} key - 缓存键
   * @param {any} data - 缓存数据
   * @param {number} expireMinutes - 过期时间（分钟）
   */
  set(key, data, expireMinutes = 30) {
    const expireTime = Date.now() + expireMinutes * 60 * 1000;
    wx.setStorageSync(key, { data, expireTime });
  },

  /**
   * 获取缓存
   * @param {string} key - 缓存键
   * @returns {any|null} 缓存数据或null
   */
  get(key) {
    const cache = wx.getStorageSync(key);
    if (!cache) return null;
    if (Date.now() > cache.expireTime) {
      wx.removeStorageSync(key);
      return null;
    }
    return cache.data;
  },

  /**
   * 清除指定缓存
   * @param {string} key - 缓存键
   */
  remove(key) {
    wx.removeStorageSync(key);
  },

  /**
   * 清除所有缓存
   */
  clear() {
    wx.clearStorageSync();
  }
};
```

## Data Models

### 1. 餐次配置表 (mealConfig)

```json
{
  "_id": "唯一ID",
  "date": "2026-01-15",
  "mealType": "lunch",
  "isClosed": true,
  "reason": "食堂临时停餐",
  "closedBy": "管理员openid",
  "createTime": "2026-01-14T10:00:00Z",
  "updateTime": "2026-01-14T10:00:00Z"
}
```

### 2. 订阅记录表 (subscriptions)

```json
{
  "_id": "唯一ID",
  "_openid": "用户openid",
  "templateId": "消息模板ID",
  "acceptCount": 5,
  "lastAcceptTime": "2026-01-10T08:00:00Z",
  "createTime": "2026-01-01T00:00:00Z"
}
```

### 3. 预测缓存表 (predictions)

```json
{
  "_id": "唯一ID",
  "date": "2026-01-15",
  "dayOfWeek": 3,
  "breakfast": {
    "predicted": 45,
    "confidence": 0.85,
    "historicalData": [42, 48, 44, 46]
  },
  "lunch": {
    "predicted": 120,
    "confidence": 0.90,
    "historicalData": [115, 125, 118, 122]
  },
  "dinner": {
    "predicted": 35,
    "confidence": 0.80,
    "historicalData": [30, 38, 35, 37]
  },
  "dataQuality": "sufficient",
  "calculatedAt": "2026-01-14T00:00:00Z"
}
```

### 4. 数据库索引设计

```
orders集合索引:
- 索引1: { orderDate: 1, status: 1 }  // 按日期和状态查询
- 索引2: { _openid: 1, orderDate: -1 } // 用户订单查询
- 索引3: { orderDate: 1, mealType: 1 } // 统计查询

employees集合索引:
- 索引1: { employeeId: 1 }  // 工号查询（唯一）

mealConfig集合索引:
- 索引1: { date: 1, mealType: 1 }  // 餐次配置查询
```


## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system—essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Property 1: 订阅消息发送正确性

*For any* 有效的预约订单，当订单成功创建时，如果用户已授权订阅消息，则消息发送函数应被调用且包含正确的订单信息（日期、餐次）；如果用户未授权，则订单仍应成功创建但不调用消息发送。

**Validates: Requirements 1.1, 1.4**

### Property 2: Excel导出数据完整性

*For any* 指定的日期范围和订单数据集，导出生成的Excel文件解析后应包含该范围内所有订单记录，且每条记录包含完整的必需字段（日期、餐次、员工姓名、部门、工号）。

**Validates: Requirements 2.1, 2.2**

### Property 3: 餐次配置Round-Trip

*For any* 日期和餐次组合，执行关闭操作后查询应返回关闭状态，执行开放操作后查询应返回开放状态。关闭→开放的操作序列应使系统恢复到初始开放状态。

**Validates: Requirements 3.1, 3.2, 3.4**

### Property 4: 分页查询正确性

*For any* 用户的订单列表，分页查询应满足：
- 第1页返回最近N条记录（N=pageSize）
- 第K页返回第(K-1)*N+1到K*N条记录
- 当剩余记录数<N时，返回实际剩余数量并标记为最后一页
- 所有分页结果合并后应等于完整订单列表

**Validates: Requirements 5.1, 5.2, 5.3**

### Property 5: 缓存生命周期正确性

*For any* 缓存数据项：
- 在过期时间内，get操作应返回原始数据
- 超过过期时间后，get操作应返回null
- remove操作后，get操作应返回null
- 用户信息缓存（无过期时间）在退出登录前应始终可用

**Validates: Requirements 6.1, 6.2, 6.3, 6.4**

### Property 6: 预测算法正确性

*For any* 预测日期和历史数据集：
- 预测值应等于过去4周（或可用周数）同星期数据的加权平均值
- 置信区间应基于历史数据的标准差计算（±1.5σ约85%置信度）
- 当历史数据少于2周时，dataQuality应标记为"insufficient"或"limited"
- 预测结果应包含breakfast、lunch、dinner三个独立预测

**Validates: Requirements 7.2, 7.4, 7.5, 7.6**

### Property 7: 节假日预测处理

*For any* 被标记为节假日的预测日期，预测服务应：
- 优先使用历史节假日数据（如果存在）
- 如果无历史节假日数据，返回dataQuality为"holiday_no_data"
- 不使用普通工作日数据进行节假日预测

**Validates: Requirements 7.3**

## Error Handling

### 1. 订阅消息发送失败
- 记录失败日志到数据库
- 不影响订单创建流程
- 管理员可查看失败统计

### 2. Excel导出失败
- 大数据量分批处理，单批失败不影响其他批次
- 返回明确的错误信息给前端
- 支持断点续传（记录已处理的数据范围）

### 3. 缓存读写失败
- 缓存失败时降级为直接请求服务器
- 不阻塞主流程
- 静默处理，不向用户展示错误

### 4. 预测计算失败
- 数据不足时返回降级结果
- 计算异常时返回"无法预测"状态
- 记录异常日志便于排查

## Testing Strategy

### 单元测试

使用 Jest 作为测试框架，针对以下模块编写单元测试：

1. **缓存服务测试** (`cache.test.js`)
   - 测试缓存设置和获取
   - 测试过期逻辑
   - 测试清除功能

2. **预测算法测试** (`prediction.test.js`)
   - 测试平均值计算
   - 测试置信区间计算
   - 测试数据不足处理

3. **分页逻辑测试** (`pagination.test.js`)
   - 测试分页参数计算
   - 测试边界条件

### 属性测试

使用 fast-check 库进行属性测试，最少100次迭代：

1. **缓存属性测试**
   - 生成随机数据和过期时间
   - 验证缓存生命周期属性

2. **分页属性测试**
   - 生成随机长度的订单列表
   - 验证分页结果的完整性和正确性

3. **预测算法属性测试**
   - 生成随机历史数据
   - 验证预测值计算正确性

### 集成测试

1. **云函数集成测试**
   - 测试Excel导出完整流程
   - 测试订阅消息发送流程
   - 测试餐次配置CRUD

2. **端到端测试**
   - 使用微信开发者工具自动化测试
   - 覆盖主要用户流程
