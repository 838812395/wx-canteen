// pages/orderDetail/orderDetail.js
const theme = require('../../theme')

Page({
  data: {
    orderId: '',
    order: null,
    loading: false
  },

  onLoad(options) {
    if (options.id) {
      this.setData({
        orderId: options.id
      });
      this.loadOrderDetail();
    }
  },

  // 加载订单详情
  async loadOrderDetail() {
    this.setData({ loading: true });

    try {
      const db = wx.cloud.database();
      const result = await db.collection('orders')
        .doc(this.data.orderId)
        .get();

      if (result.data) {
        const order = {
          ...result.data,
          statusText: this.getStatusText(result.data.status),
          mealTypeText: this.getMealTypeText(result.data.mealType),
          mealTime: this.getMealTime(result.data.mealType),
          createTimeText: this.formatTime(result.data.createTime)
        };

        this.setData({
          order,
          loading: false
        });
      } else {
        this.setData({
          order: null,
          loading: false
        });
      }
    } catch (err) {
      console.error('加载订单详情失败', err);
      wx.showToast({
        title: '加载失败，请重试',
        icon: 'none'
      });
      this.setData({ loading: false });
    }
  },

  // 获取状态文本
  getStatusText(status) {
    const statusMap = {
      'pending': '待确认',
      'confirmed': '已确认',
      'cancelled': '已取消'
    };
    return statusMap[status] || '未知';
  },

  // 获取餐次文本
  getMealTypeText(type) {
    const typeMap = {
      'breakfast': '早餐',
      'lunch': '午餐',
      'dinner': '晚餐'
    };
    return typeMap[type] || '';
  },

  // 获取用餐时间
  getMealTime(type) {
    const timeMap = {
      'breakfast': '07:00-09:00',
      'lunch': '11:30-13:00',
      'dinner': '17:30-19:00'
    };
    return timeMap[type] || '';
  },

  // 格式化时间
  formatTime(date) {
    if (!date) return '';

    const d = new Date(date);
    const year = d.getFullYear();
    const month = (d.getMonth() + 1).toString().padStart(2, '0');
    const day = d.getDate().toString().padStart(2, '0');
    const hour = d.getHours().toString().padStart(2, '0');
    const minute = d.getMinutes().toString().padStart(2, '0');

    return `${year}-${month}-${day} ${hour}:${minute}`;
  },

  // 取消订单
  async cancelOrder() {
    const res = await wx.showModal({
      title: '确认取消',
      content: '确定要取消这个订单吗？',
      confirmColor: theme.danger
    });

    if (!res.confirm) {
      return;
    }

    wx.showLoading({ title: '取消中...' });

    try {
      const db = wx.cloud.database();

      await db.collection('orders').doc(this.data.orderId).update({
        data: {
          status: 'cancelled',
          updateTime: new Date()
        }
      });

      wx.hideLoading();
      wx.showToast({
        title: '已取消',
        icon: 'success'
      });

      // 刷新订单详情
      setTimeout(() => {
        this.loadOrderDetail();
      }, 1500);

    } catch (err) {
      console.error('取消订单失败', err);
      wx.hideLoading();
      wx.showToast({
        title: '操作失败，请重试',
        icon: 'none'
      });
    }
  }
});
