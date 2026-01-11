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

  // 获取默认配置（周末/节假日默认关闭设置）
  let defaultConfig = { weekendClosed: false, holidayClosed: true };
  try {
    const defaultResult = await db.collection('systemConfig')
      .where({ type: 'mealDefault' })
      .get();
    console.log('查询systemConfig结果:', JSON.stringify(defaultResult.data));
    if (defaultResult.data.length > 0) {
      defaultConfig = {
        weekendClosed: defaultResult.data[0].weekendClosed === true,
        holidayClosed: defaultResult.data[0].holidayClosed !== false
      };
    }
  } catch (err) {
    console.log('获取默认配置失败:', err.message);
  }

  // 判断日期类型
  const dateType = getDateTypeForConfig(date);
  const isWeekend = dateType === 'weekend';
  const isHoliday = dateType === 'holiday';
  
  console.log(`getMealConfig: date=${date}, dateType=${dateType}, weekendClosed=${defaultConfig.weekendClosed}, holidayClosed=${defaultConfig.holidayClosed}`);
  
  // 根据默认配置判断是否默认关闭
  let defaultClosed = false;
  let defaultReason = '';
  
  if (isWeekend && defaultConfig.weekendClosed) {
    defaultClosed = true;
    defaultReason = '周末停餐';
  } else if (isHoliday && defaultConfig.holidayClosed) {
    defaultClosed = true;
    defaultReason = '节假日停餐';
  }
  
  console.log(`getMealConfig: defaultClosed=${defaultClosed}, defaultReason=${defaultReason}`);

  // 构建配置对象（应用默认配置）
  const config = {
    breakfast: { isClosed: defaultClosed, reason: defaultReason },
    lunch: { isClosed: defaultClosed, reason: defaultReason },
    dinner: { isClosed: defaultClosed, reason: defaultReason }
  };

  // 查询手动配置的记录
  const result = await db.collection('mealConfig')
    .where({ date })
    .get();

  // 手动配置会覆盖默认配置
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
  
  // 获取默认配置（周末/节假日默认关闭设置）
  let defaultConfig = { weekendClosed: false, holidayClosed: true };
  try {
    const defaultResult = await db.collection('systemConfig')
      .where({ type: 'mealDefault' })
      .get();
    if (defaultResult.data.length > 0) {
      defaultConfig = {
        weekendClosed: defaultResult.data[0].weekendClosed === true,
        holidayClosed: defaultResult.data[0].holidayClosed !== false // 默认为true
      };
    }
  } catch (err) {
    console.log('获取默认配置失败，使用默认值');
  }

  const result = await db.collection('mealConfig')
    .where({
      date: _.in(dates)
    })
    .get();

  // 按日期组织配置
  const configMap = {};
  dates.forEach(date => {
    // 判断日期类型（周末或节假日）
    const dateType = getDateTypeForConfig(date);
    const isWeekend = dateType === 'weekend';
    const isHoliday = dateType === 'holiday';
    
    // 根据默认配置判断是否默认关闭
    let defaultClosed = false;
    let defaultReason = '';
    
    if (isWeekend && defaultConfig.weekendClosed) {
      defaultClosed = true;
      defaultReason = '周末停餐';
    } else if (isHoliday && defaultConfig.holidayClosed) {
      defaultClosed = true;
      defaultReason = '节假日停餐';
    }
    
    configMap[date] = {
      breakfast: { isClosed: defaultClosed, reason: defaultReason },
      lunch: { isClosed: defaultClosed, reason: defaultReason },
      dinner: { isClosed: defaultClosed, reason: defaultReason }
    };
  });

  // 手动配置的记录会覆盖默认配置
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
 * 获取日期类型（用于配置判断）
 * @param {string} dateStr - 日期字符串 YYYY-MM-DD
 * @returns {string} 'workday' | 'weekend' | 'holiday'
 */
