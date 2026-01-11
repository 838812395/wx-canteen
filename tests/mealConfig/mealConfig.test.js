/**
 * 餐次配置属性测试
 * Property 3: 餐次配置Round-Trip
 * Validates: Requirements 3.1, 3.2, 3.4
 */

const fc = require('fast-check');

// 模拟数据库存储
let mockDatabase = new Map();

// 模拟云函数逻辑（从云函数中提取核心逻辑）
const mealConfigService = {
  // 设置餐次状态
  async setMealStatus(date, mealType, isClosed, reason = '') {
    const key = `${date}_${mealType}`;
    
    if (!date || !mealType) {
      return { success: false, error: '缺少必要参数' };
    }
    
    if (!['breakfast', 'lunch', 'dinner'].includes(mealType)) {
      return { success: false, error: '无效的餐次类型' };
    }
    
    if (isClosed) {
      mockDatabase.set(key, {
        date,
        mealType,
        isClosed: true,
        reason: reason || '临时停餐',
        updateTime: new Date()
      });
    } else {
      mockDatabase.delete(key);
    }
    
    return { success: true };
  },
  
  // 获取餐次配置
  async getMealConfig(date) {
    if (!date) {
      return { success: false, error: '缺少日期参数' };
    }
    
    const config = {
      breakfast: { isClosed: false, reason: '' },
      lunch: { isClosed: false, reason: '' },
      dinner: { isClosed: false, reason: '' }
    };
    
    ['breakfast', 'lunch', 'dinner'].forEach(mealType => {
      const key = `${date}_${mealType}`;
      const data = mockDatabase.get(key);
      if (data && data.isClosed) {
        config[mealType] = {
          isClosed: true,
          reason: data.reason || ''
        };
      }
    });
    
    return { success: true, data: config };
  },
  
  // 重置数据库（测试用）
  _reset() {
    mockDatabase.clear();
  }
};

// 日期生成器
const dateArbitrary = fc.date({
  min: new Date('2026-01-01'),
  max: new Date('2026-12-31')
}).map(d => {
  const year = d.getFullYear();
  const month = (d.getMonth() + 1).toString().padStart(2, '0');
  const day = d.getDate().toString().padStart(2, '0');
  return `${year}-${month}-${day}`;
});

// 餐次类型生成器
const mealTypeArbitrary = fc.constantFrom('breakfast', 'lunch', 'dinner');

// 关闭原因生成器
const reasonArbitrary = fc.string({ minLength: 1, maxLength: 50 });

