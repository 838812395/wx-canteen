/**
 * 缓存服务属性测试
 * Property 5: 缓存生命周期正确性
 * Validates: Requirements 6.1, 6.2, 6.3, 6.4
 */

// 加载 wx 模拟
require('../mocks/wx');

// 加载缓存模块（需要复制一份到测试目录或使用相对路径）
const cache = require('./cache.module');

const fc = require('fast-check');

describe('缓存服务 - Property 5: 缓存生命周期正确性', () => {
  
  beforeEach(() => {
    // 每个测试前重置存储
    global.wx._resetStorage();
  });

  /**
   * Property 5.1: 在过期时间内，get操作应返回原始数据
   * For any 缓存数据项，在过期时间内 get 应返回原始数据
   */
  test('Property 5.1: 未过期缓存应返回原始数据', () => {
    fc.assert(
      fc.property(
        fc.string({ minLength: 1, maxLength: 50 }),  // key
        fc.jsonValue(),  // data (任意JSON值)
        fc.integer({ min: 1, max: 1440 }),  // expireMinutes
        (key, data, expireMinutes) => {
          // 设置缓存
          cache.set(key, data, expireMinutes);
          
          // 立即获取应该返回原始数据
          const retrieved = cache.get(key);
          
          // 验证数据相等
          expect(retrieved).toEqual(data);
        }
      ),
      { numRuns: 100 }
    );
  });

  /**
   * Property 5.2: 超过过期时间后，get操作应返回null
   * For any 缓存数据项，超过过期时间后 get 应返回 null
   */
  test('Property 5.2: 过期缓存应返回null', () => {
    // 模拟时间流逝
    const originalDateNow = Date.now;
    
    fc.assert(
      fc.property(
        fc.string({ minLength: 1, maxLength: 50 }),
        fc.jsonValue(),
        fc.integer({ min: 1, max: 60 }),  // expireMinutes
        (key, data, expireMinutes) => {
          // 恢复原始 Date.now
          Date.now = originalDateNow;
          
          // 设置缓存
          cache.set(key, data, expireMinutes);
          
          // 模拟时间流逝超过过期时间
          const futureTime = originalDateNow() + (expireMinutes + 1) * 60 * 1000;
          Date.now = () => futureTime;
          
          // 获取应该返回 null
          const retrieved = cache.get(key);
          
          // 恢复 Date.now
          Date.now = originalDateNow;
          
          expect(retrieved).toBeNull();
        }
      ),
      { numRuns: 100 }
    );
    
    // 确保恢复
    Date.now = originalDateNow;
  });

  /**
   * Property 5.3: remove操作后，get操作应返回null
   * For any 缓存数据项，remove 后 get 应返回 null
   */
  test('Property 5.3: 删除后缓存应返回null', () => {
    fc.assert(
      fc.property(
        fc.string({ minLength: 1, maxLength: 50 }),
        fc.jsonValue(),
        fc.integer({ min: 0, max: 1440 }),
        (key, data, expireMinutes) => {
          // 设置缓存
          cache.set(key, data, expireMinutes);
          
          // 验证缓存存在
          expect(cache.get(key)).toEqual(data);
          
          // 删除缓存
          cache.remove(key);
          
          // 验证缓存已删除
          expect(cache.get(key)).toBeNull();
        }
      ),
      { numRuns: 100 }
    );
  });

  /**
   * Property 5.4: 永不过期缓存（expireMinutes=0）应始终可用
   * For any 用户信息缓存（无过期时间），在退出登录前应始终可用
   */
  test('Property 5.4: 永不过期缓存应始终可用', () => {
    const originalDateNow = Date.now;
    
    fc.assert(
      fc.property(
        fc.string({ minLength: 1, maxLength: 50 }),
        fc.jsonValue(),
        fc.integer({ min: 1, max: 365 }),  // 模拟天数
        (key, data, days) => {
          // 恢复原始 Date.now
          Date.now = originalDateNow;
          
          // 设置永不过期的缓存
          cache.set(key, data, 0);  // 0 表示永不过期
          
          // 模拟很长时间后
          const futureTime = originalDateNow() + days * 24 * 60 * 60 * 1000;
          Date.now = () => futureTime;
          
          // 应该仍然可用
          const retrieved = cache.get(key);
          
          // 恢复 Date.now
          Date.now = originalDateNow;
          
          expect(retrieved).toEqual(data);
        }
      ),
      { numRuns: 100 }
    );
    
    Date.now = originalDateNow;
  });

  /**
   * Property 5.5: clear操作应清除所有应用缓存
   */
  test('Property 5.5: clear应清除所有缓存', () => {
    // 使用不会产生 -0 的数据生成器
    const safeJsonValue = fc.oneof(
      fc.string(),
      fc.boolean(),
      fc.integer(),
      fc.double().filter(n => !Object.is(n, -0)), // 过滤掉 -0
      fc.constant(null),
      fc.array(fc.string()),
      fc.dictionary(fc.string(), fc.string())
    );

    fc.assert(
      fc.property(
        fc.array(fc.string({ minLength: 1, maxLength: 20 }), { minLength: 1, maxLength: 10 }),
        fc.array(safeJsonValue, { minLength: 1, maxLength: 10 }),
        (keys, values) => {
          // 设置多个缓存
          const uniqueKeys = [...new Set(keys)];
          uniqueKeys.forEach((key, i) => {
            cache.set(key, values[i % values.length], 30);
          });
          
          // 验证缓存存在
          uniqueKeys.forEach((key, i) => {
            expect(cache.get(key)).toEqual(values[i % values.length]);
          });
          
          // 清除所有缓存
          cache.clear();
          
          // 验证所有缓存已清除
          uniqueKeys.forEach(key => {
            expect(cache.get(key)).toBeNull();
          });
        }
      ),
      { numRuns: 50 }
    );
  });

  /**
   * Property 5.6: has操作应正确反映缓存状态
   */
  test('Property 5.6: has应正确反映缓存存在状态', () => {
    fc.assert(
      fc.property(
        fc.string({ minLength: 1, maxLength: 50 }),
        fc.jsonValue(),
        (key, data) => {
          // 初始状态：缓存不存在
          expect(cache.has(key)).toBe(false);
          
          // 设置缓存后：缓存存在
          cache.set(key, data, 30);
          expect(cache.has(key)).toBe(true);
          
          // 删除后：缓存不存在
          cache.remove(key);
          expect(cache.has(key)).toBe(false);
        }
      ),
      { numRuns: 100 }
    );
  });
});

