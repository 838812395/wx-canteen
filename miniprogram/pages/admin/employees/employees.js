// 员工管理页面
const app = getApp();

Page({
  data: {
    searchKey: '',
    employees: [],
    filteredEmployees: [],
    loading: false,
    hasMore: true,
    page: 0,
    pageSize: 20,
    
    // 部门列表
    departments: ['综合部', '财务部', '人事部', '技术部', '销售部', '生产部', '质检部', '仓储部', '采购部', '行政部'],
    
    // 弹窗
    showModal: false,
    modalType: 'add', // add, edit
    editingEmployee: null,
    form: {
      employeeId: '',
      name: '',
      department: '',
      isAdmin: false
    },
    departmentIndex: -1,
    
    // 部门管理弹窗
    showDeptModal: false,
    newDeptName: '',
    
    // 部门选择弹窗
    showDeptPicker: false
  },

  onLoad() {
    if (!app.globalData.userInfo?.isAdmin) {
      wx.showToast({ title: '无权限访问', icon: 'none' });
      setTimeout(() => wx.navigateBack(), 1500);
      return;
    }
    this.loadDepartments();
    this.loadEmployees();
  },

  // 加载部门列表
  async loadDepartments() {
    try {
      const db = wx.cloud.database();
      const res = await db.collection('departments').orderBy('sort', 'asc').get();
      if (res.data.length > 0) {
        this.setData({ departments: res.data.map(d => d.name) });
      }
    } catch (err) {
      console.log('使用默认部门列表');
    }
  },

  // 保存部门列表（通过云函数）
  async saveDepartments() {
    try {
      await wx.cloud.callFunction({
        name: 'employeeManage',
        data: {
          action: 'saveDepartments',
          data: { departments: this.data.departments }
        }
      });
    } catch (err) {
      console.error('保存部门失败', err);
    }
  },

  // 加载员工列表
  async loadEmployees(reset = true) {
    if (this.data.loading) return;
    
    const page = reset ? 0 : this.data.page;
    this.setData({ loading: true });

    try {
      // 使用云函数获取员工列表
      const res = await wx.cloud.callFunction({
        name: 'employeeManage',
        data: {
          action: 'list',
          data: {
            skip: page * this.data.pageSize,
            limit: this.data.pageSize
          }
        }
      });

      if (res.result.success) {
        const employees = reset ? res.result.data : [...this.data.employees, ...res.result.data];
        
        this.setData({
          employees,
          filteredEmployees: this.filterEmployees(employees, this.data.searchKey),
          page: page + 1,
          hasMore: res.result.data.length === this.data.pageSize,
          loading: false
        });
      } else {
        throw new Error(res.result.error);
      }
    } catch (err) {
      console.error('加载员工失败', err);
      this.setData({ loading: false });
      wx.showToast({ title: '加载失败', icon: 'none' });
    }
  },

  // 搜索过滤
  filterEmployees(employees, key) {
    if (!key) return employees;
    const k = key.toLowerCase();
    return employees.filter(e => 
      e.employeeId?.toLowerCase().includes(k) || 
      e.name?.toLowerCase().includes(k)
    );
  },

  // 搜索输入
  onSearchInput(e) {
    const searchKey = e.detail.value;
    this.setData({
      searchKey,
      filteredEmployees: this.filterEmployees(this.data.employees, searchKey)
    });
  },

  // 清空搜索
  clearSearch() {
    this.setData({
      searchKey: '',
      filteredEmployees: this.data.employees
    });
  },

  // 加载更多
  loadMore() {
    if (this.data.hasMore && !this.data.loading) {
      this.loadEmployees(false);
    }
  },

  // 打开添加弹窗
  openAddModal() {
    this.setData({
      showModal: true,
      modalType: 'add',
      editingEmployee: null,
      form: { employeeId: '', name: '', department: '', isAdmin: false },
      departmentIndex: -1
    });
  },

  // 打开编辑弹窗
  openEditModal(e) {
    const emp = e.currentTarget.dataset.emp;
    const deptIndex = this.data.departments.indexOf(emp.department);
    this.setData({
      showModal: true,
      modalType: 'edit',
      editingEmployee: emp,
      form: {
        employeeId: emp.employeeId,
        name: emp.name,
        department: emp.department,
        isAdmin: emp.isAdmin || false
      },
      departmentIndex: deptIndex >= 0 ? deptIndex : -1
    });
  },

  // 关闭弹窗
  closeModal() {
    this.setData({ showModal: false });
  },

  // 表单输入 - 工号
  onInputEmployeeId(e) {
    const form = this.data.form;
    form.employeeId = e.detail.value;
    this.setData({ form });
  },

  // 表单输入 - 姓名
  onInputName(e) {
    const form = this.data.form;
    form.name = e.detail.value;
    this.setData({ form });
  },

  // 选择部门
  onDeptChange(e) {
    const index = e.detail.value;
    this.setData({
      departmentIndex: index,
      'form.department': this.data.departments[index]
    });
  },

  // 打开部门选择弹窗
  openDeptPicker() {
    this.setData({ showDeptPicker: true });
  },

  // 关闭部门选择弹窗
  closeDeptPicker() {
    this.setData({ showDeptPicker: false });
  },

  // 选择部门
  selectDept(e) {
    const dept = e.currentTarget.dataset.dept;
    this.setData({
      'form.department': dept,
      showDeptPicker: false
    });
  },

  // 切换管理员
  onAdminChange(e) {
    this.setData({ 'form.isAdmin': e.detail.value });
  },

  // 保存员工
  async saveEmployee() {
    const { form, modalType, editingEmployee } = this.data;
    
    if (!form.employeeId.trim()) {
      wx.showToast({ title: '请输入工号', icon: 'none' });
      return;
    }
    if (!form.name.trim()) {
      wx.showToast({ title: '请输入姓名', icon: 'none' });
      return;
    }
    if (!form.department) {
      wx.showToast({ title: '请选择部门', icon: 'none' });
      return;
    }

    wx.showLoading({ title: '保存中...' });

    try {
      let res;
      
      if (modalType === 'add') {
        // 添加员工
        res = await wx.cloud.callFunction({
          name: 'employeeManage',
          data: {
            action: 'add',
            data: {
              employeeId: form.employeeId.trim(),
              name: form.name.trim(),
              department: form.department,
              isAdmin: form.isAdmin
            }
          }
        });
      } else {
        // 更新员工
        res = await wx.cloud.callFunction({
          name: 'employeeManage',
          data: {
            action: 'update',
            data: {
              id: editingEmployee._id,
              employeeId: form.employeeId.trim(),
              name: form.name.trim(),
              department: form.department,
              isAdmin: form.isAdmin
            }
          }
        });
      }

      wx.hideLoading();
      
      if (res.result.success) {
        wx.showToast({ title: '保存成功', icon: 'success' });
        this.closeModal();
        this.loadEmployees();
      } else {
        wx.showToast({ title: res.result.error || '保存失败', icon: 'none' });
      }
    } catch (err) {
      console.error('保存失败', err);
      wx.hideLoading();
      wx.showToast({ title: '保存失败', icon: 'none' });
    }
  },

  // 删除员工
  async deleteEmployee(e) {
    const emp = e.currentTarget.dataset.emp;
    
    const res = await wx.showModal({
      title: '确认删除',
      content: `确定要删除员工 ${emp.name}（${emp.employeeId}）吗？`,
      confirmColor: '#e74c3c'
    });

    if (!res.confirm) return;

    wx.showLoading({ title: '删除中...' });

    try {
      const result = await wx.cloud.callFunction({
        name: 'employeeManage',
        data: {
          action: 'delete',
          data: { id: emp._id }
        }
      });
      
      wx.hideLoading();
      
      if (result.result.success) {
        wx.showToast({ title: '已删除', icon: 'success' });
        this.loadEmployees();
      } else {
        wx.showToast({ title: '删除失败', icon: 'none' });
      }
    } catch (err) {
      console.error('删除失败', err);
      wx.hideLoading();
      wx.showToast({ title: '删除失败', icon: 'none' });
    }
  },

  // 打开部门管理
  openDeptManage() {
    this.setData({ showDeptModal: true, newDeptName: '' });
  },

  // 关闭部门管理
  closeDeptModal() {
    this.setData({ showDeptModal: false });
  },

  // 新部门名称输入
  onNewDeptInput(e) {
    this.setData({ newDeptName: e.detail.value });
  },

  // 添加部门
  addDepartment() {
    const name = this.data.newDeptName.trim();
    if (!name) {
      wx.showToast({ title: '请输入部门名称', icon: 'none' });
      return;
    }
    if (this.data.departments.includes(name)) {
      wx.showToast({ title: '部门已存在', icon: 'none' });
      return;
    }
    
    const departments = [...this.data.departments, name];
    this.setData({ departments, newDeptName: '' });
    this.saveDepartments();
    wx.showToast({ title: '已添加', icon: 'success' });
  },

  // 删除部门
  deleteDepartment(e) {
    const index = e.currentTarget.dataset.index;
    const departments = this.data.departments.filter((_, i) => i !== index);
    this.setData({ departments });
    this.saveDepartments();
  }
});
