/**
 * 自动预约服务云函数
 * 定时触发：每天中午12:00执行，为明天自动预约
 * 支持700+用户并行处理
 */

const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();
const _ = db.command;

// 2025-2026年节假日数据
const holidays2025 = {
  '2025-01-01': { type: 'holiday', name: '元旦' },
  '2025-01-28': { type: 'holiday', name: '春节' },
  '2025-01-29': { type: 'holiday', name: '春节' },
  '2025-01-30': { type: 'holiday', name: '春节' },
  '2025-01-31': { type: 'holiday', name: '春节' },
  '2025-02-01': { type: 'holiday', name: '春节' },
  '2025-02-02': { type: 'holiday', name: '春节' },
  '2025-02-03': { type: 'holiday', name: '春节' },
  '2025-02-04': { type: 'holiday', name: '春节' },
  '2025-01-26': { type: 'workday', name: '春节调休' },
  '2025-02-08': { type: 'workday', name: '春节调休' },
  '2025-04-04': { type: 'holiday', name: '清明节' },
  '2025-04-05': { type: 'holiday', name: '清明节' },
  '2025-04-06': { type: 'holiday', name: '清明节' },
  '2025-05-01': { type: 'holiday', name: '劳动节' },
  '2025-05-02': { type: 'holiday', name: '劳动节' },
  '2025-05-03': { type: 'holiday', name: '劳动节' },
  '2025-05-04': { type: 'holiday', name: '劳动节' },
  '2025-05-05': { type: 'holiday', name: '劳动节' },
  '2025-04-27': { type: 'workday', name: '劳动节调休' },
  '2025-05-31': { type: 'holiday', name: '端午节' },
  '2025-06-01': { type: 'holiday', name: '端午节' },
  '2025-06-02': { type: 'holiday', name: '端午节' },
  '2025-10-01': { type: 'holiday', name: '国庆节' },
  '2025-10-02': { type: 'holiday', name: '国庆节' },
  '2025-10-03': { type: 'holiday', name: '国庆节' },
  '2025-10-04': { type: 'holiday', name: '中秋节' },
  '2025-10-05': { type: 'holiday', name: '国庆节' },
  '2025-10-06': { type: 'holiday', name: '国庆节' },
  '2025-10-07': { type: 'holiday', name: '国庆节' },
  '2025-10-08': { type: 'holiday', name: '国庆节' },
  '2025-09-28': { type: 'workday', name: '国庆调休' },
  '2025-10-11': { type: 'workday', name: '国庆调休' }
};

const holidays2026 = {
  '2026-01-01': { type: 'holiday', name: '元旦' },
  '2026-01-02': { type: 'holiday', name: '元旦' },
  '2026-01-03': { type: 'holiday', name: '元旦' },
  '2026-02-17': { type: 'holiday', name: '春节' },
  '2026-02-18': { type: 'holiday', name: '春节' },
  '2026-02-19': { type: 'holiday', name: '春节' },
  '2026-02-20': { type: 'holiday', name: '春节' },
  '2026-02-21': { type: 'holiday', name: '春节' },
  '2026-02-22': { type: 'holiday', name: '春节' },
  '2026-02-23': { type: 'holiday', name: '春节' }
};

const allHolidays = { ...holidays2025, ...holidays2026 };

// 并行处理的批次大小
const BATCH_SIZE = 50;

/**
 * 云函数入口
 */
exports.main = async (event, context) => {
  const { action, data } = event;
  
  switch (action) {
    case 'execute':
    case undefined:
      return await executeAutoOrder();
    case 'test':
      // 测试模式：只处理指定用户
      return await executeAutoOrder(data?.openid);
    default:
      return { success: false, error: '未知操作' };
  }
};

/**
 * 执行自动预约
 * @param {string} testOpenid - 测试模式下只处理指定用户
 */
