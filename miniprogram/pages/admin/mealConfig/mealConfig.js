// 餐次配置管理页面 - 增强版
const app = getApp();
const { getDateType } = require('../../../utils/holiday');

// 本地缓存
let configCache = {};
let currentRequestDate = '';

Page({
  data: {
    viewMode: 'list', // list 或 calendar
    dateList: [],
    selectedDate: '',
    selectedDateInfo: null,
    meals: [
      { name: '早餐', value: 'breakfast', icon: '🌅', isClosed: false, reason: '' },
      { name: '午餐', value: 'lunch', icon: '🍜', isClosed: false, reason: '' },
      { name: '晚餐', value: 'dinner', icon: '🌙', isClosed: false, reason: '' }
    ],
    // 弹窗状态
    showReasonModal: false,
    showBatchModal: false,
    currentMeal: null,
    closeReason: '',
    affectedCount: 0,
    // 日历相关
    calendarYear: 0,
    calendarMonth: 0,
    calendarDays: [],
    // 默认配置
    defaultConfig: {
      weekendClosed: false,
      holidayClosed: true
    },
    loading: false
  },

  onLoad() {
    configCache = {};
    currentRequestDate = '';
    this.loadDefaultConfig();
    this.checkPermission();
  },

  checkPermission() {
    const userInfo = app.globalData.userInfo;
    if (!userInfo) {
      setTimeout(() => {
        if (!app.globalData.userInfo?.isAdmin) {
          wx.showToast({ title: '无权限访问', icon: 'none' });
          setTimeout(() => wx.navigateBack({ fail: () => {} }), 1500);
          return;
        }
        this.initDateList();
        this.initCalendar();
      }, 500);
      return;
    }
    if (!userInfo.isAdmin) {
      wx.showToast({ title: '无权限访问', icon: 'none' });
      setTimeout(() => wx.navigateBack({ fail: () => {} }), 1500);
      return;
    }
    this.initDateList();
    this.initCalendar();
  },

  // 切换视图
  switchView(e) {
    const mode = e.currentTarget.dataset.mode;
    this.setData({ viewMode: mode });
    if (mode === 'calendar') {
      this.loadCalendarStatus();
    }
  },

  // 初始化日期列表
  initDateList() {
    const dateList = [];
    const today = new Date();

    for (let i = 1; i <= 14; i++) {
      const date = new Date(today);
      date.setDate(today.getDate() + i);
      const dateStr = this.formatDate(date);
      const dateType = getDateType(dateStr);

      dateList.push({
        date: dateStr,
        display: `${date.getMonth() + 1}月${date.getDate()}日`,
        weekday: '周' + ['日','一','二','三','四','五','六'][date.getDay()],
        isTomorrow: i === 1,
        type: dateType.type,
        typeName: dateType.name
      });
    }

    this.setData({
      dateList,
      selectedDate: dateList[0].date,
      selectedDateInfo: dateList[0]
    }, () => this.loadMealConfig());
  },

  // 初始化日历
  initCalendar() {
    const now = new Date();
    this.setData({
      calendarYear: now.getFullYear(),
      calendarMonth: now.getMonth() + 1
    }, () => this.generateCalendarDays());
  },

  // 生成日历天数
  generateCalendarDays() {
    const { calendarYear, calendarMonth } = this.data;
    const days = [];
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    
    const firstDay = new Date(calendarYear, calendarMonth - 1, 1);
    const lastDay = new Date(calendarYear, calendarMonth, 0);
    const startPadding = firstDay.getDay();
    
    // 上月填充
    const prevMonth = new Date(calendarYear, calendarMonth - 1, 0);
    for (let i = startPadding - 1; i >= 0; i--) {
      const d = prevMonth.getDate() - i;
      const date = new Date(calendarYear, calendarMonth - 2, d);
      days.push({
        date: this.formatDate(date),
        day: d,
        isCurrentMonth: false,
        isPast: date < today
      });
    }
    
    // 当月
    for (let d = 1; d <= lastDay.getDate(); d++) {
      const date = new Date(calendarYear, calendarMonth - 1, d);
      const dateStr = this.formatDate(date);
      const dateType = getDateType(dateStr);
      days.push({
        date: dateStr,
        day: d,
        isCurrentMonth: true,
        isToday: date.getTime() === today.getTime(),
        isPast: date < today,
        type: dateType.type,
        openCount: 0,
        closedCount: 0
      });
    }
    
    // 下月填充
    const remaining = 42 - days.length;
    for (let d = 1; d <= remaining; d++) {
      const date = new Date(calendarYear, calendarMonth, d);
      days.push({
        date: this.formatDate(date),
        day: d,
        isCurrentMonth: false,
        isPast: false
      });
    }
    
    this.setData({ calendarDays: days });
  },

  prevMonth() {
    let { calendarYear, calendarMonth } = this.data;
    calendarMonth--;
    if (calendarMonth < 1) {
      calendarMonth = 12;
      calendarYear--;
    }
    this.setData({ calendarYear, calendarMonth }, () => {
      this.generateCalendarDays();
      this.loadCalendarStatus();
    });
  },

  nextMonth() {
    let { calendarYear, calendarMonth } = this.data;
    calendarMonth++;
    if (calendarMonth > 12) {
      calendarMonth = 1;
      calendarYear++;
    }
    this.setData({ calendarYear, calendarMonth }, () => {
      this.generateCalendarDays();
      this.loadCalendarStatus();
    });
  },

  // 加载日历状态
  async loadCalendarStatus() {
    const dates = this.data.calendarDays
      .filter(d => d.isCurrentMonth && !d.isPast)
      .map(d => d.date);
    
    if (dates.length === 0) return;

    try {
      const result = await wx.cloud.callFunction({
        name: 'mealConfigService',
        data: { action: 'getMealConfigBatch', data: { dates } }
      });

      if (result.result.success) {
        const configData = result.result.data;
        const calendarDays = this.data.calendarDays.map(day => {
          if (!day.isCurrentMonth || day.isPast) return day;
          const config = configData[day.date] || {};
          let openCount = 0, closedCount = 0;
          ['breakfast', 'lunch', 'dinner'].forEach(meal => {
            if (config[meal]?.isClosed) closedCount++;
            else openCount++;
          });
          return { ...day, openCount, closedCount };
        });
        this.setData({ calendarDays });
      }
    } catch (err) {
      console.error('加载日历状态失败', err);
    }
  },

  selectCalendarDate(e) {
    const { date, selectable } = e.currentTarget.dataset;
    if (!selectable) return;
    
    const dateInfo = this.data.calendarDays.find(d => d.date === date);
    const dateType = getDateType(date);
    const d = new Date(date);
    
    this.setData({
      selectedDate: date,
      selectedDateInfo: {
        date,
        display: `${d.getMonth() + 1}月${d.getDate()}日`,
        weekday: '周' + ['日','一','二','三','四','五','六'][d.getDay()],
        type: dateType.type,
        typeName: dateType.name
      }
    }, () => this.loadMealConfig());
  },

  selectDate(e) {
    const date = e.currentTarget.dataset.date;
    if (date === this.data.selectedDate) return;
    const dateInfo = this.data.dateList.find(d => d.date === date);
    
    // 先显示加载状态，清空当前餐次状态
    const meals = this.data.meals.map(m => ({
      ...m,
      isClosed: false,
      reason: ''
    }));
    
    this.setData({ selectedDate: date, selectedDateInfo: dateInfo, meals, loading: true });
    this.loadMealConfig();
  },

  async loadMealConfig() {
    const requestDate = this.data.selectedDate;
    currentRequestDate = requestDate;
    this.setData({ loading: true });

    try {
      const result = await wx.cloud.callFunction({
        name: 'mealConfigService',
        data: { action: 'getMealConfig', data: { date: requestDate } }
      });

      if (currentRequestDate !== requestDate) return;

      if (result.result.success) {
        const config = result.result.data;
        configCache[requestDate] = config;
        const meals = this.data.meals.map(meal => ({
          ...meal,
          isClosed: config[meal.value]?.isClosed === true,
          reason: config[meal.value]?.reason || ''
        }));
        this.setData({ meals, loading: false });
      } else {
        this.setData({ loading: false });
      }
    } catch (err) {
      if (currentRequestDate !== requestDate) return;
      console.error('加载配置失败', err);
      this.setData({ loading: false });
    }
  },

  // 切换餐次状态
  async toggleMealStatus(e) {
    const mealValue = e.currentTarget.dataset.meal;
    const meal = this.data.meals.find(m => m.value === mealValue);
    const newStatus = e.detail.value;

    if (newStatus) {
      if (meal.isClosed) {
        await this.setMealStatus(mealValue, false, '');
      }
    } else {
      const meals = this.data.meals.map(m => 
        m.value === mealValue ? { ...m, isClosed: false } : m
      );
      this.setData({ meals });
      await this.checkAffectedOrders(mealValue);
      this.setData({
        showReasonModal: true,
        currentMeal: meal,
        closeReason: '临时停餐'
      });
    }
  },

  async checkAffectedOrders(mealType) {
    try {
      const result = await wx.cloud.callFunction({
        name: 'mealConfigService',
        data: {
          action: 'getAffectedOrders',
          data: { date: this.data.selectedDate, mealType }
        }
      });
      if (result.result.success) {
        this.setData({ affectedCount: result.result.count });
      }
    } catch (err) {
      console.error('检查订单失败', err);
    }
  },

  // 选择快捷模板
  selectTemplate(e) {
    const reason = e.currentTarget.dataset.reason;
    this.setData({ closeReason: reason });
  },

  onReasonInput(e) {
    this.setData({ closeReason: e.detail.value });
  },

  async confirmClose() {
    if (!this.data.closeReason.trim()) {
      wx.showToast({ title: '请输入关闭原因', icon: 'none' });
      return;
    }
    await this.setMealStatus(this.data.currentMeal.value, true, this.data.closeReason);
    this.setData({
      showReasonModal: false,
      currentMeal: null,
      closeReason: '',
      affectedCount: 0
    });
  },

  cancelClose() {
    this.loadMealConfig();
    this.setData({
      showReasonModal: false,
      currentMeal: null,
      closeReason: '',
      affectedCount: 0
    });
  },

  async setMealStatus(mealType, isClosed, reason) {
    wx.showLoading({ title: isClosed ? '关闭中...' : '开放中...' });

    try {
      const result = await wx.cloud.callFunction({
        name: 'mealConfigService',
        data: {
          action: 'setMealStatus',
          data: {
            date: this.data.selectedDate,
            mealType,
            isClosed,
            reason
          }
        }
      });

      wx.hideLoading();

      if (result.result.success) {
        const meals = this.data.meals.map(m => 
          m.value === mealType ? { ...m, isClosed, reason } : m
        );
        this.setData({ meals });
        
        if (!configCache[this.data.selectedDate]) {
          configCache[this.data.selectedDate] = {};
        }
        configCache[this.data.selectedDate][mealType] = { isClosed, reason };
        
        wx.showToast({ title: isClosed ? '已关闭' : '已开放', icon: 'success' });
      } else {
        wx.showToast({ title: result.result.error || '操作失败', icon: 'none' });
        this.loadMealConfig();
      }
    } catch (err) {
      wx.hideLoading();
      wx.showToast({ title: '操作失败', icon: 'none' });
      this.loadMealConfig();
    }
  },

  // 一键关闭当天所有餐次
  async closeAllMeals() {
    const res = await wx.showModal({
      title: '确认关闭',
      content: `确定关闭${this.data.selectedDateInfo.display}的所有餐次吗？`,
      confirmColor: '#e74c3c'
    });
    if (!res.confirm) return;

    wx.showLoading({ title: '关闭中...' });
    const reason = this.data.selectedDateInfo.type === 'holiday' 
      ? '节假日停餐' 
      : '周末停餐';

    try {
      for (const meal of ['breakfast', 'lunch', 'dinner']) {
        await wx.cloud.callFunction({
          name: 'mealConfigService',
          data: {
            action: 'setMealStatus',
            data: {
              date: this.data.selectedDate,
              mealType: meal,
              isClosed: true,
              reason
            }
          }
        });
      }
      wx.hideLoading();
      wx.showToast({ title: '已全部关闭', icon: 'success' });
      this.loadMealConfig();
    } catch (err) {
      wx.hideLoading();
      wx.showToast({ title: '操作失败', icon: 'none' });
    }
  },

  // 批量操作
  showBatchModal() {
    this.setData({ showBatchModal: true });
  },

  hideBatchModal() {
    this.setData({ showBatchModal: false });
  },

  async batchCloseWeekends() {
    this.hideBatchModal();
    await this.batchOperation('weekend', true, '周末停餐');
  },

  async batchCloseHolidays() {
    this.hideBatchModal();
    await this.batchOperation('holiday', true, '节假日停餐');
  },

  async batchOpenAll() {
    this.hideBatchModal();
    const res = await wx.showModal({
      title: '确认开放',
      content: '确定开放未来14天所有日期的全部餐次吗？'
    });
    if (!res.confirm) return;

    wx.showLoading({ title: '处理中...' });
    try {
      const dates = this.data.dateList.map(d => d.date);
      await wx.cloud.callFunction({
        name: 'mealConfigService',
        data: { action: 'batchSetStatus', data: { dates, isClosed: false } }
      });
      wx.hideLoading();
      wx.showToast({ title: '已全部开放', icon: 'success' });
      configCache = {};
      this.loadMealConfig();
    } catch (err) {
      wx.hideLoading();
      wx.showToast({ title: '操作失败', icon: 'none' });
    }
  },

  async batchOperation(type, isClosed, reason) {
    const dates = this.data.dateList
      .filter(d => d.type === type)
      .map(d => d.date);

    if (dates.length === 0) {
      wx.showToast({ title: `没有${type === 'weekend' ? '周末' : '节假日'}`, icon: 'none' });
      return;
    }

    const res = await wx.showModal({
      title: '确认操作',
      content: `确定关闭${dates.length}个${type === 'weekend' ? '周末' : '节假日'}的全部餐次吗？`,
      confirmColor: '#e74c3c'
    });
    if (!res.confirm) return;

    wx.showLoading({ title: '处理中...' });
    try {
      await wx.cloud.callFunction({
        name: 'mealConfigService',
        data: { action: 'batchSetStatus', data: { dates, isClosed, reason } }
      });
      wx.hideLoading();
      wx.showToast({ title: '操作成功', icon: 'success' });
      configCache = {};
      this.loadMealConfig();
    } catch (err) {
      wx.hideLoading();
      wx.showToast({ title: '操作失败', icon: 'none' });
    }
  },

  // 默认配置
  async loadDefaultConfig() {
    try {
      const result = await wx.cloud.callFunction({
        name: 'mealConfigService',
        data: { action: 'getDefaultConfig' }
      });
      if (result.result.success && result.result.data) {
        this.setData({ defaultConfig: result.result.data });
      }
    } catch (err) {
      console.log('加载默认配置失败');
    }
  },

  async toggleWeekendDefault(e) {
    const weekendClosed = e.detail.value;
    this.setData({ 'defaultConfig.weekendClosed': weekendClosed });
    await this.saveDefaultConfig();
  },

  async toggleHolidayDefault(e) {
    const holidayClosed = e.detail.value;
    this.setData({ 'defaultConfig.holidayClosed': holidayClosed });
    await this.saveDefaultConfig();
  },

  async saveDefaultConfig() {
    try {
      await wx.cloud.callFunction({
        name: 'mealConfigService',
        data: {
          action: 'saveDefaultConfig',
          data: this.data.defaultConfig
        }
      });
      // 清除本地缓存，强制重新加载
      configCache = {};
      wx.showToast({ title: '已保存', icon: 'success' });
      // 重新加载当前日期的配置
      this.loadMealConfig();
    } catch (err) {
      wx.showToast({ title: '保存失败', icon: 'none' });
    }
  },

  formatDate(date) {
    const y = date.getFullYear();
    const m = (date.getMonth() + 1).toString().padStart(2, '0');
    const d = date.getDate().toString().padStart(2, '0');
    return `${y}-${m}-${d}`;
  },

  preventMove() {
    return false;
  }
});
