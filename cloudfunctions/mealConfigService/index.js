/**
 * 餐次配置云函数
 * 用于管理餐次的开放/关闭状态
 */
const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();

exports.main = async (event) => {
  const { action, data } = event;
  const wxContext = cloud.getWXContext();

  try {
    switch (action) {
      case 'setMealStatus':
        return await setMealStatus(data, wxContext.OPENID);
      case 'getMealConfig':
        return await getMealConfig(data);
      case 'getMealConfigBatch':
        return await getMealConfigBatch(data);
      case 'getClosedMeals':
        return await getClosedMeals(data);
      case 'getAffectedOrders':
        return await getAffectedOrders(data);
      case 'batchSetStatus':
        return await batchSetStatus(data, wxContext.OPENID);
      case 'getDefaultConfig':
        return await getDefaultConfig();
      case 'saveDefaultConfig':
        return await saveDefaultConfig(data, wxContext.OPENID);
      default:
        return { success: false, error: '未知操作' };
    }
  } catch (err) {
    console.error('餐次配置操作失败:', err);
    return { success: false, error: err.message };
  }
};

/**
 * 设置餐次状态（关闭或开放）
 * @param {object} data - { date, mealType, isClosed, reason }
 * @param {string} openid - 操作者openid
 */
async function setMealStatus(data, openid) {
  const { date, mealType, isClosed, reason } = data;

  if (!date || !mealType) {
    return { success: false, error: '缺少必要参数' };
  }

  if (!['breakfast', 'lunch', 'dinner'].includes(mealType)) {
    return { success: false, error: '无效的餐次类型' };
  }

  // 查询是否已存在配置
  const existing = await db.collection('mealConfig')
    .where({ date, mealType })
    .get();

  if (isClosed) {
    // 关闭餐次
    if (existing.data.length > 0) {
      // 更新现有配置
      await db.collection('mealConfig').doc(existing.data[0]._id).update({
        data: {
          isClosed: true,
          reason: reason || '临时停餐',
          closedBy: openid,
          updateTime: new Date()
        }
      });
    } else {
      // 创建新配置
      await db.collection('mealConfig').add({
        data: {
          date,
          mealType,
          isClosed: true,
          reason: reason || '临时停餐',
          closedBy: openid,
          createTime: new Date(),
          updateTime: new Date()
        }
      });
    }
  } else {
    // 开放餐次：删除关闭配置
    if (existing.data.length > 0) {
      await db.collection('mealConfig').doc(existing.data[0]._id).remove();
    }
  }

  return { success: true };
}

/**
 * 获取指定日期的餐次配置
 * @param {object} data - { date }
 */
async function getMealConfig(data) {
  const { date } = data;

  if (!date) {
    return { success: false, error: '缺少日期参数' };
  }

  const result = await db.collection('mealConfig')
    .where({ date })
    .get();

  // 构建配置对象
  const config = {
    breakfast: { isClosed: false, reason: '' },
    lunch: { isClosed: false, reason: '' },
    dinner: { isClosed: false, reason: '' }
  };

  result.data.forEach(item => {
    if (config[item.mealType]) {
      config[item.mealType] = {
        isClosed: item.isClosed,
        reason: item.reason || ''
      };
    }
  });

  return { success: true, data: config };
}

/**
 * 批量获取多个日期的餐次配置
 * @param {object} data - { dates: string[] }
 */
async function getMealConfigBatch(data) {
  const { dates } = data;

  if (!dates || !Array.isArray(dates) || dates.length === 0) {
    return { success: false, error: '缺少日期参数' };
  }

  const _ = db.command;
  const result = await db.collection('mealConfig')
    .where({
      date: _.in(dates)
    })
    .get();

  // 按日期组织配置
  const configMap = {};
  dates.forEach(date => {
    configMap[date] = {
      breakfast: { isClosed: false, reason: '' },
      lunch: { isClosed: false, reason: '' },
      dinner: { isClosed: false, reason: '' }
    };
  });

  result.data.forEach(item => {
    if (configMap[item.date] && configMap[item.date][item.mealType]) {
      configMap[item.date][item.mealType] = {
        isClosed: item.isClosed,
        reason: item.reason || ''
      };
    }
  });

  return { success: true, data: configMap };
}

/**
 * 获取指定日期范围内所有关闭的餐次
 * @param {object} data - { startDate, endDate }
 */
