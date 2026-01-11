// pages/autoOrder/autoOrder.js
const app = getApp();

Page({
  data: {
    enabled: false,
    skipHoliday: true, // 跳过法定节假日
    skipWeekend: true, // 跳过周末
    mealTypes: [
      { name: '早餐', value: 'breakfast', checked: false },
      { name: '午餐', value: 'lunch', checked: true },
      { name: '晚餐', value: 'dinner', checked: false }
    ],
    settingsId: null,
    saveStatus: ''
  },

  onLoad() {
    // 记录当前用户ID，用于检测用户切换
    this._lastEmployeeId = app.globalData.userInfo?.employeeId || null;
    this.loadSettings();
  },

  onShow() {
    // 检测用户是否切换
    const currentEmployeeId = app.globalData.userInfo?.employeeId || null;
    const userChanged = app.checkUserChanged() || (this._lastEmployeeId !== currentEmployeeId);
    
    if (userChanged) {
      // 用户已切换，重新加载设置
      this._lastEmployeeId = currentEmployeeId;
      this.setData({
        enabled: false,
        skipHoliday: true,
        skipWeekend: true,
        mealTypes: [
          { name: '早餐', value: 'breakfast', checked: false },
          { name: '午餐', value: 'lunch', checked: true },
          { name: '晚餐', value: 'dinner', checked: false }
        ],
        settingsId: null
      });
      this.loadSettings();
    }
  },

  async loadSettings() {
    // 检查登录状态
    if (!app.globalData.userInfo || !app.globalData.userInfo.employeeId) {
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
        const settings = result.data[0];
        this.setData({ 
          enabled: settings.enabled, 
          settingsId: settings._id,
          skipHoliday: settings.skipHoliday !== false,
          skipWeekend: settings.skipWeekend !== false
        });

        if (settings.mealTypes) {
          const mealTypes = this.data.mealTypes.map(m => ({
            ...m,
            checked: settings.mealTypes.includes(m.value)
          }));
          this.setData({ mealTypes });
        }
      }
    } catch (err) {
      console.log('自动预约设置未配置');
    }
  },

  toggleEnabled(e) {
    this.setData({ enabled: e.detail.value }, () => this.autoSave());
  },

  toggleSkipHoliday(e) {
    this.setData({ skipHoliday: e.detail.value }, () => this.autoSave());
  },

  toggleSkipWeekend(e) {
    this.setData({ skipWeekend: e.detail.value }, () => this.autoSave());
  },

  toggleMealType(e) {
    const value = e.currentTarget.dataset.value;
    const mealTypes = this.data.mealTypes.map(m => ({
      ...m,
      checked: m.value === value ? !m.checked : m.checked
    }));
    this.setData({ mealTypes }, () => this.autoSave());
  },

  async autoSave() {
    // 检查登录状态
    if (!app.globalData.userInfo || !app.globalData.userInfo.employeeId) {
      this.setData({ saveStatus: '请先登录' });
      setTimeout(() => this.setData({ saveStatus: '' }), 2000);
      return;
    }
    
    const selectedMealTypes = this.data.mealTypes.filter(m => m.checked).map(m => m.value);
    const employeeId = app.globalData.userInfo.employeeId;

    try {
      const db = wx.cloud.database();
      const data = {
        enabled: this.data.enabled,
        skipHoliday: this.data.skipHoliday,
        skipWeekend: this.data.skipWeekend,
        mealTypes: selectedMealTypes,
        employeeId: employeeId,  // 使用 employeeId 而非依赖 _openid
        updateTime: new Date()
      };

      if (this.data.settingsId) {
        await db.collection('autoOrderSettings').doc(this.data.settingsId).update({ data });
      } else {
        data.createTime = new Date();
        const result = await db.collection('autoOrderSettings').add({ data });
        this.setData({ settingsId: result._id });
      }

      this.setData({ saveStatus: '已保存' });
      setTimeout(() => this.setData({ saveStatus: '' }), 1500);
    } catch (err) {
      console.error('保存失败', err);
      if (err.errCode === -502005) {
        this.setData({ saveStatus: '请先创建autoOrderSettings集合' });
      } else {
        this.setData({ saveStatus: '保存失败' });
      }
      setTimeout(() => this.setData({ saveStatus: '' }), 2000);
    }
  }
});
