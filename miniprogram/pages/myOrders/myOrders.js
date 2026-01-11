// pages/myOrders/myOrders.js
// 优化版：支持真正的数据库分页，按日期聚合显示
const app = getApp();

Page({
  data: {
    dateRange: 'week',
    dateRangeOptions: [
      { label: '近7天', value: 'week' },
      { label: '本月', value: 'month' },
      { label: '全部', value: 'all' }
    ],
    startDate: '',
    endDate: '',
    // 按日期聚合的订单
    dailyOrders: [],
    loading: false,
    loadingMore: false,
    loadError: false,
    // 时间维度统计
    stats: {
      totalOrders: 0,
      thisMonth: 0,
      thisWeek: 0
    },
    // 餐次维度统计
    mealStats: {
      breakfast: 0,
      lunch: 0,
      dinner: 0
    },
    // 分页参数
    pageSize: 20,
    currentPage: 0,
    hasMore: true,
    noData: false
  },

  onLoad() {
    this.initDefaultDates();
    // 记录当前用户ID，用于检测用户切换
    this._lastEmployeeId = app.globalData.userInfo?.employeeId || null;
  },

  onShow() {
    // 检测用户是否切换
    const currentEmployeeId = app.globalData.userInfo?.employeeId || null;
    const userChanged = app.checkUserChanged() || (this._lastEmployeeId !== currentEmployeeId);
    
    if (userChanged) {
      // 用户已切换，重置所有数据
      this._lastEmployeeId = currentEmployeeId;
      this.setData({
        dailyOrders: [],
        stats: { totalOrders: 0, thisMonth: 0, thisWeek: 0 },
        mealStats: { breakfast: 0, lunch: 0, dinner: 0 },
        currentPage: 0,
        hasMore: true,
        noData: false
      });
    }
    
    this.resetAndLoad();
  },

  // 下拉刷新
  onPullDownRefresh() {
    this.resetAndLoad().then(() => {
      wx.stopPullDownRefresh();
    });
  },

  // 触底加载更多
  onReachBottom() {
    if (this.data.hasMore && !this.data.loadingMore) {
      this.loadMoreOrders();
    }
  },

  // 重置并加载
  async resetAndLoad() {
    this.setData({
      dailyOrders: [],
      currentPage: 0,
      hasMore: true,
      noData: false,
      loadError: false
    });
    await this.loadOrders();
    await this.loadStats();  // 确保统计数据也加载完成
  },

  initDefaultDates() {
    const now = new Date();
    // 本周：从今天开始的7天内
    const weekEnd = new Date(now);
    weekEnd.setDate(now.getDate() + 6);

    this.setData({
      startDate: this.formatDate(now),
      endDate: this.formatDate(weekEnd)
    });
  },

  formatDate(date) {
    const y = date.getFullYear();
    const m = (date.getMonth() + 1).toString().padStart(2, '0');
    const d = date.getDate().toString().padStart(2, '0');
    return `${y}-${m}-${d}`;
  },

  switchDateRange(e) {
    const range = e.currentTarget.dataset.range;
    const now = new Date();
    let startDate, endDate;

    if (range === 'week') {
      // 本周：从今天开始的7天内（包含今天和未来6天）
      // 这样可以看到近期预约的订单
      startDate = this.formatDate(now);
      const weekEnd = new Date(now);
      weekEnd.setDate(now.getDate() + 6);
      endDate = this.formatDate(weekEnd);
    } else if (range === 'month') {
      startDate = `${now.getFullYear()}-${(now.getMonth() + 1).toString().padStart(2, '0')}-01`;
      const lastDay = new Date(now.getFullYear(), now.getMonth() + 1, 0);
      endDate = this.formatDate(lastDay);
    } else {
      // 全部：不限制日期
      startDate = '';
      endDate = '';
    }

    this.setData({ dateRange: range, startDate, endDate }, () => {
      this.resetAndLoad();
    });
  },

  // 加载订单（分页）
  async loadOrders() {
    if (this.data.loading) return;
    
    // 检查登录状态
    if (!app.globalData.userInfo || !app.globalData.userInfo.employeeId) {
      this.setData({ 
        loading: false, 
        noData: true,
        dailyOrders: []
      });
      return;
    }
    
    this.setData({ loading: true, loadError: false });

    try {
      const db = wx.cloud.database();
      const _ = db.command;
      const { startDate, endDate, pageSize, currentPage } = this.data;
      const userInfo = app.globalData.userInfo;

      // 构建查询条件 - 只查询当前用户的订单
      let whereCondition = { 
        status: 'confirmed',
        employeeId: userInfo.employeeId  // 按员工工号过滤
      };
      
      if (startDate && endDate) {
        whereCondition.orderDate = _.gte(startDate).and(_.lte(endDate));
      }

      // 分页查询
      const result = await db.collection('orders')
        .where(whereCondition)
        .orderBy('orderDate', 'desc')
        .orderBy('createTime', 'desc')
        .skip(currentPage * pageSize)
        .limit(pageSize)
        .get();

      const orders = result.data;
      
      // 判断是否还有更多
      const hasMore = orders.length === pageSize;
      const noData = currentPage === 0 && orders.length === 0;

      // 获取订单涉及的日期，查询餐次配置
      const dates = [...new Set(orders.map(o => o.orderDate))];
      let mealConfigMap = {};
      if (dates.length > 0) {
        mealConfigMap = await this.loadMealConfigs(dates);
      }

      // 按日期聚合，传入餐次配置
      const newDailyOrders = this.aggregateByDate(orders, mealConfigMap);
      
      // 合并到现有数据
      const existingOrders = this.data.dailyOrders;
      const mergedOrders = this.mergeOrders(existingOrders, newDailyOrders);

      this.setData({
        dailyOrders: mergedOrders,
        hasMore,
        noData,
        loading: false,
        currentPage: currentPage + 1
      });
    } catch (err) {
      console.error('加载订单失败', err);
      this.setData({ 
        loading: false, 
        loadError: true 
      });
    }
  },

  // 加载餐次配置（检查哪些餐次已关闭）
  async loadMealConfigs(dates) {
    try {
      const result = await wx.cloud.callFunction({
        name: 'mealConfigService',
        data: {
          action: 'getMealConfigBatch',
          data: { dates }
        }
      });
      if (result.result.success) {
        return result.result.data;
      }
    } catch (err) {
      console.error('加载餐次配置失败:', err);
    }
    return {};
  },

  // 加载更多
  async loadMoreOrders() {
    if (this.data.loadingMore || !this.data.hasMore) return;
    
    if (!app.globalData.userInfo || !app.globalData.userInfo.employeeId) {
      return;
    }
    
    this.setData({ loadingMore: true });

    try {
      const db = wx.cloud.database();
      const _ = db.command;
      const { startDate, endDate, pageSize, currentPage } = this.data;
      const userInfo = app.globalData.userInfo;

      // 只查询当前用户的订单
      let whereCondition = { 
        status: 'confirmed',
        employeeId: userInfo.employeeId
      };
      
      if (startDate && endDate) {
        whereCondition.orderDate = _.gte(startDate).and(_.lte(endDate));
      }

      const result = await db.collection('orders')
        .where(whereCondition)
        .orderBy('orderDate', 'desc')
        .orderBy('createTime', 'desc')
        .skip(currentPage * pageSize)
        .limit(pageSize)
        .get();

      const orders = result.data;
      const hasMore = orders.length === pageSize;

      // 获取订单涉及的日期，查询餐次配置
      const dates = [...new Set(orders.map(o => o.orderDate))];
      let mealConfigMap = {};
      if (dates.length > 0) {
        mealConfigMap = await this.loadMealConfigs(dates);
      }

      // 按日期聚合并合并
      const newDailyOrders = this.aggregateByDate(orders, mealConfigMap);
      const mergedOrders = this.mergeOrders(this.data.dailyOrders, newDailyOrders);

      this.setData({
        dailyOrders: mergedOrders,
        hasMore,
        loadingMore: false,
        currentPage: currentPage + 1
      });
    } catch (err) {
      console.error('加载更多失败', err);
      this.setData({ loadingMore: false });
      wx.showToast({ title: '加载失败，请重试', icon: 'none' });
    }
  },

  // 重试加载
  retryLoad() {
    this.loadOrders();
  },

  // 按日期聚合订单
  aggregateByDate(orders, mealConfigMap = {}) {
    const dateMap = {};
    const now = new Date();
    now.setHours(0, 0, 0, 0);
    const today = this.formatDate(now);
    
    const tomorrowDate = new Date(now);
    tomorrowDate.setDate(now.getDate() + 1);
    const tomorrow = this.formatDate(tomorrowDate);
    
    const yesterdayDate = new Date(now);
    yesterdayDate.setDate(now.getDate() - 1);
    const yesterday = this.formatDate(yesterdayDate);

    orders.forEach(order => {
      const date = order.orderDate;
      if (!dateMap[date]) {
        // 解析日期字符串，避免时区问题
        const parts = date.split('-');
        const d = new Date(parseInt(parts[0]), parseInt(parts[1]) - 1, parseInt(parts[2]));
        const weekdays = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
        const dateStr = `${d.getMonth() + 1}月${d.getDate()}日 ${weekdays[d.getDay()]}`;
        let displayDate;
        
        // 显示完整日期，同时标注今天/明天/昨天
        if (date === today) {
          displayDate = `${dateStr}（今天）`;
        } else if (date === tomorrow) {
          displayDate = `${dateStr}（明天）`;
        } else if (date === yesterday) {
          displayDate = `${dateStr}（昨天）`;
        } else {
          displayDate = dateStr;
        }

        // 获取该日期的餐次配置
        const dayConfig = mealConfigMap[date] || {};

        dateMap[date] = {
          date,
          displayDate,
          breakfast: null,
          lunch: null,
          dinner: null,
          // 餐次关闭状态
          breakfastClosed: dayConfig.breakfast?.isClosed || false,
          lunchClosed: dayConfig.lunch?.isClosed || false,
          dinnerClosed: dayConfig.dinner?.isClosed || false,
          breakfastClosedReason: dayConfig.breakfast?.reason || '',
          lunchClosedReason: dayConfig.lunch?.reason || '',
          dinnerClosedReason: dayConfig.dinner?.reason || '',
          isPast: date < today,
          unbooked: 3  // 初始未订数量
        };
      }
      // 标记订单对应的餐次是否已关闭
      const dayConfig = mealConfigMap[date] || {};
      order.mealClosed = dayConfig[order.mealType]?.isClosed || false;
      order.closedReason = dayConfig[order.mealType]?.reason || '';
      dateMap[date][order.mealType] = order;
    });

    // 计算每天的未订数量
    Object.values(dateMap).forEach(day => {
      let booked = 0;
      if (day.breakfast) booked++;
      if (day.lunch) booked++;
      if (day.dinner) booked++;
      day.unbooked = 3 - booked;
    });

    return Object.values(dateMap).sort((a, b) => b.date.localeCompare(a.date));
  },

  // 合并订单列表（避免重复）
  mergeOrders(existing, newOrders) {
    const dateMap = {};
    
    // 先添加现有的
    existing.forEach(item => {
      dateMap[item.date] = { ...item };
    });
    
    // 合并新的（新数据优先，确保displayDate等字段是最新的）
    newOrders.forEach(item => {
      if (dateMap[item.date]) {
        // 合并餐次，但使用新数据的displayDate等字段
        dateMap[item.date] = {
          ...dateMap[item.date],
          displayDate: item.displayDate,  // 使用新的displayDate
          isPast: item.isPast,
          unbooked: item.unbooked
        };
        if (item.breakfast) dateMap[item.date].breakfast = item.breakfast;
        if (item.lunch) dateMap[item.date].lunch = item.lunch;
        if (item.dinner) dateMap[item.date].dinner = item.dinner;
        
        // 重新计算未订数量
        let booked = 0;
        if (dateMap[item.date].breakfast) booked++;
        if (dateMap[item.date].lunch) booked++;
        if (dateMap[item.date].dinner) booked++;
        dateMap[item.date].unbooked = 3 - booked;
      } else {
        dateMap[item.date] = item;
      }
    });

    return Object.values(dateMap).sort((a, b) => b.date.localeCompare(a.date));
  },

  // 取消预约 = 直接删除记录
  async cancelMeal(e) {
    const { date, meal } = e.currentTarget.dataset;
    
    if (!app.globalData.userInfo || !app.globalData.userInfo.employeeId) {
      wx.showToast({ title: '请先登录', icon: 'none' });
      return;
    }
    
    const mealNames = { breakfast: '早餐', lunch: '午餐', dinner: '晚餐' };
    const res = await wx.showModal({
      title: '取消预约',
      content: `确定取消${date}的${mealNames[meal]}预约吗？`,
      confirmColor: '#e74c3c'
    });

    if (!res.confirm) return;

    try {
      wx.showLoading({ title: '取消中...' });
      const db = wx.cloud.database();
      const userInfo = app.globalData.userInfo;
      
      // 只能取消自己的订单
      const result = await db.collection('orders')
        .where({
          orderDate: date,
          mealType: meal,
          employeeId: userInfo.employeeId,  // 按员工工号过滤
          status: 'confirmed'
        })
        .get();

      if (result.data.length > 0) {
        await db.collection('orders').doc(result.data[0]._id).remove();
        wx.hideLoading();
        wx.showToast({ title: '已取消', icon: 'success' });
        // 等待一小段时间确保数据库同步完成，然后刷新数据和统计
        setTimeout(() => {
          this.resetAndLoad();
        }, 300);
      } else {
        wx.hideLoading();
        wx.showToast({ title: '未找到您的预约', icon: 'none' });
      }
    } catch (err) {
      wx.hideLoading();
      wx.showToast({ title: '取消失败', icon: 'none' });
    }
  },

  // 快速预约
  quickOrder(e) {
    const { date, meal } = e.currentTarget.dataset;
    wx.switchTab({ 
      url: '/pages/order/order',
      success: () => {
        app.globalData.quickOrderDate = date;
        app.globalData.quickOrderMeal = meal;
      }
    });
  },

  async loadStats() {
    if (!app.globalData.userInfo || !app.globalData.userInfo.employeeId) {
      this.setData({ 
        stats: { totalOrders: 0, thisMonth: 0, thisWeek: 0 },
        mealStats: { breakfast: 0, lunch: 0, dinner: 0 }
      });
      return;
    }
    
    try {
      const db = wx.cloud.database();
      const userInfo = app.globalData.userInfo;
      const _ = db.command;
      
      // 只统计当前用户的订单
      const baseQuery = { 
        status: 'confirmed',
        employeeId: userInfo.employeeId
      };

      // 累计订单
      const result = await db.collection('orders')
        .where(baseQuery)
        .count();
      const totalOrders = result.total;

      // 本月统计
      const now = new Date();
      const thisMonthStart = `${now.getFullYear()}-${(now.getMonth() + 1).toString().padStart(2, '0')}-01`;
      
      const monthResult = await db.collection('orders')
        .where({ 
          ...baseQuery,
          orderDate: _.gte(thisMonthStart)
        })
        .count();
      const thisMonth = monthResult.total;

      // 近7天统计（今天及未来6天）
      const weekStart = this.formatDate(now);
      const weekEndDate = new Date(now);
      weekEndDate.setDate(now.getDate() + 6);
      const weekEnd = this.formatDate(weekEndDate);
      
      const weekResult = await db.collection('orders')
        .where({ 
          ...baseQuery,
          orderDate: _.gte(weekStart).and(_.lte(weekEnd))
        })
        .count();
      const thisWeek = weekResult.total;

      // 餐次统计（近7天，与上面的 thisWeek 保持一致）
      const breakfastResult = await db.collection('orders')
        .where({ 
          ...baseQuery, 
          mealType: 'breakfast',
          orderDate: _.gte(weekStart).and(_.lte(weekEnd))
        })
        .count();
      
      const lunchResult = await db.collection('orders')
        .where({ 
          ...baseQuery, 
          mealType: 'lunch',
          orderDate: _.gte(weekStart).and(_.lte(weekEnd))
        })
        .count();
      
      const dinnerResult = await db.collection('orders')
        .where({ 
          ...baseQuery, 
          mealType: 'dinner',
          orderDate: _.gte(weekStart).and(_.lte(weekEnd))
        })
        .count();

      this.setData({ 
        stats: { totalOrders, thisMonth, thisWeek },
        mealStats: {
          breakfast: breakfastResult.total,
          lunch: lunchResult.total,
          dinner: dinnerResult.total
        }
      });
    } catch (err) {
      console.error('加载统计失败', err);
    }
  },

  goOrder() {
    wx.switchTab({ url: '/pages/order/order' });
  }
});
