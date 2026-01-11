// 2025-2026年法定节假日数据
// 格式：日期 -> { name: 节日名称, type: 'holiday'休息 | 'workday'调休上班 }

// 2025年节假日
const holidays2025 = {
  // 元旦
  '2025-01-01': { name: '元旦', type: 'holiday' },
  
  // 春节
  '2025-01-28': { name: '春节', type: 'holiday' },
  '2025-01-29': { name: '春节', type: 'holiday' },
  '2025-01-30': { name: '春节', type: 'holiday' },
  '2025-01-31': { name: '春节', type: 'holiday' },
  '2025-02-01': { name: '春节', type: 'holiday' },
  '2025-02-02': { name: '春节', type: 'holiday' },
  '2025-02-03': { name: '春节', type: 'holiday' },
  '2025-02-04': { name: '春节', type: 'holiday' },
  '2025-01-26': { name: '春节调休', type: 'workday' },
  '2025-02-08': { name: '春节调休', type: 'workday' },
  
  // 清明节
  '2025-04-04': { name: '清明节', type: 'holiday' },
  '2025-04-05': { name: '清明节', type: 'holiday' },
  '2025-04-06': { name: '清明节', type: 'holiday' },
  
  // 劳动节
  '2025-05-01': { name: '劳动节', type: 'holiday' },
  '2025-05-02': { name: '劳动节', type: 'holiday' },
  '2025-05-03': { name: '劳动节', type: 'holiday' },
  '2025-05-04': { name: '劳动节', type: 'holiday' },
  '2025-05-05': { name: '劳动节', type: 'holiday' },
  '2025-04-27': { name: '劳动节调休', type: 'workday' },
  
  // 端午节
  '2025-05-31': { name: '端午节', type: 'holiday' },
  '2025-06-01': { name: '端午节', type: 'holiday' },
  '2025-06-02': { name: '端午节', type: 'holiday' },
  
  // 国庆节+中秋节
  '2025-10-01': { name: '国庆节', type: 'holiday' },
  '2025-10-02': { name: '国庆节', type: 'holiday' },
  '2025-10-03': { name: '国庆节', type: 'holiday' },
  '2025-10-04': { name: '中秋节', type: 'holiday' },
  '2025-10-05': { name: '国庆节', type: 'holiday' },
  '2025-10-06': { name: '国庆节', type: 'holiday' },
  '2025-10-07': { name: '国庆节', type: 'holiday' },
  '2025-10-08': { name: '国庆节', type: 'holiday' },
  '2025-09-28': { name: '国庆调休', type: 'workday' },
  '2025-10-11': { name: '国庆调休', type: 'workday' }
};

// 2026年节假日
const holidays2026 = {
  // 元旦
  '2026-01-01': { name: '元旦', type: 'holiday' },
  '2026-01-02': { name: '元旦', type: 'holiday' },
  '2026-01-03': { name: '元旦', type: 'holiday' },
  
  // 春节 (预估2月中旬)
  '2026-02-14': { name: '除夕', type: 'holiday' },
  '2026-02-15': { name: '春节', type: 'holiday' },
  '2026-02-16': { name: '春节', type: 'holiday' },
  '2026-02-17': { name: '春节', type: 'holiday' },
  '2026-02-18': { name: '春节', type: 'holiday' },
  '2026-02-19': { name: '春节', type: 'holiday' },
  '2026-02-20': { name: '春节', type: 'holiday' },
  '2026-02-07': { name: '春节调休', type: 'workday' }, // 调休上班
  '2026-02-21': { name: '春节调休', type: 'workday' }, // 调休上班
  
  // 清明节
  '2026-04-04': { name: '清明节', type: 'holiday' },
  '2026-04-05': { name: '清明节', type: 'holiday' },
  '2026-04-06': { name: '清明节', type: 'holiday' },
  
  // 劳动节
  '2026-05-01': { name: '劳动节', type: 'holiday' },
  '2026-05-02': { name: '劳动节', type: 'holiday' },
  '2026-05-03': { name: '劳动节', type: 'holiday' },
  '2026-05-04': { name: '劳动节', type: 'holiday' },
  '2026-05-05': { name: '劳动节', type: 'holiday' },
  
  // 端午节
  '2026-05-31': { name: '端午节', type: 'holiday' },
  '2026-06-01': { name: '端午节', type: 'holiday' },
  '2026-06-02': { name: '端午节', type: 'holiday' },
  
  // 中秋节
  '2026-09-27': { name: '中秋节', type: 'holiday' },
  '2026-09-28': { name: '中秋节', type: 'holiday' },
  '2026-09-29': { name: '中秋节', type: 'holiday' },
  
  // 国庆节
  '2026-10-01': { name: '国庆节', type: 'holiday' },
  '2026-10-02': { name: '国庆节', type: 'holiday' },
  '2026-10-03': { name: '国庆节', type: 'holiday' },
  '2026-10-04': { name: '国庆节', type: 'holiday' },
  '2026-10-05': { name: '国庆节', type: 'holiday' },
  '2026-10-06': { name: '国庆节', type: 'holiday' },
  '2026-10-07': { name: '国庆节', type: 'holiday' },
  '2026-10-10': { name: '国庆调休', type: 'workday' }, // 调休上班
};

// 合并所有年份的节假日数据
const allHolidays = { ...holidays2025, ...holidays2026 };

/**
 * 获取日期类型
 * @param {string} dateStr 日期字符串 YYYY-MM-DD
 * @returns {object} { type: 'workday'|'weekend'|'holiday', name: string }
 */
function getDateType(dateStr) {
  // 检查是否是法定节假日或调休
  if (allHolidays[dateStr]) {
    return allHolidays[dateStr];
  }
  
  // 检查是否是周末
  const date = new Date(dateStr);
  const day = date.getDay();
  if (day === 0 || day === 6) {
    return { type: 'weekend', name: '周末' };
  }
  
  return { type: 'workday', name: '工作日' };
}

/**
 * 判断是否应该自动预约
 * @param {string} dateStr 日期字符串
 * @param {boolean} skipHoliday 是否跳过节假日
 * @param {boolean} skipWeekend 是否跳过周末
 * @returns {boolean}
 */
function shouldAutoOrder(dateStr, skipHoliday = true, skipWeekend = true) {
  const dateType = getDateType(dateStr);
  
  // 调休日要上班，应该预约
  if (dateType.type === 'workday') {
    return true;
  }
  
  // 节假日
  if (dateType.type === 'holiday' && skipHoliday) {
    return false;
  }
  
  // 周末
  if (dateType.type === 'weekend' && skipWeekend) {
    return false;
  }
  
  return true;
}

module.exports = {
  holidays2025,
  holidays2026,
  allHolidays,
  getDateType,
  shouldAutoOrder
};