async function executeAutoOrder(testOpenid = null) {
  const startTime = Date.now();
  const logs = [];
  
  try {
    // 计算明天的日期
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    const tomorrowStr = formatDate(tomorrow);
    
    logs.push(`开始执行自动预约，目标日期: ${tomorrowStr}`);
    
    // 检查明天是否应该跳过（全局检查）
    const globalSkip = checkShouldSkip(tomorrowStr, true, true);
    if (globalSkip.skip) {
      logs.push(`全局跳过: ${globalSkip.reason}`);
      return { 
        success: true, 
        message: `跳过自动预约: ${globalSkip.reason}`,
        logs 
      };
    }
    
    // 获取所有开启自动预约的设置（按 employeeId 查询）
    let settingsQuery = db.collection('autoOrderSettings').where({ enabled: true });
    if (testOpenid) {
      // 测试模式：先通过 openid 找到用户的 employeeId
      const userResult = await db.collection('users').where({ _openid: testOpenid }).get();
      if (userResult.data.length > 0 && userResult.data[0].employeeId) {
        settingsQuery = db.collection('autoOrderSettings').where({ 
          enabled: true,
          employeeId: userResult.data[0].employeeId 
        });
      } else {
        return { success: false, error: '测试用户未绑定员工', logs };
      }
    }
    
    // 分批获取所有设置（突破100条限制）
    const allSettings = [];
    let skip = 0;
    const limit = 100;
    
    while (true) {
      const batch = await settingsQuery.skip(skip).limit(limit).get();
      allSettings.push(...batch.data);
      if (batch.data.length < limit) break;
      skip += limit;
    }
    
    logs.push(`找到 ${allSettings.length} 个开启自动预约的用户`);
    
    if (allSettings.length === 0) {
      return { 
        success: true, 
        message: '没有用户开启自动预约',
        logs 
      };
    }
    
    // 预加载餐次配置
    const mealConfigResult = await db.collection('mealConfig')
      .where({ date: tomorrowStr })
      .get();
    
    const closedMeals = {};
    mealConfigResult.data.forEach(config => {
      if (config.isClosed) {
        closedMeals[config.mealType] = true;
      }
    });
    
    // 分批并行处理
    let successCount = 0;
    let skipCount = 0;
    let errorCount = 0;
    const notifyList = []; // 需要发送通知的用户
    
    for (let i = 0; i < allSettings.length; i += BATCH_SIZE) {
      const batch = allSettings.slice(i, i + BATCH_SIZE);
      
      // 并行处理这一批
      const results = await Promise.all(
        batch.map(setting => processUserAutoOrder(setting, tomorrowStr, closedMeals))
      );
      
      // 统计结果
      results.forEach((result, index) => {
        if (result.created > 0) {
          successCount++;
          notifyList.push({
            openid: result.openid,  // 使用返回的 openid
            employeeId: batch[index].employeeId,
            meals: result.meals,
            date: tomorrowStr
          });
        } else if (result.skipped) {
          skipCount++;
        } else if (result.error) {
          errorCount++;
        }
      });
      
      logs.push(`处理批次 ${Math.floor(i / BATCH_SIZE) + 1}，完成 ${Math.min(i + BATCH_SIZE, allSettings.length)}/${allSettings.length}`);
    }
    
    // 发送订阅消息通知（异步，不阻塞返回）
    if (notifyList.length > 0) {
      sendNotifications(notifyList).catch(err => {
        console.error('发送通知失败:', err);
      });
    }
    
    const duration = Date.now() - startTime;
    logs.push(`执行完成，耗时 ${duration}ms`);
    logs.push(`成功: ${successCount}, 跳过: ${skipCount}, 失败: ${errorCount}`);
    
    return {
      success: true,
      data: {
        date: tomorrowStr,
        totalUsers: allSettings.length,
        successCount,
        skipCount,
        errorCount,
        duration
      },
      logs
    };
  } catch (err) {
    logs.push(`执行失败: ${err.message}`);
    return { success: false, error: err.message, logs };
  }
}

/**
 * 处理单个用户的自动预约
 * 现在按 employeeId 处理，而非 _openid
 */
