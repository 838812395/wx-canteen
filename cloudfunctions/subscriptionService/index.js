/**
 * 订阅消息服务云函数
 * 功能：发送预约成功通知和用餐提醒
 */

const cloud = require('wx-server-sdk');

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();
const _ = db.command;

// 订阅消息模板ID（需要在微信公众平台申请）
const TEMPLATE_IDS = {
  BOOKING_SUCCESS: 'TrPHCTZt3WTlIfJ_b-i7UWI20ugSjUB3fSPiCZBH4rU', // 订餐预约提醒模板ID
  MEAL_REMINDER: 'aIZxa0OR8Xib95Hjqdw47PSkec_bqYTYjA1gEMWC88k'    // 用餐提醒模板ID
};

/**
 * 云函数入口
 */
exports.main = async (event, context) => {
  const { action, data } = event;

  switch (action) {
    case 'sendBookingSuccessNotice':
      return await sendBookingSuccessNotice(data);
    case 'sendMealReminder':
      return await sendMealReminder(data);
    case 'sendDailyReminders':
      return await sendDailyReminders(data);
    case 'recordSubscription':
      return await recordSubscription(data);
    case 'getSubscriptionStats':
      return await getSubscriptionStats(data);
    case 'sendAutoOrderNotify':
      return await sendAutoOrderNotify(data);
    default:
      return { success: false, error: '未知操作' };
  }
};

/**
 * 发送预约成功通知
 * @param {object} data - { openid, orderInfo }
 */
async function sendBookingSuccessNotice(data) {
  const { openid, orderInfo } = data;

  if (!openid || !orderInfo) {
    return { success: false, error: '缺少必要参数' };
  }

  if (!TEMPLATE_IDS.BOOKING_SUCCESS) {
    // 模板ID未配置，静默返回
    return { success: true, skipped: true, reason: '模板ID未配置' };
  }

  try {
    const mealNames = {
      breakfast: '早餐',
      lunch: '午餐',
      dinner: '晚餐'
    };

    // 模板关键词：日期、温馨提示、预订截止时间
    const result = await cloud.openapi.subscribeMessage.send({
      touser: openid,
      templateId: TEMPLATE_IDS.BOOKING_SUCCESS,
      page: '/pages/myOrders/myOrders',
      data: {
        date1: { value: orderInfo.orderDate },
        thing2: { value: `${mealNames[orderInfo.mealType] || orderInfo.mealType}预约成功，请按时就餐` },
        time3: { value: '16:00' }
      }
    });

    // 记录发送结果
    await logMessageSend({
      openid,
      templateId: TEMPLATE_IDS.BOOKING_SUCCESS,
      type: 'booking_success',
      success: result.errCode === 0,
      errCode: result.errCode,
      errMsg: result.errMsg
    });

    return {
      success: result.errCode === 0,
      errCode: result.errCode,
      errMsg: result.errMsg
    };
  } catch (err) {
    console.error('发送预约成功通知失败:', err);
    
    await logMessageSend({
      openid,
      templateId: TEMPLATE_IDS.BOOKING_SUCCESS,
      type: 'booking_success',
      success: false,
      errCode: err.errCode || -1,
      errMsg: err.message
    });

    return { success: false, error: err.message };
  }
}

/**
 * 发送用餐提醒通知
 * @param {object} data - { openid, mealInfo }
 */
async function sendMealReminder(data) {
  const { openid, mealInfo } = data;

  if (!openid || !mealInfo) {
    return { success: false, error: '缺少必要参数' };
  }

  if (!TEMPLATE_IDS.MEAL_REMINDER) {
    return { success: true, skipped: true, reason: '模板ID未配置' };
  }

  try {
    const mealNames = {
      breakfast: '早餐',
      lunch: '午餐',
      dinner: '晚餐'
    };

    const mealTimes = {
      breakfast: '07:00-09:00',
      lunch: '11:30-13:00',
      dinner: '17:30-19:00'
    };

    // 模板关键词：用餐时间、用餐人、点餐内容
    const result = await cloud.openapi.subscribeMessage.send({
      touser: openid,
      templateId: TEMPLATE_IDS.MEAL_REMINDER,
      page: '/pages/order/order',
      data: {
        time1: { value: mealTimes[mealInfo.mealType] || '' },
        name2: { value: mealInfo.userName || '用户' },
        thing3: { value: mealNames[mealInfo.mealType] || mealInfo.mealType }
      }
    });

    await logMessageSend({
      openid,
      templateId: TEMPLATE_IDS.MEAL_REMINDER,
      type: 'meal_reminder',
      success: result.errCode === 0,
      errCode: result.errCode,
      errMsg: result.errMsg
    });

    return {
      success: result.errCode === 0,
      errCode: result.errCode,
      errMsg: result.errMsg
    };
  } catch (err) {
    console.error('发送用餐提醒失败:', err);
    
    await logMessageSend({
      openid,
      templateId: TEMPLATE_IDS.MEAL_REMINDER,
      type: 'meal_reminder',
      success: false,
      errCode: err.errCode || -1,
      errMsg: err.message
    });

    return { success: false, error: err.message };
  }
}


/**
 * 批量发送当日用餐提醒（定时任务调用）
 * @param {object} data - { date }
 */
