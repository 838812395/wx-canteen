/**
 * 缓存服务模块
 * 提供本地数据缓存管理，支持过期时间配置
 * 
 * 使用示例:
 * const cache = require('./utils/cache');
 * cache.set('menuList', data, 30); // 缓存30分钟
 * const data = cache.get('menuList'); // 获取缓存
 */

const CACHE_PREFIX = 'canteen_cache_';

/**
 * 设置缓存
 * @param {string} key - 缓存键
 * @param {any} data - 缓存数据
 * @param {number} expireMinutes - 过期时间（分钟），0或不传表示永不过期
 */
function set(key, data, expireMinutes = 0) {
  const cacheKey = CACHE_PREFIX + key;
  const cacheData = {
    data: data,
    createTime: Date.now(),
    expireTime: expireMinutes > 0 ? Date.now() + expireMinutes * 60 * 1000 : 0
  };
  
  try {
    wx.setStorageSync(cacheKey, cacheData);
    return true;
  } catch (err) {
    console.error('缓存写入失败:', key, err);
    return false;
  }
}

/**
 * 获取缓存
 * @param {string} key - 缓存键
 * @returns {any|null} 缓存数据，过期或不存在返回null
 */
function get(key) {
  const cacheKey = CACHE_PREFIX + key;
  
  try {
    const cacheData = wx.getStorageSync(cacheKey);
    
    if (!cacheData) {
      return null;
    }
    
    // 检查是否过期（expireTime为0表示永不过期）
    if (cacheData.expireTime > 0 && Date.now() > cacheData.expireTime) {
      // 缓存已过期，删除并返回null
      wx.removeStorageSync(cacheKey);
      return null;
    }
    
    return cacheData.data;
  } catch (err) {
    console.error('缓存读取失败:', key, err);
    return null;
  }
}

/**
 * 检查缓存是否存在且有效
 * @param {string} key - 缓存键
 * @returns {boolean} 是否存在有效缓存
 */
function has(key) {
  const cacheKey = CACHE_PREFIX + key;
  
  try {
    const cacheData = wx.getStorageSync(cacheKey);
    
    if (!cacheData || typeof cacheData !== 'object') {
      return false;
    }
    
    // 检查是否过期
    if (cacheData.expireTime > 0 && Date.now() > cacheData.expireTime) {
      wx.removeStorageSync(cacheKey);
      return false;
    }
    
    // 缓存存在且未过期
    return true;
  } catch (err) {
    return false;
  }
}

/**
 * 删除指定缓存
 * @param {string} key - 缓存键
 */
function remove(key) {
  const cacheKey = CACHE_PREFIX + key;
  
  try {
    wx.removeStorageSync(cacheKey);
    return true;
  } catch (err) {
    console.error('缓存删除失败:', key, err);
    return false;
  }
}

/**
 * 清除所有应用缓存（带前缀的）
 */
function clear() {
  try {
    const res = wx.getStorageInfoSync();
    const keys = res.keys || [];
    
    keys.forEach(key => {
      if (key.startsWith(CACHE_PREFIX)) {
        wx.removeStorageSync(key);
      }
    });
    
    return true;
  } catch (err) {
    console.error('清除缓存失败:', err);
    return false;
  }
}

/**
 * 获取缓存信息（调试用）
 * @param {string} key - 缓存键
 * @returns {object|null} 缓存元信息
 */
function getInfo(key) {
  const cacheKey = CACHE_PREFIX + key;
  
  try {
    const cacheData = wx.getStorageSync(cacheKey);
    
    if (!cacheData) {
      return null;
    }
    
    const now = Date.now();
    const isExpired = cacheData.expireTime > 0 && now > cacheData.expireTime;
    const remainingMs = cacheData.expireTime > 0 ? cacheData.expireTime - now : -1;
    
    return {
      exists: true,
      isExpired: isExpired,
      createTime: cacheData.createTime,
      expireTime: cacheData.expireTime,
      remainingMinutes: remainingMs > 0 ? Math.ceil(remainingMs / 60000) : (cacheData.expireTime === 0 ? '永不过期' : 0)
    };
  } catch (err) {
    return null;
  }
}

// 预定义的缓存键常量
const CACHE_KEYS = {
  MENU_LIST: 'menuList',           // 菜单列表
  USER_INFO: 'userInfo',           // 用户信息
  MEAL_CONFIG: 'mealConfig',       // 餐次配置
  PREDICTIONS: 'predictions',      // 预测数据
  EMPLOYEES: 'employees'           // 员工列表
};

// 预定义的过期时间（分钟）
const EXPIRE_TIMES = {
  SHORT: 5,      // 5分钟
  MEDIUM: 30,    // 30分钟
  LONG: 60,      // 1小时
  DAY: 1440,     // 1天
  NEVER: 0       // 永不过期
};

module.exports = {
  set,
  get,
  has,
  remove,
  clear,
  getInfo,
  CACHE_KEYS,
  EXPIRE_TIMES
};
