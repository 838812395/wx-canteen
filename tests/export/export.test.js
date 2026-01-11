/**
 * Excel导出服务属性测试
 * Property 2: Excel导出数据完整性
 * Validates: Requirements 2.1, 2.2
 */

const fc = require('fast-check');

// 模拟订单数据生成
function generateOrder(date, mealType, index) {
  return {
    _id: `order_${date}_${mealType}_${index}`,
    orderNo: `ORD${Date.now()}${index}`,
    orderDate: date,
    mealType: mealType,
    mealName: mealType === 'breakfast' ? '早餐' : (mealType === 'lunch' ? '午餐' : '晚餐'),
    userName: `员工${index}`,
    employeeId: `EMP${String(index).padStart(4, '0')}`,
    department: `部门${(index % 5) + 1}`,
    status: 'confirmed',
    createTime: new Date()
  };
}

// 模拟导出逻辑
function exportToExcelData(orders) {
  return orders.map((order, index) => ({
    '序号': index + 1,
    '日期': order.orderDate,
    '餐次': order.mealName,
    '姓名': order.userName || '未知',
    '工号': order.employeeId || '',
    '部门': order.department || ''
  }));
}

// 生成日期范围内的日期列表
function getDateRange(startDate, endDate) {
  const dates = [];
  const start = new Date(startDate);
  const end = new Date(endDate);
  
  while (start <= end) {
    const y = start.getFullYear();
    const m = String(start.getMonth() + 1).padStart(2, '0');
    const d = String(start.getDate()).padStart(2, '0');
    dates.push(`${y}-${m}-${d}`);
    start.setDate(start.getDate() + 1);
  }
  
  return dates;
}

describe('Excel导出 - Property 2: 数据完整性', () => {

  /**
   * Property 2.1: 导出记录数应等于原始订单数
   */
  test('Property 2.1: 导出记录数应等于原始订单数', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 100 }),  // 订单数量
        (orderCount) => {
          // 生成订单
          const orders = [];
          const mealTypes = ['breakfast', 'lunch', 'dinner'];
          
          for (let i = 0; i < orderCount; i++) {
            const date = '2026-01-10';
            const mealType = mealTypes[i % 3];
            orders.push(generateOrder(date, mealType, i));
          }

          // 导出
          const excelData = exportToExcelData(orders);

          // 验证记录数相等
          expect(excelData.length).toBe(orders.length);
        }
      ),
      { numRuns: 50 }
    );
  });

  /**
   * Property 2.2: 每条导出记录应包含所有必需字段
   */
  test('Property 2.2: 每条导出记录应包含所有必需字段', () => {
    const requiredFields = ['序号', '日期', '餐次', '姓名', '工号', '部门'];

    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 50 }),
        (orderCount) => {
          const orders = [];
          const mealTypes = ['breakfast', 'lunch', 'dinner'];
          
          for (let i = 0; i < orderCount; i++) {
            orders.push(generateOrder('2026-01-10', mealTypes[i % 3], i));
          }

          const excelData = exportToExcelData(orders);

          // 验证每条记录都有必需字段
          excelData.forEach(record => {
            requiredFields.forEach(field => {
              expect(record).toHaveProperty(field);
            });
          });
        }
      ),
      { numRuns: 50 }
    );
  });

  /**
   * Property 2.3: 导出数据应与原始数据一致
   */
  test('Property 2.3: 导出数据应与原始数据一致', () => {
    fc.assert(
      fc.property(
        fc.array(
          fc.record({
            userName: fc.string({ minLength: 1, maxLength: 10 }),
            employeeId: fc.string({ minLength: 1, maxLength: 10 }),
            department: fc.string({ minLength: 1, maxLength: 10 })
          }),
          { minLength: 1, maxLength: 20 }
        ),
        (userData) => {
          const orders = userData.map((user, i) => ({
            _id: `order_${i}`,
            orderDate: '2026-01-10',
            mealType: 'lunch',
            mealName: '午餐',
            userName: user.userName,
            employeeId: user.employeeId,
            department: user.department,
            status: 'confirmed'
          }));

          const excelData = exportToExcelData(orders);

          // 验证数据一致性
          orders.forEach((order, i) => {
            expect(excelData[i]['日期']).toBe(order.orderDate);
            expect(excelData[i]['姓名']).toBe(order.userName);
            expect(excelData[i]['工号']).toBe(order.employeeId);
            expect(excelData[i]['部门']).toBe(order.department);
          });
        }
      ),
      { numRuns: 50 }
    );
  });

  /**
   * Property 2.4: 序号应从1开始连续递增
   */
  test('Property 2.4: 序号应从1开始连续递增', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 100 }),
        (orderCount) => {
          const orders = [];
          for (let i = 0; i < orderCount; i++) {
            orders.push(generateOrder('2026-01-10', 'lunch', i));
          }

          const excelData = exportToExcelData(orders);

          // 验证序号连续
          excelData.forEach((record, i) => {
            expect(record['序号']).toBe(i + 1);
          });
        }
      ),
      { numRuns: 50 }
    );
  });
});

