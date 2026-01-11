// app.js
const theme = require('./theme')
const cache = require('./utils/cache')

App({
  onLaunch: function () {
    if (!wx.cloud) {
      console.error("请使用 2.2.3 或以上的基础库以使用云能力");
    } else {
      wx.cloud.init({
        env: "cloud1-0gpfw2iqebbbd61f",
        traceUser: true,
      });
    }

    this.globalData = {
      env: "cloud1-0gpfw2iqebbbd61f",
      userInfo: null,
      isAdmin: false,
      theme,
      // 用户变更标记，用于通知其他页面刷新数据
      userChanged: false,
      lastEmployeeId: null
    };

    // 检查用户信息
    this.checkUserInfo();
  },

  // 检查用户信息（使用缓存服务）
  checkUserInfo() {
    // 优先从缓存服务获取
    const cachedUserInfo = cache.get(cache.CACHE_KEYS.USER_INFO);
    if (cachedUserInfo) {
      this.globalData.userInfo = cachedUserInfo;
      this.globalData.isAdmin = cachedUserInfo.isAdmin || false;
      this.globalData.lastEmployeeId = cachedUserInfo.employeeId;
      return;
    }
    
    // 兼容旧版本：从原始存储获取并迁移到缓存服务
    const userInfo = wx.getStorageSync('userInfo');
    if (userInfo) {
      this.globalData.userInfo = userInfo;
      this.globalData.isAdmin = userInfo.isAdmin || false;
      this.globalData.lastEmployeeId = userInfo.employeeId;
      // 迁移到缓存服务（永不过期）
      cache.set(cache.CACHE_KEYS.USER_INFO, userInfo, cache.EXPIRE_TIMES.NEVER);
    }
  },

  // 保存用户信息（使用缓存服务）
  saveUserInfo(userInfo) {
    const oldEmployeeId = this.globalData.lastEmployeeId;
    const newEmployeeId = userInfo ? userInfo.employeeId : null;
    
    // 检测用户是否变更
    if (oldEmployeeId !== newEmployeeId) {
      this.globalData.userChanged = true;
    }
    
    this.globalData.userInfo = userInfo;
    this.globalData.isAdmin = userInfo ? (userInfo.isAdmin || false) : false;
    this.globalData.lastEmployeeId = newEmployeeId;
    
    if (userInfo) {
      // 使用缓存服务存储（永不过期，直到退出登录）
      cache.set(cache.CACHE_KEYS.USER_INFO, userInfo, cache.EXPIRE_TIMES.NEVER);
      // 保持旧版本兼容
      wx.setStorageSync('userInfo', userInfo);
    } else {
      // 退出登录时清除缓存
      cache.remove(cache.CACHE_KEYS.USER_INFO);
      wx.removeStorageSync('userInfo');
    }
  },

  // 检查并重置用户变更标记
  checkUserChanged() {
    if (this.globalData.userChanged) {
      this.globalData.userChanged = false;
      return true;
    }
    return false;
  },

  // 清除所有应用缓存（退出登录时调用）
  clearAllCache() {
    cache.clear();
  }
});
