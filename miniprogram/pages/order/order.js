// pages/order/order.js
const app = getApp();
const { getDateType } = require('../../utils/holiday');
const cache = require('../../utils/cache');

Page({
  data: {
    dateList: [],
    selectedDate: '',
    selectedDateInfo: null,
    meals: [
      { name: '早餐', value: 'breakfast', time: '07:00-09:00', icon: '🌅', ordered: false, isClosed: false, closeReason: '' },
      { name: '午餐', value: 'lunch', time: '11:30-13:00', icon: '🍜', ordered: false, isClosed: false, closeReason: '' },
      { name: '晚餐', value: 'dinner', time: '17:30-19:00', icon: '🌙', ordered: false, isClosed: false, closeReason: '' }
    ],
    autoOrderEnabled: false,
    canOrder: true, // 是否可以预约
    deadlineText: '', // 截止时间提示
    mealConfigCache: {} // 餐次配置缓存
  },

  onLoad() {
    this.initDateList();
    // 记录当前用户ID，用于检测用户切换
    this._lastEmployeeId = app.globalData.userInfo?.employeeId || null;
  },

  onShow() {
    // 检测用户是否切换
    const currentEmployeeId = app.globalData.userInfo?.employeeId || null;
    const userChanged = app.checkUserChanged() || (this._lastEmployeeId !== currentEmployeeId);
    
    if (userChanged) {
      // 用户已切换，重置订单状态
      this._lastEmployeeId = currentEmployeeId;
      const meals = this.data.meals.map(m => ({ ...m, ordered: false }));
      this.setData({ meals });
    }
    
    this.loadAutoOrderSettings();
    
    // 只有在 dateList 已初始化时才更新状态
    if (this.data.dateList.length > 0) {
      // 如果已有缓存配置，直接更新状态（不重新请求云函数）
      if (Object.keys(this.data.mealConfigCache).length > 0) {
        this.updateMealStatusAndCheckOrders();
      } else {
        // 没有缓存时才加载
        this.loadMealConfig(false);
      }
    }
  },

  // 下拉刷新
  onPullDownRefresh() {
    // 清除缓存强制刷新
    cache.remove(cache.CACHE_KEYS.MEAL_CONFIG);
    this.setData({ mealConfigCache: {} });
    // loadMealConfig 内部会调用 updateMealStatusAndCheckOrders
    this.loadMealConfig(true).then(() => {
      wx.stopPullDownRefresh();
    });
  },

  // 初始化日期列表（从明天开始，当天不可预约）
  initDateList() {
    const dateList = [];
    const today = new Date();

    // 从明天开始，显示14天（i从1开始，不包含今天）
    for (let i = 1; i <= 14; i++) {
      const date = new Date(today);
      date.setDate(today.getDate() + i);

      const year = date.getFullYear();
      const month = date.getMonth() + 1;
      const day = date.getDate();
      const weekdays = ['日', '一', '二', '三', '四', '五', '六'];
      const weekday = '周' + weekdays[date.getDay()];
      const dateStr = `${year}-${month.toString().padStart(2, '0')}-${day.toString().padStart(2, '0')}`;
      
      // 获取日期类型
      const dateType = getDateType(dateStr);

      dateList.push({
        date: dateStr,
        day: day + '日',
        weekday,
        isTomorrow: i === 1,  // 标记明天
        type: dateType.type, // workday, weekend, holiday
        typeName: dateType.name // 节日名称
      });
    }

    this.setData({
      dateList,
      selectedDate: dateList[0].date,
      selectedDateInfo: dateList[0]
    }, () => {
      this.checkCanOrder();
      // loadMealConfig 内部会调用 updateMealStatusAndCheckOrders
      this.loadMealConfig();
    });
  },

  // 选择日期
  selectDate(e) {
    const date = e.currentTarget.dataset.date;
    const dateInfo = this.data.dateList.find(d => d.date === date);
    this.setData({ 
      selectedDate: date,
      selectedDateInfo: dateInfo
    }, () => {
      this.checkCanOrder();
      // 先更新餐次关闭状态，再检查预约状态
      this.updateMealStatusAndCheckOrders();
    });
  },

  // 更新餐次状态并检查预约状态（合并处理，避免状态覆盖）
  async updateMealStatusAndCheckOrders() {
    const { selectedDate, mealConfigCache } = this.data;
    
    // 获取当前日期的配置，如果不存在则使用默认值（全部开放）
    const dateConfig = mealConfigCache[selectedDate] || {
      breakfast: { isClosed: false, reason: '' },
      lunch: { isClosed: false, reason: '' },
      dinner: { isClosed: false, reason: '' }
    };

    // 先获取预约状态
    let orderedMeals = [];
    if (app.globalData.userInfo) {
      try {
        const db = wx.cloud.database();
        const userInfo = app.globalData.userInfo;
        const result = await db.collection('orders')
          .where({
            orderDate: selectedDate,
            employeeId: userInfo.employeeId,
            status: 'confirmed'
          })
          .get();
        orderedMeals = result.data.map(o => o.mealType);
      } catch (err) {
        console.error('检查预约状态失败', err);
      }
    }

    // 同时更新关闭状态和预约状态
    const updatedMeals = this.data.meals.map(meal => {
      // 确保配置存在且有正确的结构
      const mealConfig = dateConfig[meal.value];
      const isClosed = mealConfig && mealConfig.isClosed === true;
      const closeReason = (mealConfig && mealConfig.reason) || '';
      
      return {
        ...meal,
        isClosed: isClosed,
        closeReason: closeReason,
        ordered: orderedMeals.includes(meal.value)
      };
    });

    this.setData({ meals: updatedMeals });
  },

  // 加载餐次配置
  async loadMealConfig(forceRefresh = false) {
    // 确保 dateList 已初始化
    if (this.data.dateList.length === 0) {
      console.log('dateList 未初始化，跳过加载餐次配置');
      return;
    }

    try {
      // 尝试从缓存获取（除非强制刷新）
      if (!forceRefresh) {
        const cachedConfig = cache.get(cache.CACHE_KEYS.MEAL_CONFIG);
        if (cachedConfig && Object.keys(cachedConfig).length > 0) {
          this.setData({ mealConfigCache: cachedConfig });
          // 同时更新关闭状态和预约状态
          this.updateMealStatusAndCheckOrders();
          return;
        }
      }

      // 获取未来14天的日期
      const dates = this.data.dateList.map(d => d.date);
      
      if (dates.length === 0) {
        console.log('没有日期需要查询');
        return;
      }
      
      // 调用云函数批量获取配置
      const result = await wx.cloud.callFunction({
        name: 'mealConfigService',
        data: {
          action: 'getMealConfigBatch',
          data: { dates }
        }
      });

      if (result.result.success) {
        const configData = result.result.data;
        // 缓存2分钟（缩短缓存时间，确保及时获取管理员的更改）
        cache.set(cache.CACHE_KEYS.MEAL_CONFIG, configData, 2);  // 2分钟
        this.setData({ mealConfigCache: configData });
        // 同时更新关闭状态和预约状态
        this.updateMealStatusAndCheckOrders();
      }
    } catch (err) {
      console.error('加载餐次配置失败', err);
      // 失败时不影响正常使用，但要确保状态正确
      this.updateMealStatusAndCheckOrders();
    }
  },

  // 更新餐次状态（包含关闭状态）- 仅在初始化时使用
  updateMealStatus() {
    const { selectedDate, mealConfigCache, meals } = this.data;
    const dateConfig = mealConfigCache[selectedDate] || {};

    const updatedMeals = meals.map(meal => {
      const config = dateConfig[meal.value] || { isClosed: false, reason: '' };
      return {
        ...meal,
        isClosed: config.isClosed,
        closeReason: config.reason
      };
    });

    this.setData({ meals: updatedMeals });
  },

  // 检查是否可以预约（截止时间判断）
  // 规则：只能预约明天及以后，明天的预约需在今天17:00前完成
  checkCanOrder() {
    const selectedDate = this.data.selectedDate;
    const now = new Date();
    const today = this.formatDateStr(now);
    const hour = now.getHours();

    // 计算选中日期与今天的天数差
    const selectedDateObj = new Date(selectedDate);
    const todayObj = new Date(today);
    const diffDays = Math.floor((selectedDateObj - todayObj) / (1000 * 60 * 60 * 24));

    // 今天或过去的日期不能预约
    if (diffDays <= 0) {
      this.setData({ 
        canOrder: false, 
        deadlineText: '当天无法预约，请选择明天或之后的日期' 
      });
      return;
    }

    if (diffDays === 1) {
      // 明天的订餐，需要在今天17:00前
      if (hour >= 17) {
        this.setData({ 
          canOrder: false, 
          deadlineText: '明天的订餐已截止（每天17:00前可预约次日）' 
        });
      } else {
        this.setData({ 
          canOrder: true, 
          deadlineText: `预约截止时间：今天 17:00` 
        });
      }
    } else {
      // 后天及更远的日期
      const deadlineDate = new Date(selectedDateObj);
      deadlineDate.setDate(deadlineDate.getDate() - 1);
      const deadlineDateStr = `${deadlineDate.getMonth() + 1}月${deadlineDate.getDate()}日`;
      this.setData({ 
        canOrder: true, 
        deadlineText: `预约截止时间：${deadlineDateStr} 17:00` 
      });
    }
  },

  formatDateStr(date) {
    const y = date.getFullYear();
    const m = (date.getMonth() + 1).toString().padStart(2, '0');
    const d = date.getDate().toString().padStart(2, '0');
    return `${y}-${m}-${d}`;
  },

  // 检查当天各餐次预约状态
  async checkOrderStatus() {
    if (!app.globalData.userInfo) {
      const meals = this.data.meals.map(m => ({ ...m, ordered: false }));
      this.setData({ meals });
      return;
    }

    try {
      const db = wx.cloud.database();
      // 只查询当前用户的订单（通过 employeeId 匹配）
      const userInfo = app.globalData.userInfo;
      const result = await db.collection('orders')
        .where({
          orderDate: this.data.selectedDate,
          employeeId: userInfo.employeeId,  // 按员工工号过滤
          status: 'confirmed'
        })
        .get();

      const orderedMeals = result.data.map(o => o.mealType);
      
      // 保留现有的 isClosed 状态，只更新 ordered 状态
      const meals = this.data.meals.map(m => ({
        ...m,
        ordered: orderedMeals.includes(m.value)
      }));

      this.setData({ meals });
    } catch (err) {
      console.error('检查预约状态失败', err);
    }
  },

  // 预约餐次
  async orderMeal(e) {
    const mealType = e.currentTarget.dataset.type;
    const meal = this.data.meals.find(m => m.value === mealType);

    if (!app.globalData.userInfo) {
      wx.showToast({ title: '请先登录', icon: 'none' });
      setTimeout(() => {
        wx.switchTab({ url: '/pages/mine/mine' });
      }, 1500);
      return;
    }

    if (!this.data.canOrder) {
      wx.showToast({ title: '已过预约截止时间', icon: 'none' });
      return;
    }

    // 检查餐次是否已关闭
    if (meal.isClosed) {
      wx.showToast({ title: meal.closeReason || '该餐次已关闭', icon: 'none' });
      return;
    }

    if (meal.ordered) {
      wx.showToast({ title: '已预约该餐次', icon: 'none' });
      return;
    }

    wx.showLoading({ title: '预约中...' });

    try {
      const db = wx.cloud.database();
      const userInfo = app.globalData.userInfo;
      
      await db.collection('orders').add({
        data: {
          orderNo: 'ORD' + Date.now(),
          orderDate: this.data.selectedDate,
          mealType: mealType,
          mealName: meal.name,
          userName: userInfo.name || userInfo.nickName || '未知',
          employeeId: userInfo.employeeId || '',
          department: userInfo.department || '',
          status: 'confirmed',
          createTime: new Date(),
          updateTime: new Date()
        }
      });

      wx.hideLoading();
      wx.showToast({ title: '预约成功', icon: 'success' });
      this.checkOrderStatus();
    } catch (err) {
      console.error('预约失败', err);
      wx.hideLoading();
      wx.showToast({ title: '预约失败', icon: 'none' });
    }
  },

  // 取消预约（直接删除记录）
  async cancelMeal(e) {
    const mealType = e.currentTarget.dataset.type;

    if (!app.globalData.userInfo) {
      wx.showToast({ title: '请先登录', icon: 'none' });
      return;
    }

    const res = await wx.showModal({
      title: '确认取消',
      content: '确定要取消这个预约吗？',
      confirmColor: '#e74c3c'
    });

    if (!res.confirm) return;

    wx.showLoading({ title: '取消中...' });

    try {
      const db = wx.cloud.database();
      const userInfo = app.globalData.userInfo;
      
      // 只查询当前用户的订单
      const result = await db.collection('orders')
        .where({
          orderDate: this.data.selectedDate,
          mealType: mealType,
          employeeId: userInfo.employeeId,  // 按员工工号过滤，只能取消自己的
          status: 'confirmed'
        })
        .get();

      if (result.data.length > 0) {
        // 直接删除记录
        await db.collection('orders').doc(result.data[0]._id).remove();
        wx.hideLoading();
        wx.showToast({ title: '已取消', icon: 'success' });
        this.checkOrderStatus();
      } else {
        wx.hideLoading();
        wx.showToast({ title: '未找到您的预约', icon: 'none' });
      }
    } catch (err) {
      console.error('取消失败', err);
      wx.hideLoading();
      wx.showToast({ title: '取消失败', icon: 'none' });
    }
  },

  // 加载自动预约设置
  async loadAutoOrderSettings() {
    if (!app.globalData.userInfo || !app.globalData.userInfo.employeeId) {
      this.setData({ autoOrderEnabled: false });
      return;
    }

    try {
      const db = wx.cloud.database();
      const employeeId = app.globalData.userInfo.employeeId;
      
      // 按 employeeId 查询（而非 _openid）
      const result = await db.collection('autoOrderSettings')
        .where({ employeeId: employeeId })
        .get();

      if (result.data.length > 0) {
        this.setData({ autoOrderEnabled: result.data[0].enabled });
      } else {
        this.setData({ autoOrderEnabled: false });
      }
    } catch (err) {
      console.log('自动预约设置未配置');
      this.setData({ autoOrderEnabled: false });
    }
  },

  // 打开自动预约设置
  openAutoOrderSettings() {
    if (!app.globalData.userInfo) {
      wx.showToast({ title: '请先登录', icon: 'none' });
      return;
    }
    wx.navigateTo({ url: '/pages/autoOrder/autoOrder' });
  }
});