describe('餐次配置 - Property 3: 餐次配置Round-Trip', () => {
  
  beforeEach(() => {
    mealConfigService._reset();
  });

  /**
   * Property 3.1: 关闭操作后查询应返回关闭状态
   * For any 日期和餐次组合，执行关闭操作后查询应返回关闭状态
   */
  test('Property 3.1: 关闭操作后应返回关闭状态', async () => {
    await fc.assert(
      fc.asyncProperty(
        dateArbitrary,
        mealTypeArbitrary,
        reasonArbitrary,
        async (date, mealType, reason) => {
          // 执行关闭操作
          const closeResult = await mealConfigService.setMealStatus(date, mealType, true, reason);
          expect(closeResult.success).toBe(true);
          
          // 查询配置
          const configResult = await mealConfigService.getMealConfig(date);
          expect(configResult.success).toBe(true);
          
          // 验证关闭状态
          expect(configResult.data[mealType].isClosed).toBe(true);
          expect(configResult.data[mealType].reason).toBe(reason);
        }
      ),
      { numRuns: 100 }
    );
  });

  /**
   * Property 3.2: 开放操作后查询应返回开放状态
   * For any 日期和餐次组合，执行开放操作后查询应返回开放状态
   */
  test('Property 3.2: 开放操作后应返回开放状态', async () => {
    await fc.assert(
      fc.asyncProperty(
        dateArbitrary,
        mealTypeArbitrary,
        async (date, mealType) => {
          // 先关闭
          await mealConfigService.setMealStatus(date, mealType, true, '测试关闭');
          
          // 再开放
          const openResult = await mealConfigService.setMealStatus(date, mealType, false);
          expect(openResult.success).toBe(true);
          
          // 查询配置
          const configResult = await mealConfigService.getMealConfig(date);
          expect(configResult.success).toBe(true);
          
          // 验证开放状态
          expect(configResult.data[mealType].isClosed).toBe(false);
        }
      ),
      { numRuns: 100 }
    );
  });

  /**
   * Property 3.3: Round-Trip - 关闭→开放应恢复初始状态
   * For any 日期和餐次组合，关闭→开放的操作序列应使系统恢复到初始开放状态
   */
  test('Property 3.3: 关闭→开放应恢复初始状态', async () => {
    await fc.assert(
      fc.asyncProperty(
        dateArbitrary,
        mealTypeArbitrary,
        reasonArbitrary,
        async (date, mealType, reason) => {
          // 获取初始状态
          const initialConfig = await mealConfigService.getMealConfig(date);
          const initialState = initialConfig.data[mealType];
          
          // 关闭
          await mealConfigService.setMealStatus(date, mealType, true, reason);
          
          // 开放
          await mealConfigService.setMealStatus(date, mealType, false);
          
          // 获取最终状态
          const finalConfig = await mealConfigService.getMealConfig(date);
          const finalState = finalConfig.data[mealType];
          
          // 验证恢复到初始状态
          expect(finalState.isClosed).toBe(initialState.isClosed);
        }
      ),
      { numRuns: 100 }
    );
  });

  /**
   * Property 3.4: 多次关闭操作幂等性
   * For any 日期和餐次，多次关闭操作应该是幂等的（最后一次的reason生效）
   */
  test('Property 3.4: 多次关闭操作应保持幂等性', async () => {
    await fc.assert(
      fc.asyncProperty(
        dateArbitrary,
        mealTypeArbitrary,
        fc.array(reasonArbitrary, { minLength: 2, maxLength: 5 }),
        async (date, mealType, reasons) => {
          // 多次关闭
          for (const reason of reasons) {
            await mealConfigService.setMealStatus(date, mealType, true, reason);
          }
          
          // 查询配置
          const configResult = await mealConfigService.getMealConfig(date);
          
          // 验证状态为关闭，原因为最后一次的
          expect(configResult.data[mealType].isClosed).toBe(true);
          expect(configResult.data[mealType].reason).toBe(reasons[reasons.length - 1]);
        }
      ),
      { numRuns: 50 }
    );
  });

  /**
   * Property 3.5: 不同餐次独立性
   * For any 日期，关闭一个餐次不应影响其他餐次
   */
  test('Property 3.5: 不同餐次应相互独立', async () => {
    await fc.assert(
      fc.asyncProperty(
        dateArbitrary,
        mealTypeArbitrary,
        async (date, mealTypeToClose) => {
          // 每次迭代前重置数据库
          mealConfigService._reset();
          
          const allMealTypes = ['breakfast', 'lunch', 'dinner'];
          const otherMealTypes = allMealTypes.filter(m => m !== mealTypeToClose);
          
          // 关闭一个餐次
          await mealConfigService.setMealStatus(date, mealTypeToClose, true, '测试');
          
          // 查询配置
          const configResult = await mealConfigService.getMealConfig(date);
          
          // 验证被关闭的餐次
          expect(configResult.data[mealTypeToClose].isClosed).toBe(true);
          
          // 验证其他餐次不受影响
          otherMealTypes.forEach(mealType => {
            expect(configResult.data[mealType].isClosed).toBe(false);
          });
        }
      ),
      { numRuns: 100 }
    );
  });
});

describe('餐次配置 - 边界条件测试', () => {
  
  beforeEach(() => {
    mealConfigService._reset();
  });

  test('无效餐次类型应返回错误', async () => {
    const result = await mealConfigService.setMealStatus('2026-01-15', 'invalid', true);
    expect(result.success).toBe(false);
    expect(result.error).toBe('无效的餐次类型');
  });

  test('缺少日期参数应返回错误', async () => {
    const result = await mealConfigService.setMealStatus(null, 'lunch', true);
    expect(result.success).toBe(false);
  });

  test('缺少餐次参数应返回错误', async () => {
    const result = await mealConfigService.setMealStatus('2026-01-15', null, true);
    expect(result.success).toBe(false);
  });

  test('空原因应使用默认值', async () => {
    await mealConfigService.setMealStatus('2026-01-15', 'lunch', true, '');
    const config = await mealConfigService.getMealConfig('2026-01-15');
    expect(config.data.lunch.reason).toBe('临时停餐');
  });
});
