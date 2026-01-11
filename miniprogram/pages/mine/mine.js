// pages/mine/mine.js
const app = getApp();

Page({
  data: {
    userInfo: null,
    orderStats: {
      total: 0,
      thisMonth: 0,
      thisWeek: 0
    },
    showLogin: false,
    loginForm: {
      employeeId: '',
      name: '',
      avatarUrl: ''
    },
    isFirstLogin: true,
    isChecking: false,  // 防止重复调用
    isLoading: false    // 加载状态
  },

  onLoad() {
    // 记录当前用户ID
    this._lastEmployeeId = app.globalData.userInfo?.employeeId || null;
    this.checkLoginStatus();
  },

  onShow() {
    // 检测用户是否切换
    const currentEmployeeId = app.globalData.userInfo?.employeeId || null;
    if (this._lastEmployeeId !== currentEmployeeId) {
      this._lastEmployeeId = currentEmployeeId;
      // 用户已切换，重置统计数据
      this.setData({ 
        orderStats: { total: 0, thisMonth: 0, thisWeek: 0 }
      });
    }
    
    // 每次进入页面都检查登录状态（确保isAdmin等字段同步）
    if (!this.data.isChecking) {
      this.checkLoginStatus();
    }
  },

  // 检查登录状态（带防重复调用）
  async checkLoginStatus() {
    // 防止重复调用
    if (this.data.isChecking) return;
    
    // 先用本地缓存快速显示（避免闪烁）
    const cachedUserInfo = app.globalData.userInfo;
    if (cachedUserInfo && cachedUserInfo.employeeId) {
      this.setData({ userInfo: cachedUserInfo, isFirstLogin: false });
      this.loadOrderStats();
    }

    this.setData({ isChecking: true });

    // 从服务器获取最新用户状态（确保isAdmin等字段同步）
    try {
      const res = await wx.cloud.callFunction({
        name: 'employeeManage',
        data: { action: 'getCurrentUser' }
      });
      
      if (res.result.success && res.result.data && res.result.data.employeeId) {
        // 服务器有用户数据，更新本地
        const existUser = res.result.data;
        const finalUserInfo = {
          nickName: existUser.name || existUser.nickName,
          name: existUser.name,
          employeeId: existUser.employeeId,
          department: existUser.department || '',
          avatarUrl: existUser.avatarUrl || '/images/avatar.png',
          isAdmin: existUser.isAdmin || false
        };
        
        app.saveUserInfo(finalUserInfo);
        this.setData({ 
          userInfo: finalUserInfo, 
          isFirstLogin: false,
          isChecking: false
        });
        this.loadOrderStats();
      } else {
        // 服务器没有用户数据
        // 如果本地也没有缓存，才显示未登录状态
        if (!cachedUserInfo || !cachedUserInfo.employeeId) {
          this.setData({ 
            userInfo: null,
            isChecking: false
          });
        } else {
          // 本地有缓存，保持登录状态（可能是网络问题）
          this.setData({ isChecking: false });
        }
      }
    } catch (err) {
      console.log('检查登录状态失败', err);
      // 网络错误时保留本地缓存，不清空登录状态
      this.setData({ isChecking: false });
    }
  },

  // 加载订单统计（只统计当前用户的订单）
  async loadOrderStats() {
    if (!this.data.userInfo || !this.data.userInfo.employeeId) {
      this.setData({ orderStats: { total: 0, thisMonth: 0, thisWeek: 0 } });
      return;
    }
    
    try {
      const db = wx.cloud.database();
      const _ = db.command;
      const employeeId = this.data.userInfo.employeeId;

      // 计算本月开始日期
      const now = new Date();
      const thisMonthStart = `${now.getFullYear()}-${(now.getMonth() + 1).toString().padStart(2, '0')}-01`;
      
      // 计算本周开始日期（周一）
      const dayOfWeek = now.getDay();
      const mondayOffset = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
      const monday = new Date(now);
      monday.setDate(now.getDate() + mondayOffset);
      const thisWeekStart = `${monday.getFullYear()}-${(monday.getMonth() + 1).toString().padStart(2, '0')}-${monday.getDate().toString().padStart(2, '0')}`;

      // 累计订单（只统计当前用户）
      const totalResult = await db.collection('orders')
        .where({ 
          status: 'confirmed',
          employeeId: employeeId
        })
        .count();

      // 本月订单（按订餐日期）
      const monthResult = await db.collection('orders')
        .where({
          status: 'confirmed',
          employeeId: employeeId,
          orderDate: _.gte(thisMonthStart)
        })
        .count();

      // 本周订单（按订餐日期）
      const weekResult = await db.collection('orders')
        .where({
          status: 'confirmed',
          employeeId: employeeId,
          orderDate: _.gte(thisWeekStart)
        })
        .count();

      this.setData({
        orderStats: {
          total: totalResult.total,
          thisMonth: monthResult.total,
          thisWeek: weekResult.total
        }
      });
    } catch (err) {
      console.error('加载订单统计失败', err);
    }
  },

  // 点击登录按钮
  async handleLogin() {
    // 通过云函数检查是否已绑定
    wx.showLoading({ title: '登录中...' });
    
    try {
      const res = await wx.cloud.callFunction({
        name: 'employeeManage',
        data: { action: 'getCurrentUser' }
      });
      
      if (res.result.success && res.result.data && res.result.data.employeeId) {
        // 已绑定过，直接登录
        const existUser = res.result.data;
        const finalUserInfo = {
          nickName: existUser.name || existUser.nickName,
          name: existUser.name,
          employeeId: existUser.employeeId,
          department: existUser.department || '',
          avatarUrl: existUser.avatarUrl || '/images/avatar.png',
          isAdmin: existUser.isAdmin || false
        };
        
        app.saveUserInfo(finalUserInfo);
        wx.hideLoading();
        wx.showToast({ title: '登录成功', icon: 'success' });
        
        this.setData({ userInfo: finalUserInfo, isFirstLogin: false });
        this.loadOrderStats();
      } else {
        // 未绑定，显示验证弹窗
        wx.hideLoading();
        this.setData({ showLogin: true, isFirstLogin: true });
      }
    } catch (err) {
      wx.hideLoading();
      // 出错时显示验证弹窗
      this.setData({ showLogin: true, isFirstLogin: true });
    }
  },

  // 隐藏登录弹窗
  hideLoginModal() {
    this.setData({ 
      showLogin: false,
      loginForm: { employeeId: '', name: '', avatarUrl: '' }
    });
  },

  // 登录时选择头像
  onChooseLoginAvatar(e) {
    const avatarUrl = e.detail.avatarUrl;
    this.setData({ 'loginForm.avatarUrl': avatarUrl });
  },

  // 输入工号
  onInputEmployeeId(e) {
    this.setData({ 'loginForm.employeeId': e.detail.value });
  },

  // 输入姓名
  onInputName(e) {
    this.setData({ 'loginForm.name': e.detail.value });
  },

  // 员工验证登录（首次）
  async handleEmployeeLogin() {
    const { employeeId, name } = this.data.loginForm;
    
    if (!employeeId.trim()) {
      wx.showToast({ title: '请输入工号', icon: 'none' });
      return;
    }
    if (!name.trim()) {
      wx.showToast({ title: '请输入姓名', icon: 'none' });
      return;
    }

    try {
      wx.showLoading({ title: '验证中...' });

      // 通过云函数绑定员工
      const res = await wx.cloud.callFunction({
        name: 'employeeManage',
        data: {
          action: 'bindEmployee',
          data: {
            employeeId: employeeId.trim(),
            name: name.trim(),
            avatarUrl: this.data.loginForm.avatarUrl
          }
        }
      });

      wx.hideLoading();

      if (!res.result.success) {
        wx.showToast({ title: res.result.error || '验证失败', icon: 'none' });
        return;
      }

      const userData = res.result.data;
      const finalUserInfo = {
        nickName: userData.name,
        name: userData.name,
        employeeId: userData.employeeId,
        department: userData.department || '',
        avatarUrl: userData.avatarUrl || '/images/avatar.png',
        isAdmin: userData.isAdmin || false
      };

      app.saveUserInfo(finalUserInfo);
      this.hideLoginModal();
      
      wx.showToast({ title: '验证成功', icon: 'success' });

      this.setData({ userInfo: finalUserInfo, isFirstLogin: false });
      this.loadOrderStats();

    } catch (err) {
      console.error('登录失败', err);
      wx.hideLoading();
      wx.showToast({ title: '登录失败，请重试', icon: 'none' });
    }
  },

  // 选择头像
  async onChooseAvatar(e) {
    const avatarUrl = e.detail.avatarUrl;
    if (!this.data.userInfo) return;
    
    try {
      // 通过云函数更新头像
      const res = await wx.cloud.callFunction({
        name: 'employeeManage',
        data: { 
          action: 'updateAvatar',
          data: { avatarUrl }
        }
      });
      
      if (res.result.success) {
        const newUserInfo = { ...this.data.userInfo, avatarUrl };
        app.saveUserInfo(newUserInfo);
        this.setData({ userInfo: newUserInfo });
        wx.showToast({ title: '头像已更新', icon: 'success' });
      } else {
        wx.showToast({ title: '更新失败', icon: 'none' });
      }
    } catch (err) {
      console.error('更新头像失败', err);
      wx.showToast({ title: '更新失败', icon: 'none' });
    }
  },

  // 刷新用户信息（从员工表同步）
  async refreshUserInfo() {
    wx.showLoading({ title: '同步中...' });
    
    try {
      const res = await wx.cloud.callFunction({
        name: 'employeeManage',
        data: { action: 'refreshUserInfo' }
      });
      
      wx.hideLoading();
      
      if (res.result.success) {
        const userData = res.result.data;
        const newUserInfo = {
          nickName: userData.name,
          name: userData.name,
          employeeId: userData.employeeId,
          department: userData.department || '',
          avatarUrl: userData.avatarUrl || this.data.userInfo.avatarUrl || '/images/avatar.png',
          isAdmin: userData.isAdmin || false
        };
        
        app.saveUserInfo(newUserInfo);
        this.setData({ userInfo: newUserInfo });
        wx.showToast({ title: '已同步最新信息', icon: 'success' });
      } else {
        wx.showToast({ title: res.result.error || '同步失败', icon: 'none' });
      }
    } catch (err) {
      console.error('刷新用户信息失败', err);
      wx.hideLoading();
      wx.showToast({ title: '同步失败', icon: 'none' });
    }
  },

  // 退出登录
  async handleLogout() {
    const res = await wx.showModal({
      title: '退出登录',
      content: '退出后需要重新输入工号和姓名登录',
      confirmColor: '#e74c3c'
    });

    if (res.confirm) {
      wx.showLoading({ title: '退出中...' });
      
      try {
        // 清除服务器上的绑定记录
        await wx.cloud.callFunction({
          name: 'employeeManage',
          data: { action: 'unbindEmployee' }
        });
      } catch (err) {
        console.log('清除服务器绑定失败', err);
      }
      
      wx.hideLoading();
      
      this.setData({
        userInfo: null,
        orderStats: { total: 0, thisMonth: 0, thisWeek: 0 }
      });
      
      // 清除本地缓存
      app.saveUserInfo(null);

      wx.showToast({ title: '已退出', icon: 'success' });
    }
  },

  // 切换账号（显示登录弹窗）
  switchAccount() {
    this.setData({ 
      showLogin: true, 
      isFirstLogin: false,
      loginForm: { employeeId: '', name: '', avatarUrl: '' }
    });
  },

  // 跳转页面
  goToPage(e) {
    const url = e.currentTarget.dataset.url;
    if (!url) return;
    wx.navigateTo({ url });
  },

  // 关于我们
  showAbout() {
    wx.showModal({
      title: '关于我们',
      content: '机关食堂预约点餐系统\n\n版本：1.0.0\n\n功能特点：\n· 便捷预约早/午/晚餐\n· 支持自动预约设置\n· 智能识别节假日\n· 实时查看订餐统计\n\n如有问题请联系管理员',
      showCancel: false,
      confirmColor: '#2c3e50'
    });
  }
});