describe('缓存服务 - 边界条件测试', () => {
  
  beforeEach(() => {
    global.wx._resetStorage();
  });

  test('空字符串key应正常工作', () => {
    // 注意：实际使用中应避免空key，但模块应能处理
    cache.set('', 'test', 30);
    expect(cache.get('')).toBe('test');
  });

  test('null和undefined数据应正常存储', () => {
    cache.set('nullKey', null, 30);
    cache.set('undefinedKey', undefined, 30);
    
    expect(cache.get('nullKey')).toBeNull();
    // undefined 会被 JSON 序列化为 null 或丢失
  });

  test('复杂嵌套对象应正常存储', () => {
    const complexData = {
      users: [
        { id: 1, name: '张三', orders: [{ id: 'o1', items: ['a', 'b'] }] }
      ],
      meta: { total: 100, page: 1 }
    };
    
    cache.set('complex', complexData, 30);
    expect(cache.get('complex')).toEqual(complexData);
  });

  test('大数据量应正常处理', () => {
    const largeArray = Array.from({ length: 1000 }, (_, i) => ({
      id: i,
      name: `Item ${i}`,
      data: 'x'.repeat(100)
    }));
    
    cache.set('large', largeArray, 30);
    const retrieved = cache.get('large');
    
    expect(retrieved.length).toBe(1000);
    expect(retrieved[0].id).toBe(0);
    expect(retrieved[999].id).toBe(999);
  });
});