async function processUserAutoOrder(setting, dateStr, closedMeals) {
  try {
    const { employeeId, skipHoliday, skipWeekend, mealTypes } = setting;
    
    // 检查是否应该跳过这一天（用户个人设置）
    const shouldSkip = checkShouldSkip(dateStr, skipHoliday !== false, skipWeekend !== false);
    if (shouldSkip.skip) {
      return { skipped: true, reason: shouldSkip.reason, created: 0 };
    }
    
    // 检查 employeeId 是否存在
    if (!employeeId) {
      return { skipped: true, reason: '设置缺少employeeId', created: 0 };
    }
    
    // 获取用户信息（通过 employeeId 查找）
    const userResult = await db.collection('users')
      .where({ employeeId: employeeId })
      .limit(1)
      .get();
    
    if (userResult.data.length === 0) {
      return { skipped: true, reason: '用户信息不存在', created: 0 };
    }
    
    const user = userResult.data[0];
    const _openid = user._openid;  // 用于订单记录
    
    // 获取用户已有的订单
    const existingOrders = await db.collection('orders')
      .where({
        employeeId: employeeId,
        orderDate: dateStr,
        status: 'confirmed'
      })
      .get();
    
    const existingMeals = existingOrders.data.map(o => o.mealType);
    
    // 创建订单
    let createdCount = 0;
    const createdMeals = [];
    const mealsToOrder = mealTypes || ['lunch']; // 默认午餐
    const mealNames = { breakfast: '早餐', lunch: '午餐', dinner: '晚餐' };
    
    for (const mealType of mealsToOrder) {
      // 跳过已预约的
      if (existingMeals.includes(mealType)) continue;
      // 跳过已关闭的餐次
      if (closedMeals[mealType]) continue;
      
      await db.collection('orders').add({
        data: {
          _openid,  // 保留 openid 用于权限控制
          orderNo: 'AUTO' + Date.now() + Math.random().toString(36).slice(2, 6),
          orderDate: dateStr,
          mealType: mealType,
          mealName: mealNames[mealType],
          userName: user.name || user.nickName || '未知',
          employeeId: employeeId,
          department: user.department || '',
          status: 'confirmed',
          isAutoOrder: true,
          createTime: new Date(),
          updateTime: new Date()
        }
      });
      
      createdCount++;
      createdMeals.push(mealNames[mealType]);
    }
    
    return { created: createdCount, meals: createdMeals, skipped: false, openid: _openid };
  } catch (err) {
    return { error: true, message: err.message, created: 0 };
  }
}

/**
 * 发送自动预约成功通知
 */
async function sendNotifications(notifyList) {
  // 获取订阅消息模板ID（从subscriptionService获取配置）
  // 这里简化处理，直接调用subscriptionService
  for (const item of notifyList) {
    try {
      // 检查用户是否授权了订阅消息
      const subResult = await db.collection('subscriptions')
        .where({ 
          _openid: item.openid,
          templateId: 'BOOKING_SUCCESS'
        })
        .orderBy('createTime', 'desc')
        .limit(1)
        .get();
      
      if (subResult.data.length > 0 && subResult.data[0].count > 0) {
        // 调用订阅消息服务
        await cloud.callFunction({
          name: 'subscriptionService',
          data: {
            action: 'sendAutoOrderNotify',
            data: {
              openid: item.openid,
              date: item.date,
              meals: item.meals.join('、')
            }
          }
        });
        
        // 减少订阅次数
        await db.collection('subscriptions').doc(subResult.data[0]._id).update({
          data: {
            count: _.inc(-1),
            updateTime: new Date()
          }
        });
      }
    } catch (err) {
      console.error(`发送通知失败 ${item.openid}:`, err);
    }
  }
}

/**
 * 检查是否应该跳过
 */
function checkShouldSkip(dateStr, skipHoliday, skipWeekend) {
  // 检查节假日
  if (allHolidays[dateStr]) {
    const holiday = allHolidays[dateStr];
    if (holiday.type === 'holiday' && skipHoliday) {
      return { skip: true, reason: `节假日: ${holiday.name}` };
    }
    // 调休工作日不跳过
    if (holiday.type === 'workday') {
      return { skip: false };
    }
  }
  
  // 检查周末
  const date = new Date(dateStr);
  const dayOfWeek = date.getDay();
  if ((dayOfWeek === 0 || dayOfWeek === 6) && skipWeekend) {
    // 不是调休工作日才跳过
    if (!allHolidays[dateStr] || allHolidays[dateStr].type !== 'workday') {
      return { skip: true, reason: '周末' };
    }
  }
  
  return { skip: false };
}

/**
 * 格式化日期
 */
function formatDate(date) {
  const y = date.getFullYear();
  const m = (date.getMonth() + 1).toString().padStart(2, '0');
  const d = date.getDate().toString().padStart(2, '0');
  return `${y}-${m}-${d}`;
}
