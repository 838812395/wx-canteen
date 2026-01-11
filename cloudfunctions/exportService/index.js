/**
 * Excel导出服务云函数
 * 功能：生成订餐统计报表并上传云存储
 */

const cloud = require('wx-server-sdk');
const XLSX = require('xlsx');

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();
const _ = db.command;

/**
 * 云函数入口
 */
exports.main = async (event, context) => {
  const { action, data } = event;

  switch (action) {
    case 'exportOrderReport':
      return await exportOrderReport(data);
    case 'getExportStatus':
      return await getExportStatus(data);
    default:
      return { success: false, error: '未知操作' };
  }
};

/**
 * 导出订餐统计报表
 * @param {object} data - { startDate, endDate, mealType? }
 */
async function exportOrderReport(data) {
  const { startDate, endDate, mealType } = data;

  if (!startDate || !endDate) {
    return { success: false, error: '请提供开始和结束日期' };
  }

  try {
    // 构建查询条件
    const query = {
      orderDate: _.gte(startDate).and(_.lte(endDate)),
      status: 'confirmed'
    };
    if (mealType) {
      query.mealType = mealType;
    }

    // 分批获取数据（每批1000条）
    const allOrders = [];
    const batchSize = 1000;
    let skip = 0;
    let hasMore = true;

    while (hasMore) {
      const result = await db.collection('orders')
        .where(query)
        .orderBy('orderDate', 'asc')
        .orderBy('mealType', 'asc')
        .skip(skip)
        .limit(batchSize)
        .get();

      allOrders.push(...result.data);
      skip += batchSize;
      hasMore = result.data.length === batchSize;

      // 安全限制：最多导出50000条
      if (allOrders.length >= 50000) {
        hasMore = false;
      }
    }

    if (allOrders.length === 0) {
      return { success: false, error: '该日期范围内没有订单数据' };
    }

    // 生成Excel文件
    const workbook = XLSX.utils.book_new();

    // 第一个工作表：每日统计汇总（厨师最关心的）
    const summaryData = generateSummary(allOrders, startDate, endDate);
    const summarySheet = XLSX.utils.json_to_sheet(summaryData);
    summarySheet['!cols'] = [
      { wch: 12 },  // 日期
      { wch: 8 },   // 早餐
      { wch: 8 },   // 午餐
      { wch: 8 },   // 晚餐
      { wch: 8 }    // 合计
    ];
    XLSX.utils.book_append_sheet(workbook, summarySheet, '每日统计');

    // 第二个工作表：按餐次分组的人员名单
    const mealListData = generateMealList(allOrders);
    const mealListSheet = XLSX.utils.json_to_sheet(mealListData);
    mealListSheet['!cols'] = [
      { wch: 12 },  // 日期
      { wch: 8 },   // 餐次
      { wch: 10 },  // 姓名
      { wch: 12 },  // 部门
      { wch: 12 }   // 工号
    ];
    XLSX.utils.book_append_sheet(workbook, mealListSheet, '用餐名单');

    // 第三个工作表：详细订单记录（备查）
    const detailData = allOrders.map((order, index) => ({
      '序号': index + 1,
      '日期': order.orderDate,
      '餐次': getMealName(order.mealType),
      '姓名': order.userName || '未知',
      '工号': order.employeeId || '',
      '部门': order.department || '',
      '预约时间': formatDateTime(order.createTime)
    }));
    const detailSheet = XLSX.utils.json_to_sheet(detailData);
    detailSheet['!cols'] = [
      { wch: 6 },   // 序号
      { wch: 12 },  // 日期
      { wch: 8 },   // 餐次
      { wch: 10 },  // 姓名
      { wch: 12 },  // 工号
      { wch: 15 },  // 部门
      { wch: 18 }   // 预约时间
    ];
    XLSX.utils.book_append_sheet(workbook, detailSheet, '详细记录');

    // 生成Buffer
    const buffer = XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' });

    // 上传到云存储
    const fileName = `exports/食堂订餐统计_${startDate}至${endDate}.xlsx`;
    const uploadResult = await cloud.uploadFile({
      cloudPath: fileName,
      fileContent: buffer
    });

    // 获取临时下载链接
    const urlResult = await cloud.getTempFileURL({
      fileList: [uploadResult.fileID]
    });

    const downloadUrl = urlResult.fileList[0].tempFileURL;

    // 返回更友好的文件名
    const displayFileName = `食堂订餐统计_${startDate}至${endDate}.xlsx`;

    return {
      success: true,
      data: {
        fileID: uploadResult.fileID,
        downloadUrl: downloadUrl,
        totalRecords: allOrders.length,
        fileName: displayFileName
      }
    };
  } catch (err) {
    console.error('导出失败:', err);
    return { success: false, error: err.message || '导出失败' };
  }
}


/**
 * 生成每日统计汇总
 */
function generateSummary(orders, startDate, endDate) {
  // 按日期分组统计
  const dailyStats = {};
  
  orders.forEach(order => {
    const date = order.orderDate;
    if (!dailyStats[date]) {
      dailyStats[date] = { breakfast: 0, lunch: 0, dinner: 0 };
    }
    if (order.mealType && dailyStats[date][order.mealType] !== undefined) {
      dailyStats[date][order.mealType]++;
    }
  });

  // 转换为数组格式
  const summaryData = Object.keys(dailyStats)
    .sort()
    .map(date => {
      const stats = dailyStats[date];
      return {
        '日期': date,
        '早餐': stats.breakfast,
        '午餐': stats.lunch,
        '晚餐': stats.dinner,
        '合计': stats.breakfast + stats.lunch + stats.dinner
      };
    });

  // 添加总计行
  const totals = { breakfast: 0, lunch: 0, dinner: 0 };
  orders.forEach(order => {
    if (order.mealType && totals[order.mealType] !== undefined) {
      totals[order.mealType]++;
    }
  });

  summaryData.push({
    '日期': '【总计】',
    '早餐': totals.breakfast,
    '午餐': totals.lunch,
    '晚餐': totals.dinner,
    '合计': totals.breakfast + totals.lunch + totals.dinner
  });

  return summaryData;
}

/**
 * 生成用餐名单（按日期和餐次分组）
 */
function generateMealList(orders) {
  // 按日期和餐次排序
  const sortedOrders = [...orders].sort((a, b) => {
    if (a.orderDate !== b.orderDate) {
      return a.orderDate.localeCompare(b.orderDate);
    }
    const mealOrder = { breakfast: 1, lunch: 2, dinner: 3 };
    return (mealOrder[a.mealType] || 9) - (mealOrder[b.mealType] || 9);
  });

  return sortedOrders.map(order => ({
    '日期': order.orderDate,
    '餐次': getMealName(order.mealType),
    '姓名': order.userName || '未知',
    '部门': order.department || '',
    '工号': order.employeeId || ''
  }));
}

/**
 * 获取餐次名称
 */
function getMealName(mealType) {
  const names = {
    breakfast: '早餐',
    lunch: '午餐',
    dinner: '晚餐'
  };
  return names[mealType] || mealType;
}

/**
 * 格式化日期时间
 */
function formatDateTime(date) {
  if (!date) return '';
  const d = new Date(date);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  const hour = String(d.getHours()).padStart(2, '0');
  const minute = String(d.getMinutes()).padStart(2, '0');
  return `${year}-${month}-${day} ${hour}:${minute}`;
}

/**
 * 获取导出状态（预留接口）
 */
async function getExportStatus(data) {
  const { taskId } = data;
  // 预留：用于大数据量异步导出时查询状态
  return { success: true, status: 'completed' };
}