function getDateTypeForConfig(dateStr) {
  // 2025-2026年法定节假日
  const holidays = {
    // 2025年
    '2025-01-01': '元旦',
    '2025-01-28': '春节', '2025-01-29': '春节', '2025-01-30': '春节',
    '2025-01-31': '春节', '2025-02-01': '春节', '2025-02-02': '春节',
    '2025-02-03': '春节', '2025-02-04': '春节',
    '2025-04-04': '清明节', '2025-04-05': '清明节', '2025-04-06': '清明节',
    '2025-05-01': '劳动节', '2025-05-02': '劳动节', '2025-05-03': '劳动节',
    '2025-05-04': '劳动节', '2025-05-05': '劳动节',
    '2025-05-31': '端午节', '2025-06-01': '端午节', '2025-06-02': '端午节',
    '2025-10-01': '国庆节', '2025-10-02': '国庆节', '2025-10-03': '国庆节',
    '2025-10-04': '国庆节', '2025-10-05': '国庆节', '2025-10-06': '国庆节',
    '2025-10-07': '国庆节', '2025-10-08': '国庆节',
    '2025-10-06': '中秋节',
    // 2026年
    '2026-01-01': '元旦', '2026-01-02': '元旦', '2026-01-03': '元旦',
    '2026-02-16': '春节', '2026-02-17': '春节', '2026-02-18': '春节',
    '2026-02-19': '春节', '2026-02-20': '春节', '2026-02-21': '春节',
    '2026-02-22': '春节',
    '2026-04-05': '清明节', '2026-04-06': '清明节', '2026-04-07': '清明节',
    '2026-05-01': '劳动节', '2026-05-02': '劳动节', '2026-05-03': '劳动节',
    '2026-05-04': '劳动节', '2026-05-05': '劳动节',
    '2026-06-19': '端午节', '2026-06-20': '端午节', '2026-06-21': '端午节',
    '2026-09-25': '中秋节', '2026-09-26': '中秋节', '2026-09-27': '中秋节',
    '2026-10-01': '国庆节', '2026-10-02': '国庆节', '2026-10-03': '国庆节',
    '2026-10-04': '国庆节', '2026-10-05': '国庆节', '2026-10-06': '国庆节',
    '2026-10-07': '国庆节'
  };
  
  // 调休工作日（这些日期虽然是周末但要上班）
  const workdays = [
    // 2025年调休
    '2025-01-26', '2025-02-08',
    '2025-04-27',
    '2025-09-28', '2025-10-11',
    // 2026年调休
    '2026-02-14', '2026-02-15', '2026-02-28',
    '2026-09-27',
    '2026-10-10'
  ];
  
  // 检查是否是节假日
  if (holidays[dateStr]) {
    return 'holiday';
  }
  
  // 检查是否是调休工作日
  if (workdays.includes(dateStr)) {
    return 'workday';
  }
  
  // 检查是否是周末 - 使用字符串解析避免时区问题
  const parts = dateStr.split('-');
  const year = parseInt(parts[0], 10);
  const month = parseInt(parts[1], 10) - 1; // 月份从0开始
  const day = parseInt(parts[2], 10);
  const date = new Date(year, month, day);
  const dayOfWeek = date.getDay();
  
  console.log(`日期判断: ${dateStr}, dayOfWeek=${dayOfWeek}, isWeekend=${dayOfWeek === 0 || dayOfWeek === 6}`);
  
  if (dayOfWeek === 0 || dayOfWeek === 6) {
    return 'weekend';
  }
  
  return 'workday';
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
          weekendClosed: result.data[0].weekendClosed === true,
          holidayClosed: result.data[0].holidayClosed !== false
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
  
  console.log('saveDefaultConfig 收到参数:', JSON.stringify(data));

  try {
    const existing = await db.collection('systemConfig')
      .where({ type: 'mealDefault' })
      .get();
    
    console.log('查询现有配置:', JSON.stringify(existing.data));

    if (existing.data.length > 0) {
      await db.collection('systemConfig').doc(existing.data[0]._id).update({
        data: {
          weekendClosed: !!weekendClosed,
          holidayClosed: !!holidayClosed,
          updatedBy: openid,
          updateTime: new Date()
        }
      });
      console.log('更新配置成功');
    } else {
      const addResult = await db.collection('systemConfig').add({
        data: {
          type: 'mealDefault',
          weekendClosed: !!weekendClosed,
          holidayClosed: !!holidayClosed,
          createdBy: openid,
          createTime: new Date(),
          updateTime: new Date()
        }
      });
      console.log('新增配置成功:', addResult._id);
    }

    return { success: true };
  } catch (err) {
    console.error('保存默认配置失败:', err.message, err.stack);
    return { success: false, error: err.message };
  }
}
