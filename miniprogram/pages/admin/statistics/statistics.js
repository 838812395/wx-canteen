// 订餐统计 - 厨师视角
const app = getApp();
const cache = require('../../../utils/cache');

// 自动刷新间隔（毫秒）
const AUTO_REFRESH_INTERVAL = 30000; // 30秒自动刷新一次

Page({
  data: {
    viewMode: 'day',  // day 或 week
    selectedDate: '',
    todayDate: '',
    tomorrowDate: '',
    afterTomorrowDate: '',
    displayDateText: '',
    loading: false,
    stats: {
      breakfast: 0,
      lunch: 0,
      dinner: 0
    },
    orderList: [],
    showDetail: false,
    detailMeal: '',
    detailMealName: '',
    detailList: [],
    detailCount: 0,
    // Excel导出相关
    showExportModal: false,
    exportStartDate: '',
    exportEndDate: '',
    exportMealType: '',
    exporting: false,
    // 预测相关
    showPrediction: false,
    predictions: [],
    loadingPrediction: false,
    // 周视图相关
    weekStartDate: '',
    weekTitle: '',
    weekData: [],
    weekTotal: { breakfast: 0, lunch: 0, dinner: 0, total: 0 },
    lastWeekTotal: { breakfast: 0, lunch: 0, dinner: 0, total: 0 },
    // 自动刷新相关
    lastRefreshTime: '',
    autoRefreshEnabled: true,
    countdownSeconds: 30
  },

  // 自动刷新定时器
  _autoRefreshTimer: null,
  // 倒计时定时器
  _countdownTimer: null,

  onLoad() {
    if (!app.globalData.userInfo?.isAdmin) {
      wx.showToast({ title: '无权限访问', icon: 'none' });
      setTimeout(() => wx.navigateBack(), 1500);
      return;
    }
    this.initDates();
  },

  onShow() {
    // 每次进入页面都刷新数据
    if (this.data.selectedDate) {
      this.loadStatistics();
    }
    // 启动自动刷新
    this.startAutoRefresh();
  },

  onHide() {
    this.stopAutoRefresh();
  },

  onUnload() {
    this.stopAutoRefresh();
  },

  // 下拉刷新
  onPullDownRefresh() {
    if (this.data.viewMode === 'day') {
      this.loadStatistics().then(() => {
        wx.stopPullDownRefresh();
      });
    } else {
      this.loadWeekData().then(() => {
        wx.stopPullDownRefresh();
      });
    }
  },

  // 启动自动刷新
  startAutoRefresh() {
    if (!this.data.autoRefreshEnabled) return;
    
    this.stopAutoRefresh();
    
    // 设置自动刷新定时器
    this._autoRefreshTimer = setInterval(() => {
      if (this.data.viewMode === 'day') {
        this.loadStatistics(true);
      } else {
        this.loadWeekData(true);
      }
    }, AUTO_REFRESH_INTERVAL);
    
    // 启动倒计时显示
    this.setData({ countdownSeconds: 30 });
    this._countdownTimer = setInterval(() => {
      let seconds = this.data.countdownSeconds - 1;
      if (seconds <= 0) seconds = 30;
      this.setData({ countdownSeconds: seconds });
    }, 1000);
  },

  // 停止自动刷新
  stopAutoRefresh() {
    if (this._autoRefreshTimer) {
      clearInterval(this._autoRefreshTimer);
      this._autoRefreshTimer = null;
    }
    if (this._countdownTimer) {
      clearInterval(this._countdownTimer);
      this._countdownTimer = null;
    }
  },

  // 切换自动刷新
  toggleAutoRefresh() {
    const enabled = !this.data.autoRefreshEnabled;
    this.setData({ autoRefreshEnabled: enabled });
    
    if (enabled) {
      this.startAutoRefresh();
      wx.showToast({ title: '已开启自动刷新', icon: 'success' });
    } else {
      this.stopAutoRefresh();
      wx.showToast({ title: '已关闭自动刷新', icon: 'none' });
    }
  },

  // 初始化日期
  initDates() {
    const today = new Date();
    const tomorrow = new Date(today);
    tomorrow.setDate(today.getDate() + 1);
    const afterTomorrow = new Date(today);
    afterTomorrow.setDate(today.getDate() + 2);

    const todayDate = this.formatDate(today);
    const tomorrowDate = this.formatDate(tomorrow);
    const afterTomorrowDate = this.formatDate(afterTomorrow);

    // 默认导出日期范围：本月
    const monthStart = new Date(today.getFullYear(), today.getMonth(), 1);
    const exportStartDate = this.formatDate(monthStart);
    const exportEndDate = todayDate;

    // 计算本周开始日期（周一）
    const day = today.getDay();
    const diff = day === 0 ? 6 : day - 1;
    const weekStart = new Date(today);
    weekStart.setDate(today.getDate() - diff);

    this.setData({
      todayDate,
      tomorrowDate,
      afterTomorrowDate,
      selectedDate: tomorrowDate, // 默认显示明天
      exportStartDate,
      exportEndDate,
      weekStartDate: this.formatDate(weekStart)
    }, () => {
      this.updateDisplayText();
      this.loadStatistics();
    });
  },

  formatDate(date) {
    const y = date.getFullYear();
    const m = (date.getMonth() + 1).toString().padStart(2, '0');
    const d = date.getDate().toString().padStart(2, '0');
    return `${y}-${m}-${d}`;
  },

  // 更新显示文字
  updateDisplayText() {
    const { selectedDate, todayDate, tomorrowDate, afterTomorrowDate } = this.data;
    const d = new Date(selectedDate);
    const weekdays = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
    
    let prefix = '';
    if (selectedDate === todayDate) prefix = '今天 ';
    else if (selectedDate === tomorrowDate) prefix = '明天 ';
    else if (selectedDate === afterTomorrowDate) prefix = '后天 ';

    const displayDateText = `${prefix}${d.getMonth() + 1}月${d.getDate()}日 ${weekdays[d.getDay()]}`;
    this.setData({ displayDateText });
  },

  // 快捷日期选择
  selectQuickDate(e) {
    const type = e.currentTarget.dataset.type;
    let date;
    if (type === 'today') date = this.data.todayDate;
    else if (type === 'tomorrow') date = this.data.tomorrowDate;
    else if (type === 'afterTomorrow') date = this.data.afterTomorrowDate;

    if (date) {
      this.setData({ selectedDate: date }, () => {
        this.updateDisplayText();
        this.loadStatistics();
      });
    }
  },

  // 日期选择器
  onDateChange(e) {
    this.setData({ selectedDate: e.detail.value }, () => {
      this.updateDisplayText();
      this.loadStatistics();
    });
  },

  // 加载统计（支持静默刷新）
  async loadStatistics(silent = false) {
    if (!silent) {
      this.setData({ loading: true });
    }

    try {
      const db = wx.cloud.database();
      const result = await db.collection('orders')
        .where({
          orderDate: this.data.selectedDate,
          status: 'confirmed'
        })
        .get();

      const orders = result.data;
      let breakfast = 0, lunch = 0, dinner = 0;

      orders.forEach(order => {
        if (order.mealType === 'breakfast') breakfast++;
        else if (order.mealType === 'lunch') lunch++;
        else if (order.mealType === 'dinner') dinner++;
      });

      // 更新最后刷新时间
      const now = new Date();
      const lastRefreshTime = `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}:${now.getSeconds().toString().padStart(2, '0')}`;

      this.setData({
        stats: { breakfast, lunch, dinner },
        orderList: orders,
        loading: false,
        lastRefreshTime
      });
    } catch (err) {
      console.error('加载失败', err);
      this.setData({ loading: false });
      if (!silent) {
        wx.showToast({ title: '加载失败', icon: 'none' });
      }
    }
  },

  // 刷新
  onRefresh() {
    if (this.data.viewMode === 'day') {
      this.loadStatistics();
    } else {
      this.loadWeekData();
    }
    wx.showToast({ title: '已刷新', icon: 'success' });
  },

  // 切换视图
  switchView(e) {
    const mode = e.currentTarget.dataset.mode;
    this.setData({ viewMode: mode });
    if (mode === 'week') {
      this.loadWeekData();
    }
  },

  // 上一周
  prevWeek() {
    const current = new Date(this.data.weekStartDate);
    current.setDate(current.getDate() - 7);
    this.setData({ weekStartDate: this.formatDate(current) }, () => {
      this.loadWeekData();
    });
  },

  // 下一周
  nextWeek() {
    const current = new Date(this.data.weekStartDate);
    current.setDate(current.getDate() + 7);
    this.setData({ weekStartDate: this.formatDate(current) }, () => {
      this.loadWeekData();
    });
  },

  // 加载周数据（支持静默刷新）
  async loadWeekData(silent = false) {
    const weekStart = new Date(this.data.weekStartDate);
    const weekEnd = new Date(weekStart);
    weekEnd.setDate(weekStart.getDate() + 6);

    // 上周日期
    const lastWeekStart = new Date(weekStart);
    lastWeekStart.setDate(weekStart.getDate() - 7);
    const lastWeekEnd = new Date(lastWeekStart);
    lastWeekEnd.setDate(lastWeekStart.getDate() + 6);

    // 更新标题
    const weekTitle = `${weekStart.getMonth() + 1}月${weekStart.getDate()}日 - ${weekEnd.getMonth() + 1}月${weekEnd.getDate()}日`;
    this.setData({ weekTitle });

    if (!silent) {
      wx.showLoading({ title: '加载中...' });
    }

    try {
      const db = wx.cloud.database();
      const _ = db.command;

      // 查询本周数据
      const result = await db.collection('orders')
        .where({
          orderDate: _.gte(this.formatDate(weekStart)).and(_.lte(this.formatDate(weekEnd))),
          status: 'confirmed'
        })
        .get();

      // 查询上周数据
      const lastWeekResult = await db.collection('orders')
        .where({
          orderDate: _.gte(this.formatDate(lastWeekStart)).and(_.lte(this.formatDate(lastWeekEnd))),
          status: 'confirmed'
        })
        .get();

      // 处理本周数据
      const weekData = [];
      const weekdays = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'];
      const todayStr = this.data.todayDate;
      let weekTotal = { breakfast: 0, lunch: 0, dinner: 0, total: 0 };

      for (let i = 0; i < 7; i++) {
        const d = new Date(weekStart);
        d.setDate(weekStart.getDate() + i);
        const dateStr = this.formatDate(d);
        
        const dayOrders = result.data.filter(o => o.orderDate === dateStr);
        const breakfast = dayOrders.filter(o => o.mealType === 'breakfast').length;
        const lunch = dayOrders.filter(o => o.mealType === 'lunch').length;
        const dinner = dayOrders.filter(o => o.mealType === 'dinner').length;
        const total = breakfast + lunch + dinner;

        weekData.push({
          date: dateStr,
          dateShort: `${d.getMonth() + 1}/${d.getDate()}`,
          weekday: weekdays[i],
          breakfast,
          lunch,
          dinner,
          total,
          isToday: dateStr === todayStr,
          isWeekend: i >= 5
        });

        weekTotal.breakfast += breakfast;
        weekTotal.lunch += lunch;
        weekTotal.dinner += dinner;
        weekTotal.total += total;
      }

      // 处理上周数据
      let lastWeekTotal = { breakfast: 0, lunch: 0, dinner: 0, total: 0 };
      lastWeekResult.data.forEach(order => {
        if (order.mealType === 'breakfast') lastWeekTotal.breakfast++;
        else if (order.mealType === 'lunch') lastWeekTotal.lunch++;
        else if (order.mealType === 'dinner') lastWeekTotal.dinner++;
        lastWeekTotal.total++;
      });

      // 更新最后刷新时间
      const now = new Date();
      const lastRefreshTime = `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}:${now.getSeconds().toString().padStart(2, '0')}`;

      this.setData({ weekData, weekTotal, lastWeekTotal, lastRefreshTime });
      
      if (!silent) {
        wx.hideLoading();
      }
    } catch (err) {
      console.error('加载周数据失败', err);
      if (!silent) {
        wx.hideLoading();
        wx.showToast({ title: '加载失败', icon: 'none' });
      }
    }
  },

  // 查看名单
  showMealDetail(e) {
    const meal = e.currentTarget.dataset.meal;
    const mealNames = { breakfast: '早餐', lunch: '午餐', dinner: '晚餐' };
    const detailList = this.data.orderList
      .filter(o => o.mealType === meal)
      .map(o => ({
        ...o,
        createTimeText: this.formatTime(o.createTime)
      }));

    this.setData({
      showDetail: true,
      detailMeal: meal,
      detailMealName: mealNames[meal],
      detailList,
      detailCount: detailList.length
    });
  },

  // 格式化时间
  formatTime(date) {
    if (!date) return '';
    const d = new Date(date);
    return `${d.getMonth() + 1}/${d.getDate()} ${d.getHours().toString().padStart(2, '0')}:${d.getMinutes().toString().padStart(2, '0')}`;
  },

  hideDetail() {
    this.setData({ showDetail: false });
  },

  // 导出（复制到剪贴板）
  exportData() {
    const { displayDateText, stats } = this.data;
    
    let text = `【${displayDateText}】订餐统计\n\n`;
    text += `🌅 早餐：${stats.breakfast} 人\n`;
    text += `🍜 午餐：${stats.lunch} 人\n`;
    text += `🌙 晚餐：${stats.dinner} 人`;

    wx.setClipboardData({
      data: text,
      success: () => wx.showToast({ title: '已复制', icon: 'success' })
    });
  },

  // 显示Excel导出弹窗
  showExportExcel() {
    this.setData({ showExportModal: true });
  },

  // 隐藏导出弹窗
  hideExportModal() {
    this.setData({ showExportModal: false });
  },

  // 导出开始日期变更
  onExportStartChange(e) {
    this.setData({ exportStartDate: e.detail.value });
  },

  // 导出结束日期变更
  onExportEndChange(e) {
    this.setData({ exportEndDate: e.detail.value });
  },

  // 导出餐次选择
  onExportMealChange(e) {
    const types = ['', 'breakfast', 'lunch', 'dinner'];
    this.setData({ exportMealType: types[e.detail.value] });
  },

  // 执行Excel导出
  async doExportExcel() {
    const { exportStartDate, exportEndDate, exportMealType } = this.data;

    if (!exportStartDate || !exportEndDate) {
      wx.showToast({ title: '请选择日期范围', icon: 'none' });
      return;
    }

    if (exportStartDate > exportEndDate) {
      wx.showToast({ title: '开始日期不能晚于结束日期', icon: 'none' });
      return;
    }

    this.setData({ exporting: true });
    wx.showLoading({ title: '正在生成报表...' });

    try {
      const result = await wx.cloud.callFunction({
        name: 'exportService',
        data: {
          action: 'exportOrderReport',
          data: {
            startDate: exportStartDate,
            endDate: exportEndDate,
            mealType: exportMealType || undefined
          }
        }
      });

      wx.hideLoading();
      this.setData({ exporting: false });

      if (result.result.success) {
        const { downloadUrl, totalRecords, fileID } = result.result.data;
        
        this.setData({ showExportModal: false });
        
        // 保存数据供后续使用
        this._exportData = { downloadUrl, totalRecords, fileID, exportStartDate, exportEndDate };
        
        // 显示操作选项
        wx.showActionSheet({
          itemList: ['打开并分享/保存', '复制下载链接'],
          success: (res) => {
            if (res.tapIndex === 0) {
              this.openFilePreview();
            } else if (res.tapIndex === 1) {
              this.copyDownloadUrl(downloadUrl, totalRecords);
            }
          },
          fail: () => {
            // 用户取消，不做处理
          }
        });
      } else {
        wx.showToast({ title: result.result.error || '导出失败', icon: 'none' });
      }
    } catch (err) {
      console.error('导出失败:', err);
      wx.hideLoading();
      this.setData({ exporting: false });
      wx.showToast({ title: '导出失败，请重试', icon: 'none' });
    }
  },

  // 复制下载链接
  copyDownloadUrl(downloadUrl, totalRecords) {
    wx.setClipboardData({
      data: downloadUrl,
      success: () => {
        wx.showModal({
          title: '导出成功',
          content: `共导出 ${totalRecords} 条记录，下载链接已复制到剪贴板。请在浏览器中打开链接下载Excel文件。`,
          showCancel: false,
          confirmText: '知道了'
        });
      }
    });
  },

  // 打开文件预览（可从预览界面分享/保存）
  async openFilePreview() {
    const data = this._exportData;
    if (!data || !data.fileID) {
      wx.showToast({ title: '文件信息丢失', icon: 'none' });
      return;
    }

    try {
      wx.showLoading({ title: '下载文件...' });
      
      // 下载文件到临时路径
      const downloadRes = await wx.cloud.downloadFile({ fileID: data.fileID });
      wx.hideLoading();
      
      // 打开文档预览
      wx.openDocument({
        filePath: downloadRes.tempFilePath,
        fileType: 'xlsx',
        showMenu: true,  // 显示右上角菜单，可转发/保存
        success: () => {
          console.log('打开文档成功');
        },
        fail: (err) => {
          console.error('打开文档失败:', err);
          wx.showModal({
            title: '打开失败',
            content: '无法预览文件，是否复制下载链接？',
            success: (res) => {
              if (res.confirm) {
                this.copyDownloadUrl(data.downloadUrl, data.totalRecords);
              }
            }
          });
        }
      });
    } catch (err) {
      console.error('下载文件失败:', err);
      wx.hideLoading();
      wx.showModal({
        title: '下载失败',
        content: '是否复制下载链接？',
        success: (res) => {
          if (res.confirm) {
            this.copyDownloadUrl(data.downloadUrl, data.totalRecords);
          }
        }
      });
    }
  },

  // 显示预测面板
  showPredictionPanel() {
    this.setData({ showPrediction: true });
    this.loadPredictions();
  },

  // 隐藏预测面板
  hidePrediction() {
    this.setData({ showPrediction: false });
  },

  // 加载预测数据
  async loadPredictions() {
    // 尝试从缓存获取
    const cachedPredictions = cache.get(cache.CACHE_KEYS.PREDICTIONS);
    if (cachedPredictions) {
      this.setData({ predictions: cachedPredictions });
      return;
    }

    this.setData({ loadingPrediction: true });

    try {
      const result = await wx.cloud.callFunction({
        name: 'predictionService',
        data: {
          action: 'predictNextDays',
          data: { days: 3 }
        }
      });

      if (result.result.success) {
        const predictions = result.result.data.map(p => ({
          ...p,
          dateText: this.formatPredictionDate(p.date),
          qualityText: this.getQualityText(p.dataQuality)
        }));
        
        // 缓存30分钟
        cache.set(cache.CACHE_KEYS.PREDICTIONS, predictions, cache.EXPIRE_TIMES.MEDIUM);
        this.setData({ predictions });
      }
    } catch (err) {
      console.error('加载预测失败:', err);
      wx.showToast({ title: '加载预测失败', icon: 'none' });
    } finally {
      this.setData({ loadingPrediction: false });
    }
  },

  // 格式化预测日期
  formatPredictionDate(dateStr) {
    const d = new Date(dateStr);
    const weekdays = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
    return `${d.getMonth() + 1}月${d.getDate()}日 ${weekdays[d.getDay()]}`;
  },

  // 获取数据质量文本
  getQualityText(quality) {
    const texts = {
      'sufficient': '数据充足',
      'limited': '数据有限',
      'insufficient': '数据不足',
      'holiday_limited': '节假日预测'
    };
    return texts[quality] || quality;
  },

  // 刷新预测
  refreshPrediction() {
    cache.remove(cache.CACHE_KEYS.PREDICTIONS);
    this.loadPredictions();
    wx.showToast({ title: '已刷新', icon: 'success' });
  }
});
