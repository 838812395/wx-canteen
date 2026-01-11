/**
 * 缓存服务模块 - 测试版本
 * 与 miniprogram/utils/cache.js 保持同步
 */

const CACHE_PREFIX = 'canteen_cache_';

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

function get(key) {
  const cacheKey = CACHE_PREFIX + key;
  
  try {
    const cacheData = wx.getStorageSync(cacheKey);
    
    if (!cacheData) {
      return null;
    }
    
    if (cacheData.expireTime > 0 && Date.now() > cacheData.expireTime) {
      wx.removeStorageSync(cacheKey);
      return null;
    }
    
    return cacheData.data;
  } catch (err) {
    console.error('缓存读取失败:', key, err);
    return null;
  }
}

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

const CACHE_KEYS = {
  MENU_LIST: 'menuList',
  USER_INFO: 'userInfo',
  MEAL_CONFIG: 'mealConfig',
  PREDICTIONS: 'predictions',
  EMPLOYEES: 'employees'
};

const EXPIRE_TIMES = {
  SHORT: 5,
  MEDIUM: 30,
  LONG: 60,
  DAY: 1440,
  NEVER: 0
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