async function getClosedMeals(data) {
  const { startDate, endDate } = data;

  const _ = db.command;
  const query = { isClosed: true };

  if (startDate && endDate) {
    query.date = _.gte(startDate).and(_.lte(endDate));
  } else if (startDate) {
    query.date = _.gte(startDate);
  }

  const result = await db.collection('mealConfig')
    .where(query)
    .orderBy('date', 'asc')
    .get();

  return { success: true, data: result.data };
}

/**
 * 获取受影响的订单（关闭餐次时已有的预约）
 * @param {object} data - { date, mealType }
 */
async function getAffectedOrders(data) {
  const { date, mealType } = data;

  if (!date || !mealType) {
    return { success: false, error: '缺少必要参数' };
  }

  const result = await db.collection('orders')
    .where({
      orderDate: date,
      mealType: mealType,
      status: 'confirmed'
    })
    .get();

  return {
    success: true,
    data: result.data,
    count: result.data.length
  };
}


/**
 * 批量设置餐次状态
 * @param {object} data - { dates: string[], isClosed: boolean, reason?: string }
 * @param {string} openid - 操作者openid
 */
async function batchSetStatus(data, openid) {
  const { dates, isClosed, reason } = data;

  if (!dates || !Array.isArray(dates) || dates.length === 0) {
    return { success: false, error: '缺少日期参数' };
  }

  const mealTypes = ['breakfast', 'lunch', 'dinner'];
  const _ = db.command;
  let successCount = 0;
  let errorCount = 0;

  // 分批处理，每批最多20个日期（避免超时）
  const batchSize = 20;
  for (let i = 0; i < dates.length; i += batchSize) {
    const batchDates = dates.slice(i, i + batchSize);
    
    for (const date of batchDates) {
      try {
        if (isClosed) {
          // 关闭：为每个餐次创建或更新配置
          for (const mealType of mealTypes) {
            const existing = await db.collection('mealConfig')
              .where({ date, mealType })
              .get();

            if (existing.data.length > 0) {
              await db.collection('mealConfig').doc(existing.data[0]._id).update({
                data: {
                  isClosed: true,
                  reason: reason || '批量关闭',
                  closedBy: openid,
                  updateTime: new Date()
                }
              });
            } else {
              await db.collection('mealConfig').add({
                data: {
                  date,
                  mealType,
                  isClosed: true,
                  reason: reason || '批量关闭',
                  closedBy: openid,
                  createTime: new Date(),
                  updateTime: new Date()
                }
              });
            }
          }
        } else {
          // 开放：删除该日期所有关闭配置
          const existing = await db.collection('mealConfig')
            .where({ date })
            .get();
          
          for (const item of existing.data) {
            await db.collection('mealConfig').doc(item._id).remove();
          }
        }
        successCount++;
      } catch (err) {
        console.error(`处理日期 ${date} 失败:`, err);
        errorCount++;
      }
    }
  }

  return {
    success: true,
    data: {
      successCount,
      errorCount,
      total: dates.length
    }
  };
}

/**
 * 获取默认配置
 */
async function getDefaultConfig() {
  try {
    const result = await db.collection('systemConfig')
      .where({ type: 'mealDefault' })
      .get();

    if (result.data.length > 0) {
      return {
        success: true,
        data: {
          weekendClosed: result.data[0].weekendClosed || false,
          holidayClosed: result.data[0].holidayClosed || true
        }
      };
    }

    // 返回默认值
    return {
      success: true,
      data: {
        weekendClosed: false,
        holidayClosed: true
      }
    };
  } catch (err) {
    console.error('获取默认配置失败:', err);
    return { success: false, error: err.message };
  }
}

/**
 * 保存默认配置
 * @param {object} data - { weekendClosed: boolean, holidayClosed: boolean }
 * @param {string} openid - 操作者openid
 */
async function saveDefaultConfig(data, openid) {
  const { weekendClosed, holidayClosed } = data;

  try {
    const existing = await db.collection('systemConfig')
      .where({ type: 'mealDefault' })
      .get();

    if (existing.data.length > 0) {
      await db.collection('systemConfig').doc(existing.data[0]._id).update({
        data: {
          weekendClosed: !!weekendClosed,
          holidayClosed: !!holidayClosed,
          updatedBy: openid,
          updateTime: new Date()
        }
      });
    } else {
      await db.collection('systemConfig').add({
        data: {
          type: 'mealDefault',
          weekendClosed: !!weekendClosed,
          holidayClosed: !!holidayClosed,
          createdBy: openid,
          createTime: new Date(),
          updateTime: new Date()
        }
      });
    }

    return { success: true };
  } catch (err) {
    console.error('保存默认配置失败:', err);
    return { success: false, error: err.message };
  }
}