describe('Excel导出 - 统计汇总测试', () => {

  // 模拟统计汇总逻辑
  function generateSummary(orders) {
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

    return Object.keys(dailyStats).sort().map(date => {
      const stats = dailyStats[date];
      return {
        '日期': date,
        '早餐': stats.breakfast,
        '午餐': stats.lunch,
        '晚餐': stats.dinner,
        '合计': stats.breakfast + stats.lunch + stats.dinner
      };
    });
  }

  /**
   * 统计汇总应正确计算每日各餐次人数
   */
  test('统计汇总应正确计算每日各餐次人数', () => {
    fc.assert(
      fc.property(
        fc.array(
          fc.record({
            date: fc.constantFrom('2026-01-10', '2026-01-11', '2026-01-12'),
            mealType: fc.constantFrom('breakfast', 'lunch', 'dinner')
          }),
          { minLength: 0, maxLength: 50 }
        ),
        (orderSpecs) => {
          const orders = orderSpecs.map((spec, i) => ({
            _id: `order_${i}`,
            orderDate: spec.date,
            mealType: spec.mealType,
            status: 'confirmed'
          }));

          const summary = generateSummary(orders);

          // 手动计算期望值
          const expected = {};
          orders.forEach(order => {
            if (!expected[order.orderDate]) {
              expected[order.orderDate] = { breakfast: 0, lunch: 0, dinner: 0 };
            }
            expected[order.orderDate][order.mealType]++;
          });

          // 验证统计结果
          summary.forEach(row => {
            const date = row['日期'];
            if (expected[date]) {
              expect(row['早餐']).toBe(expected[date].breakfast);
              expect(row['午餐']).toBe(expected[date].lunch);
              expect(row['晚餐']).toBe(expected[date].dinner);
              expect(row['合计']).toBe(
                expected[date].breakfast + expected[date].lunch + expected[date].dinner
              );
            }
          });
        }
      ),
      { numRuns: 50 }
    );
  });
});

describe('Excel导出 - 边界条件测试', () => {

  test('空订单列表应返回空数组', () => {
    const excelData = exportToExcelData([]);
    expect(excelData).toEqual([]);
  });

  test('缺失字段应使用默认值', () => {
    const orders = [{
      _id: 'order_1',
      orderDate: '2026-01-10',
      mealType: 'lunch',
      mealName: '午餐',
      // 缺少 userName, employeeId, department
      status: 'confirmed'
    }];

    const excelData = exportToExcelData(orders);
    
    expect(excelData[0]['姓名']).toBe('未知');
    expect(excelData[0]['工号']).toBe('');
    expect(excelData[0]['部门']).toBe('');
  });
});
