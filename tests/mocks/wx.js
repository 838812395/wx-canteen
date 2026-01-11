/**
 * 微信小程序 wx API 模拟
 * 用于在 Node.js 环境中测试小程序代码
 */

// 模拟存储
const storage = new Map();

const wx = {
  // 同步设置存储
  setStorageSync(key, data) {
    storage.set(key, JSON.parse(JSON.stringify(data)));
  },

  // 同步获取存储
  getStorageSync(key) {
    const data = storage.get(key);
    return data ? JSON.parse(JSON.stringify(data)) : '';
  },

  // 同步删除存储
  removeStorageSync(key) {
    storage.delete(key);
  },

  // 获取存储信息
  getStorageInfoSync() {
    return {
      keys: Array.from(storage.keys()),
      currentSize: 0,
      limitSize: 10240
    };
  },

  // 清除所有存储
  clearStorageSync() {
    storage.clear();
  },

  // 用于测试：重置存储
  _resetStorage() {
    storage.clear();
  },

  // 用于测试：获取原始存储
  _getStorage() {
    return storage;
  }
};

// 设置全局 wx 对象
global.wx = wx;

module.exports = wx;
