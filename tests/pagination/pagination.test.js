/**
 * 分页查询属性测试
 * Property 4: 分页查询正确性
 * Validates: Requirements 5.1, 5.2, 5.3
 */

const fc = require('fast-check');

// 模拟订单数据
function generateOrders(count) {
  const orders = [];
  const baseDate = new Date('2026-01-01');
  
  for (let i = 0; i < count; i++) {
    const date = new Date(baseDate);
    date.setDate(baseDate.getDate() + Math.floor(i / 3));
    const mealTypes = ['breakfast', 'lunch', 'dinner'];
    
    orders.push({
      _id: `order_${i}`,
      orderDate: formatDate(date),
      mealType: mealTypes[i % 3],
      status: 'confirmed',
      createTime: new Date(date.getTime() + i * 1000)
    });
  }
  
  return orders;
}

function formatDate(date) {
  const y = date.getFullYear();
  const m = (date.getMonth() + 1).toString().padStart(2, '0');
  const d = date.getDate().toString().padStart(2, '0');
  return `${y}-${m}-${d}`;
}

// 模拟分页查询服务
class PaginationService {
  constructor(allOrders) {
    this.allOrders = allOrders.sort((a, b) => {
      // 按日期降序，创建时间降序
      if (a.orderDate !== b.orderDate) {
        return b.orderDate.localeCompare(a.orderDate);
      }
      return b.createTime - a.createTime;
    });
  }

  /**
   * 分页查询
   * @param {number} page - 页码（从0开始）
   * @param {number} pageSize - 每页数量
   * @returns {{ data: Array, hasMore: boolean, total: number }}
   */
  query(page, pageSize) {
    const skip = page * pageSize;
    const data = this.allOrders.slice(skip, skip + pageSize);
    const hasMore = skip + pageSize < this.allOrders.length;
    
    return {
      data,
      hasMore,
      total: this.allOrders.length,
      page,
      pageSize
    };
  }

  /**
   * 获取所有数据（用于验证）
   */
  getAll() {
    return this.allOrders;
  }
}