async function sendDailyReminders(data) {
  const date = data?.date || formatDate(new Date());

  try {
    // 查询当日所有预约
    const ordersResult = await db.collection('orders')
      .where({
        orderDate: date,
        status: 'confirmed'
      })
      .get();

    const orders = ordersResult.data;
    
    if (orders.length === 0) {
      return { success: true, total: 0, sent: 0, failed: 0 };
    }

    // 按用户分组
    const userOrders = {};
    orders.forEach(order => {
      if (!userOrders[order._openid]) {
        userOrders[order._openid] = [];
      }
      userOrders[order._openid].push(order);
    });

    let sent = 0;
    let failed = 0;

    // 逐个发送提醒
    for (const openid of Object.keys(userOrders)) {
      const userMeals = userOrders[openid];
      
      // 发送第一个餐次的提醒（避免重复打扰）
      const firstMeal = userMeals[0];
      
      const result = await sendMealReminder({
        openid,
        mealInfo: {
          mealType: firstMeal.mealType,
          date: date
        }
      });

      if (result.success && !result.skipped) {
        sent++;
      } else if (!result.skipped) {
        failed++;
      }

      // 避免发送过快
      await sleep(100);
    }

    return {
      success: true,
      total: Object.keys(userOrders).length,
      sent,
      failed
    };
  } catch (err) {
    console.error('批量发送提醒失败:', err);
    return { success: false, error: err.message };
  }
}

/**
 * 记录用户订阅授权
 * @param {object} data - { openid, templateId, accept }
 */
async function recordSubscription(data) {
  const { openid, templateId, accept } = data;

  if (!openid || !templateId) {
    return { success: false, error: '缺少必要参数' };
  }

  try {
    // 查找现有记录
    const existing = await db.collection('subscriptions')
      .where({
        _openid: openid,
        templateId: templateId
      })
      .get();

    if (existing.data.length > 0) {
      // 更新现有记录
      await db.collection('subscriptions').doc(existing.data[0]._id).update({
        data: {
          acceptCount: _.inc(accept ? 1 : 0),
          lastAcceptTime: accept ? new Date() : existing.data[0].lastAcceptTime,
          updateTime: new Date()
        }
      });
    } else {
      // 创建新记录
      await db.collection('subscriptions').add({
        data: {
          _openid: openid,
          templateId: templateId,
          acceptCount: accept ? 1 : 0,
          lastAcceptTime: accept ? new Date() : null,
          createTime: new Date(),
          updateTime: new Date()
        }
      });
    }

    return { success: true };
  } catch (err) {
    console.error('记录订阅失败:', err);
    return { success: false, error: err.message };
  }
}

/**
 * 获取消息发送统计
 */
async function getSubscriptionStats(data) {
  try {
    const today = formatDate(new Date());
    const weekAgo = formatDate(new Date(Date.now() - 7 * 24 * 60 * 60 * 1000));

    // 查询最近7天的发送记录
    const logsResult = await db.collection('messageLogs')
      .where({
        sendTime: _.gte(new Date(weekAgo))
      })
      .get();

    const logs = logsResult.data;
    
    const stats = {
      total: logs.length,
      success: logs.filter(l => l.success).length,
      failed: logs.filter(l => !l.success).length,
      byType: {
        booking_success: {
          total: logs.filter(l => l.type === 'booking_success').length,
          success: logs.filter(l => l.type === 'booking_success' && l.success).length
        },
        meal_reminder: {
          total: logs.filter(l => l.type === 'meal_reminder').length,
          success: logs.filter(l => l.type === 'meal_reminder' && l.success).length
        }
      }
    };

    stats.successRate = stats.total > 0 
      ? Math.round(stats.success / stats.total * 100) 
      : 0;

    return { success: true, data: stats };
  } catch (err) {
    console.error('获取统计失败:', err);
    return { success: false, error: err.message };
  }
}

/**
 * 记录消息发送日志
 */
async function logMessageSend(logData) {
  try {
    await db.collection('messageLogs').add({
      data: {
        ...logData,
        sendTime: new Date()
      }
    });
  } catch (err) {
    console.error('记录日志失败:', err);
  }
}

/**
 * 格式化日期
 */
function formatDate(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * 延时函数
 */
function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

/**
 * 发送自动预约成功通知
 * @param {object} data - { openid, date, meals }
 */
async function sendAutoOrderNotify(data) {
  const { openid, date, meals } = data;

  if (!openid || !date || !meals) {
    return { success: false, error: '缺少必要参数' };
  }

  if (!TEMPLATE_IDS.BOOKING_SUCCESS) {
    return { success: true, skipped: true, reason: '模板ID未配置' };
  }

  try {
    const result = await cloud.openapi.subscribeMessage.send({
      touser: openid,
      templateId: TEMPLATE_IDS.BOOKING_SUCCESS,
      page: '/pages/myOrders/myOrders',
      data: {
        date1: { value: date },
        thing2: { value: `已自动预约${meals}，如需取消请在16:00前操作` },
        time3: { value: '16:00' }
      }
    });

    await logMessageSend({
      openid,
      templateId: TEMPLATE_IDS.BOOKING_SUCCESS,
      type: 'auto_order_notify',
      success: result.errCode === 0,
      errCode: result.errCode,
      errMsg: result.errMsg
    });

    return {
      success: result.errCode === 0,
      errCode: result.errCode,
      errMsg: result.errMsg
    };
  } catch (err) {
    console.error('发送自动预约通知失败:', err);
    
    await logMessageSend({
      openid,
      templateId: TEMPLATE_IDS.BOOKING_SUCCESS,
      type: 'auto_order_notify',
      success: false,
      errCode: err.errCode || -1,
      errMsg: err.message
    });

    return { success: false, error: err.message };
  }
}
