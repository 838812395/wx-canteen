/**
 * 用量预测服务云函数
 * 功能：基于历史数据预测用餐人数
 */

const cloud = require('wx-server-sdk');

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();
const _ = db.command;

/**
 * 云函数入口
 */
exports.main = async (event, context) => {
  const { action, data } = event;

  switch (action) {
    case 'predictMealCount':
      return await predictMealCount(data);
    case 'predictNextDays':
      return await predictNextDays(data);
    case 'getHistoricalData':
      return await getHistoricalData(data);
    default:
      return { success: false, error: '未知操作' };
  }
};

/**
 * 预测指定日期的用餐人数
 * @param {object} data - { date }
 */
async function predictMealCount(data) {
  const { date } = data;

  if (!date) {
    return { success: false, error: '请提供预测日期' };
  }

  try {
    const targetDate = new Date(date);
    const dayOfWeek = targetDate.getDay();
    
    // 检查是否为节假日
    const isHoliday = await checkHoliday(date);
    
    // 获取过去4周同星期的历史数据
    const historicalDates = getHistoricalDates(date, dayOfWeek, 4);
    
    // 查询历史订单数据
    const historicalData = await queryHistoricalOrders(historicalDates);
    
    // 计算预测值
    const prediction = calculatePrediction(historicalData, isHoliday);
    
    return {
      success: true,
      data: {
        date,
        dayOfWeek,
        isHoliday,
        ...prediction
      }
    };
  } catch (err) {
    console.error('预测失败:', err);
    return { success: false, error: err.message || '预测失败' };
  }
}

/**
 * 批量预测未来N天
 * @param {object} data - { days }
 */
async function predictNextDays(data) {
  const { days = 3 } = data;

  try {
    const predictions = [];
    const today = new Date();
    
    for (let i = 1; i <= days; i++) {
      const targetDate = new Date(today);
      targetDate.setDate(today.getDate() + i);
      const dateStr = formatDate(targetDate);
      
      const result = await predictMealCount({ date: dateStr });
      if (result.success) {
        predictions.push(result.data);
      }
    }

    return {
      success: true,
      data: predictions
    };
  } catch (err) {
    console.error('批量预测失败:', err);
    return { success: false, error: err.message || '批量预测失败' };
  }
}


/**
 * 获取过去N周同星期的日期列表
 */
function getHistoricalDates(targetDate, dayOfWeek, weeks) {
  const dates = [];
  const target = new Date(targetDate);
  
  for (let i = 1; i <= weeks; i++) {
    const histDate = new Date(target);
    histDate.setDate(target.getDate() - (i * 7));
    dates.push(formatDate(histDate));
  }
  
  return dates;
}

/**
 * 查询历史订单数据
 */
async function queryHistoricalOrders(dates) {
  const result = await db.collection('orders')
    .where({
      orderDate: _.in(dates),
      status: 'confirmed'
    })
    .get();

  // 按日期和餐次分组统计
  const stats = {};
  dates.forEach(date => {
    stats[date] = { breakfast: 0, lunch: 0, dinner: 0 };
  });

  result.data.forEach(order => {
    if (stats[order.orderDate] && order.mealType) {
      stats[order.orderDate][order.mealType]++;
    }
  });

  return stats;
}

/**
 * 计算预测值
 */
function calculatePrediction(historicalData, isHoliday) {
  const dates = Object.keys(historicalData);
  const validDates = dates.filter(d => {
    const stats = historicalData[d];
    return stats.breakfast + stats.lunch + stats.dinner > 0;
  });

  // 数据质量评估
  let dataQuality = 'sufficient';
  if (validDates.length === 0) {
    dataQuality = 'insufficient';
  } else if (validDates.length < 2) {
    dataQuality = 'limited';
  }

  if (isHoliday && dataQuality !== 'insufficient') {
    dataQuality = 'holiday_limited';
  }

  // 如果数据不足，返回无法预测
  if (dataQuality === 'insufficient') {
    return {
      breakfast: { predicted: 0, confidence: 0, historicalData: [] },
      lunch: { predicted: 0, confidence: 0, historicalData: [] },
      dinner: { predicted: 0, confidence: 0, historicalData: [] },
      dataQuality
    };
  }

  // 计算各餐次预测
  const mealTypes = ['breakfast', 'lunch', 'dinner'];
  const predictions = {};

  mealTypes.forEach(mealType => {
    const values = validDates.map(d => historicalData[d][mealType]);
    const prediction = calculateWeightedPrediction(values);
    predictions[mealType] = prediction;
  });

  return {
    ...predictions,
    dataQuality
  };
}

/**
 * 计算加权平均预测值
 * 权重：最近一周权重最高，逐渐递减
 */
function calculateWeightedPrediction(values) {
  if (values.length === 0) {
    return { predicted: 0, confidence: 0, historicalData: [] };
  }

  // 权重：最近的数据权重更高
  const weights = values.map((_, i) => Math.pow(0.7, i));
  const totalWeight = weights.reduce((a, b) => a + b, 0);
  
  // 加权平均
  let weightedSum = 0;
  values.forEach((v, i) => {
    weightedSum += v * weights[i];
  });
  const predicted = Math.round(weightedSum / totalWeight);

  // 计算标准差和置信度
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  const variance = values.reduce((sum, v) => sum + Math.pow(v - mean, 2), 0) / values.length;
  const stdDev = Math.sqrt(variance);
  
  // 置信度：基于变异系数（CV）计算
  // CV越小，数据越稳定，置信度越高
  const cv = mean > 0 ? stdDev / mean : 1;
  const confidence = Math.max(0, Math.min(1, 1 - cv));

  return {
    predicted,
    confidence: Math.round(confidence * 100) / 100,
    historicalData: values,
    stdDev: Math.round(stdDev * 10) / 10,
    range: {
      min: Math.max(0, Math.round(predicted - 1.5 * stdDev)),
      max: Math.round(predicted + 1.5 * stdDev)
    }
  };
}

/**
 * 检查是否为节假日（简化版）
 */
async function checkHoliday(date) {
  // 简化实现：周末视为节假日
  const d = new Date(date);
  const day = d.getDay();
  return day === 0 || day === 6;
}

/**
 * 获取历史数据（用于图表展示）
 */
async function getHistoricalData(data) {
  const { days = 14 } = data;

  try {
    const dates = [];
    const today = new Date();
    
    for (let i = days - 1; i >= 0; i--) {
      const d = new Date(today);
      d.setDate(today.getDate() - i);
      dates.push(formatDate(d));
    }

    const result = await db.collection('orders')
      .where({
        orderDate: _.in(dates),
        status: 'confirmed'
      })
      .get();

    // 按日期统计
    const stats = {};
    dates.forEach(date => {
      stats[date] = { breakfast: 0, lunch: 0, dinner: 0, total: 0 };
    });

    result.data.forEach(order => {
      if (stats[order.orderDate] && order.mealType) {
        stats[order.orderDate][order.mealType]++;
        stats[order.orderDate].total++;
      }
    });

    return {
      success: true,
      data: dates.map(date => ({
        date,
        ...stats[date]
      }))
    };
  } catch (err) {
    console.error('获取历史数据失败:', err);
    return { success: false, error: err.message };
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