describe('分页查询 - Property 4: 分页查询正确性', () => {

  /**
   * Property 4.1: 第1页返回最近N条记录
   * For any 订单列表，第1页应返回最近pageSize条记录
   */
  test('Property 4.1: 第1页应返回最近N条记录', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 100 }),  // 订单总数
        fc.integer({ min: 5, max: 20 }),   // 每页数量
        (totalOrders, pageSize) => {
          const orders = generateOrders(totalOrders);
          const service = new PaginationService(orders);
          
          // 查询第1页（page=0）
          const result = service.query(0, pageSize);
          
          // 验证返回数量
          const expectedCount = Math.min(pageSize, totalOrders);
          expect(result.data.length).toBe(expectedCount);
          
          // 验证是最近的记录（按日期降序）
          const allSorted = service.getAll();
          for (let i = 0; i < result.data.length; i++) {
            expect(result.data[i]._id).toBe(allSorted[i]._id);
          }
        }
      ),
      { numRuns: 100 }
    );
  });

  /**
   * Property 4.2: 第K页返回正确偏移量的数据
   * For any 订单列表，第K页应返回第(K-1)*N+1到K*N条记录
   */
  test('Property 4.2: 第K页应返回正确偏移量的数据', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 20, max: 100 }),  // 订单总数（确保有多页）
        fc.integer({ min: 5, max: 10 }),    // 每页数量
        fc.integer({ min: 0, max: 5 }),     // 页码
        (totalOrders, pageSize, page) => {
          const orders = generateOrders(totalOrders);
          const service = new PaginationService(orders);
          
          // 查询第K页
          const result = service.query(page, pageSize);
          
          // 计算期望的偏移量
          const expectedSkip = page * pageSize;
          const allSorted = service.getAll();
          
          // 如果偏移量超出总数，应返回空
          if (expectedSkip >= totalOrders) {
            expect(result.data.length).toBe(0);
          } else {
            // 验证数据正确
            const expectedCount = Math.min(pageSize, totalOrders - expectedSkip);
            expect(result.data.length).toBe(expectedCount);
            
            for (let i = 0; i < result.data.length; i++) {
              expect(result.data[i]._id).toBe(allSorted[expectedSkip + i]._id);
            }
          }
        }
      ),
      { numRuns: 100 }
    );
  });

  /**
   * Property 4.3: 最后一页正确标记hasMore
   * For any 订单列表，当剩余记录数<pageSize时，hasMore应为false
   */
  test('Property 4.3: 最后一页应正确标记hasMore为false', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 100 }),
        fc.integer({ min: 5, max: 20 }),
        (totalOrders, pageSize) => {
          const orders = generateOrders(totalOrders);
          const service = new PaginationService(orders);
          
          // 计算最后一页的页码
          const lastPage = Math.floor((totalOrders - 1) / pageSize);
          
          // 查询最后一页
          const result = service.query(lastPage, pageSize);
          
          // 验证hasMore为false
          expect(result.hasMore).toBe(false);
          
          // 验证返回的是剩余的记录
          const expectedCount = totalOrders - lastPage * pageSize;
          expect(result.data.length).toBe(expectedCount);
        }
      ),
      { numRuns: 100 }
    );
  });

  /**
   * Property 4.4: 所有分页结果合并等于完整列表
   * For any 订单列表，所有分页结果合并后应等于完整订单列表
   */
  test('Property 4.4: 所有分页结果合并应等于完整列表', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 50 }),
        fc.integer({ min: 3, max: 10 }),
        (totalOrders, pageSize) => {
          const orders = generateOrders(totalOrders);
          const service = new PaginationService(orders);
          
          // 收集所有分页结果
          const allResults = [];
          let page = 0;
          let hasMore = true;
          
          while (hasMore) {
            const result = service.query(page, pageSize);
            allResults.push(...result.data);
            hasMore = result.hasMore;
            page++;
            
            // 防止无限循环
            if (page > 100) break;
          }
          
          // 验证合并结果等于完整列表
          const allSorted = service.getAll();
          expect(allResults.length).toBe(allSorted.length);
          
          for (let i = 0; i < allResults.length; i++) {
            expect(allResults[i]._id).toBe(allSorted[i]._id);
          }
        }
      ),
      { numRuns: 50 }
    );
  });

  /**
   * Property 4.5: 空列表处理
   * For any 空订单列表，第1页应返回空数组且hasMore为false
   */
  test('Property 4.5: 空列表应返回空数组', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 5, max: 20 }),
        (pageSize) => {
          const service = new PaginationService([]);
          
          const result = service.query(0, pageSize);
          
          expect(result.data.length).toBe(0);
          expect(result.hasMore).toBe(false);
          expect(result.total).toBe(0);
        }
      ),
      { numRuns: 20 }
    );
  });
});

describe('分页查询 - 边界条件测试', () => {

  test('单条记录应正确处理', () => {
    const orders = generateOrders(1);
    const service = new PaginationService(orders);
    
    const result = service.query(0, 20);
    
    expect(result.data.length).toBe(1);
    expect(result.hasMore).toBe(false);
  });

  test('记录数等于pageSize应正确处理', () => {
    const pageSize = 10;
    const orders = generateOrders(pageSize);
    const service = new PaginationService(orders);
    
    const result = service.query(0, pageSize);
    
    expect(result.data.length).toBe(pageSize);
    expect(result.hasMore).toBe(false);
  });

  test('记录数等于pageSize+1应正确处理', () => {
    const pageSize = 10;
    const orders = generateOrders(pageSize + 1);
    const service = new PaginationService(orders);
    
    // 第1页
    const result1 = service.query(0, pageSize);
    expect(result1.data.length).toBe(pageSize);
    expect(result1.hasMore).toBe(true);
    
    // 第2页
    const result2 = service.query(1, pageSize);
    expect(result2.data.length).toBe(1);
    expect(result2.hasMore).toBe(false);
  });

  test('超出范围的页码应返回空数组', () => {
    const orders = generateOrders(10);
    const service = new PaginationService(orders);
    
    const result = service.query(100, 20);
    
    expect(result.data.length).toBe(0);
    expect(result.hasMore).toBe(false);
  });
});
