// pages/admin/menuManage/menuManage.js
const app = getApp();
const theme = require('../../../theme')

Page({
  data: {
    categories: [
      { name: '早餐', value: 'breakfast', icon: '🌅' },
      { name: '午餐', value: 'lunch', icon: '🍜' },
      { name: '晚餐', value: 'dinner', icon: '🌙' }
    ],
    currentCategory: 'lunch',
    menuList: [],
    loading: false,
    showModal: false,
    editingMenu: {},
    categoryIndex: 1
  },

  onLoad() {
    // 检查管理员权限
    if (!app.globalData.isAdmin) {
      wx.showToast({
        title: '无权限访问',
        icon: 'none'
      });
      setTimeout(() => {
        wx.navigateBack();
      }, 1500);
      return;
    }

    this.loadMenuList();
  },

  // 切换餐次
  switchCategory(e) {
    const category = e.currentTarget.dataset.category;
    this.setData({
      currentCategory: category
    }, () => {
      this.loadMenuList();
    });
  },

  // 加载菜单列表
  async loadMenuList() {
    this.setData({ loading: true });

    try {
      const db = wx.cloud.database();
      const result = await db.collection('menus')
        .where({
          category: this.data.currentCategory
        })
        .orderBy('sort', 'asc')
        .orderBy('createTime', 'desc')
        .get();

      const menuList = result.data.map(item => ({
        ...item,
        categoryText: this.getCategoryText(item.category)
      }));

      this.setData({
        menuList,
        loading: false
      });
    } catch (err) {
      console.error('加载菜单失败', err);
      wx.showToast({
        title: '加载失败，请重试',
        icon: 'none'
      });
      this.setData({ loading: false });
    }
  },

  // 获取餐次文本
  getCategoryText(category) {
    const item = this.data.categories.find(c => c.value === category);
    return item ? item.name : '';
  },

  // 添加菜品
  addMenu() {
    const categoryIndex = this.data.categories.findIndex(c => c.value === this.data.currentCategory);
    this.setData({
      showModal: true,
      editingMenu: {
        name: '',
        description: '',
        category: this.data.currentCategory,
        categoryText: this.getCategoryText(this.data.currentCategory),
        image: '',
        isAvailable: true,
        sort: 0
      },
      categoryIndex
    });
  },

  // 编辑菜品
  editMenu(e) {
    const item = e.currentTarget.dataset.item;
    const categoryIndex = this.data.categories.findIndex(c => c.value === item.category);
    this.setData({
      showModal: true,
      editingMenu: { ...item },
      categoryIndex
    });
  },

  // 关闭弹窗
  closeModal() {
    this.setData({
      showModal: false,
      editingMenu: {}
    });
  },

  // 阻止冒泡
  stopPropagation() { },

  // 输入变化
  onInputChange(e) {
    const field = e.currentTarget.dataset.field;
    const value = e.detail.value;
    this.setData({
      [`editingMenu.${field}`]: value
    });
  },

  // 餐次选择
  onCategoryChange(e) {
    const index = e.detail.value;
    const category = this.data.categories[index];
    this.setData({
      categoryIndex: index,
      'editingMenu.category': category.value,
      'editingMenu.categoryText': category.name
    });
  },

  // 保存菜品
  async saveMenu() {
    const menu = this.data.editingMenu;

    // 验证
    if (!menu.name || !menu.name.trim()) {
      wx.showToast({
        title: '请输入菜品名称',
        icon: 'none'
      });
      return;
    }

    if (!menu.category) {
      wx.showToast({
        title: '请选择餐次',
        icon: 'none'
      });
      return;
    }

    wx.showLoading({ title: menu._id ? '保存中...' : '添加中...' });

    try {
      const db = wx.cloud.database();

      const menuData = {
        name: menu.name.trim(),
        description: menu.description.trim(),
        category: menu.category,
        image: menu.image || '',
        isAvailable: menu.isAvailable !== false,
        sort: parseInt(menu.sort) || 0,
        updateTime: new Date()
      };

      if (menu._id) {
        // 更新
        await db.collection('menus').doc(menu._id).update({
          data: menuData
        });
      } else {
        // 新增
        menuData.createTime = new Date();
        await db.collection('menus').add({
          data: menuData
        });
      }

      wx.hideLoading();
      wx.showToast({
        title: menu._id ? '保存成功' : '添加成功',
        icon: 'success'
      });

      this.closeModal();
      this.loadMenuList();
    } catch (err) {
      console.error('保存菜品失败', err);
      wx.hideLoading();
      wx.showToast({
        title: '操作失败，请重试',
        icon: 'none'
      });
    }
  },

  // 切换上下架状态
  async toggleAvailable(e) {
    const id = e.currentTarget.dataset.id;
    const currentStatus = e.currentTarget.dataset.status;

    try {
      const db = wx.cloud.database();
      await db.collection('menus').doc(id).update({
        data: {
          isAvailable: !currentStatus,
          updateTime: new Date()
        }
      });

      wx.showToast({
        title: currentStatus ? '已下架' : '已上架',
        icon: 'success'
      });

      this.loadMenuList();
    } catch (err) {
      console.error('操作失败', err);
      wx.showToast({
        title: '操作失败，请重试',
        icon: 'none'
      });
    }
  },

  // 删除菜品
  async deleteMenu(e) {
    const id = e.currentTarget.dataset.id;

    const res = await wx.showModal({
      title: '确认删除',
      content: '删除后无法恢复，确定要删除这个菜品吗？',
      confirmColor: theme.danger
    });

    if (!res.confirm) {
      return;
    }

    wx.showLoading({ title: '删除中...' });

    try {
      const db = wx.cloud.database();
      await db.collection('menus').doc(id).remove();

      wx.hideLoading();
      wx.showToast({
        title: '删除成功',
        icon: 'success'
      });

      this.loadMenuList();
    } catch (err) {
      console.error('删除失败', err);
      wx.hideLoading();
      wx.showToast({
        title: '删除失败，请重试',
        icon: 'none'
      });
    }
  }
});
