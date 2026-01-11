// 员工管理云函数
const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();

exports.main = async (event) => {
  const { action, data } = event;

  try {
    switch (action) {
      case 'list':
        return await listEmployees(data);
      case 'add':
        return await addEmployee(data);
      case 'update':
        return await updateEmployee(data);
      case 'delete':
        return await deleteEmployee(data);
      case 'saveDepartments':
        return await saveDepartments(data);
      case 'getCurrentUser':
        return await getCurrentUser();
      case 'bindEmployee':
        return await bindEmployee(data);
      case 'unbindEmployee':
        return await unbindEmployee();
      case 'updateAvatar':
        return await updateAvatar(data);
      case 'refreshUserInfo':
        return await refreshUserInfo();
      default:
        return { success: false, error: '未知操作' };
    }
  } catch (err) {
    console.error(err);
    return { success: false, error: err.message };
  }
};

// 获取员工列表
async function listEmployees({ skip = 0, limit = 20 }) {
  const result = await db.collection('employees')
    .skip(skip)
    .limit(limit)
    .orderBy('employeeId', 'asc')
    .get();
  return { success: true, data: result.data };
}

// 添加员工
async function addEmployee({ employeeId, name, department, isAdmin }) {
  // 检查工号是否已存在
  const exist = await db.collection('employees').where({ employeeId }).get();
  if (exist.data.length > 0) {
    return { success: false, error: '工号已存在' };
  }

  const result = await db.collection('employees').add({
    data: {
      employeeId,
      name,
      department,
      isAdmin: isAdmin || false,
      createTime: new Date()
    }
  });
  return { success: true, id: result._id };
}

// 更新员工
async function updateEmployee({ id, employeeId, name, department, isAdmin }) {
  // 1. 获取旧的员工信息（用于查找关联用户）
  const oldEmployee = await db.collection('employees').doc(id).get();
  const oldEmployeeId = oldEmployee.data.employeeId;
  const oldName = oldEmployee.data.name;
  
  // 2. 更新员工信息
  await db.collection('employees').doc(id).update({
    data: {
      employeeId,
      name,
      department,
      isAdmin,
      updateTime: new Date()
    }
  });
  
  // 3. 同步更新users集合中绑定该员工的记录
  let syncCount = 0;
  try {
    // 先用旧工号查找
    let usersToUpdate = await db.collection('users')
      .where({ employeeId: oldEmployeeId })
      .get();
    
    // 如果没找到，尝试用旧姓名查找（备用方案）
    if (usersToUpdate.data.length === 0 && oldName) {
      usersToUpdate = await db.collection('users')
        .where({ name: oldName })
        .get();
    }
    
    for (const user of usersToUpdate.data) {
      await db.collection('users').doc(user._id).update({
        data: {
          employeeId: employeeId,
          name: name,
          nickName: name,
          department: department,
          isAdmin: isAdmin,
          syncTime: new Date()
        }
      });
      syncCount++;
    }
    console.log(`同步了 ${syncCount} 个用户记录`);
  } catch (syncErr) {
    console.error('同步用户信息失败', syncErr);
    // 不阻止员工信息保存
  }
  
  return { success: true, syncCount };
}

// 删除员工
async function deleteEmployee({ id }) {
  await db.collection('employees').doc(id).remove();
  return { success: true };
}


// 保存部门列表
async function saveDepartments({ departments }) {
  // 先删除所有旧部门
  const old = await db.collection('departments').get();
  for (const item of old.data) {
    await db.collection('departments').doc(item._id).remove();
  }
  
  // 添加新部门
  for (let i = 0; i < departments.length; i++) {
    await db.collection('departments').add({
      data: {
        name: departments[i],
        sort: i,
        createTime: new Date()
      }
    });
  }
  
  return { success: true };
}


// 获取当前用户信息（通过openid精确匹配）
async function getCurrentUser() {
  const { OPENID } = cloud.getWXContext();
  
  if (!OPENID) {
    return { success: false, error: '无法获取用户身份' };
  }
  
  const result = await db.collection('users')
    .where({ _openid: OPENID })
    .get();
  
  if (result.data.length > 0) {
    return { success: true, data: result.data[0] };
  }
  return { success: true, data: null };
}

// 绑定员工（创建或更新用户记录）
// 允许同一员工被多个微信登录，也允许同一微信登录不同员工
async function bindEmployee({ employeeId, name, avatarUrl }) {
  const { OPENID } = cloud.getWXContext();
  
  if (!OPENID) {
    return { success: false, error: '无法获取用户身份' };
  }
  
  // 参数校验
  if (!employeeId || !name) {
    return { success: false, error: '工号和姓名不能为空' };
  }
  
  // 验证员工信息
  const empResult = await db.collection('employees')
    .where({ 
      employeeId: employeeId.trim(), 
      name: name.trim() 
    })
    .get();
  
  if (empResult.data.length === 0) {
    return { success: false, error: '工号或姓名不正确' };
  }
  
  const employee = empResult.data[0];
  
  // 不再检查员工是否被其他微信绑定
  // 允许多个微信登录同一员工账号（方便帮别人点餐）
  
  // 检查当前用户是否已有记录
  const userResult = await db.collection('users')
    .where({ _openid: OPENID })
    .get();
  
  const userData = {
    name: employee.name,
    nickName: employee.name,
    employeeId: employee.employeeId,
    department: employee.department || '',
    isAdmin: employee.isAdmin || false,
    avatarUrl: avatarUrl || '/images/avatar.png',
    bindTime: new Date()
  };
  
  if (userResult.data.length === 0) {
    // 新用户，创建记录
    await db.collection('users').add({
      data: { ...userData, createTime: new Date() }
    });
  } else {
    // 更新现有记录（切换到新员工账号）
    const existingUser = userResult.data[0];
    if (!avatarUrl && existingUser.avatarUrl) {
      userData.avatarUrl = existingUser.avatarUrl;
    }
    await db.collection('users').doc(existingUser._id).update({
      data: userData
    });
  }
  
  return { success: true, data: userData };
}


// 解绑员工（退出登录时调用）
async function unbindEmployee() {
  const { OPENID } = cloud.getWXContext();
  
  if (!OPENID) {
    return { success: false, error: '无法获取用户身份' };
  }
  
  // 查找当前用户记录
  const userResult = await db.collection('users')
    .where({ _openid: OPENID })
    .get();
  
  if (userResult.data.length > 0) {
    // 清除员工绑定信息，但保留用户记录
    await db.collection('users').doc(userResult.data[0]._id).update({
      data: {
        employeeId: '',
        name: '',
        nickName: '',
        department: '',
        isAdmin: false,
        unbindTime: new Date()
      }
    });
  }
  
  return { success: true };
}


// 更新用户头像
async function updateAvatar({ avatarUrl }) {
  const { OPENID } = cloud.getWXContext();
  
  if (!OPENID) {
    return { success: false, error: '无法获取用户身份' };
  }
  
  if (!avatarUrl) {
    return { success: false, error: '头像地址不能为空' };
  }
  
  const userResult = await db.collection('users')
    .where({ _openid: OPENID })
    .get();
  
  if (userResult.data.length === 0) {
    return { success: false, error: '用户不存在' };
  }
  
  await db.collection('users').doc(userResult.data[0]._id).update({
    data: { 
      avatarUrl,
      updateTime: new Date()
    }
  });
  
  return { success: true };
}


// 刷新用户信息（从员工表同步最新数据）
async function refreshUserInfo() {
  const { OPENID } = cloud.getWXContext();
  
  if (!OPENID) {
    return { success: false, error: '无法获取用户身份' };
  }
  
  // 获取当前用户记录
  const userResult = await db.collection('users')
    .where({ _openid: OPENID })
    .get();
  
  if (userResult.data.length === 0) {
    return { success: false, error: '用户不存在，请先登录' };
  }
  
  const user = userResult.data[0];
  
  // 用姓名查找员工（因为工号可能已经变了）
  let employee = null;
  
  // 先用当前工号查找
  if (user.employeeId) {
    const empByIdResult = await db.collection('employees')
      .where({ employeeId: user.employeeId })
      .get();
    if (empByIdResult.data.length > 0) {
      employee = empByIdResult.data[0];
    }
  }
  
  // 如果没找到，用姓名查找
  if (!employee && user.name) {
    const empByNameResult = await db.collection('employees')
      .where({ name: user.name })
      .get();
    if (empByNameResult.data.length === 1) {
      // 只有唯一匹配才使用
      employee = empByNameResult.data[0];
    }
  }
  
  if (!employee) {
    return { success: false, error: '未找到对应的员工信息' };
  }
  
  // 更新用户信息
  const updateData = {
    employeeId: employee.employeeId,
    name: employee.name,
    nickName: employee.name,
    department: employee.department || '',
    isAdmin: employee.isAdmin || false,
    syncTime: new Date()
  };
  
  await db.collection('users').doc(user._id).update({
    data: updateData
  });
  
  return { 
    success: true, 
    data: {
      ...updateData,
      avatarUrl: user.avatarUrl || '/images/avatar.png'
    }
  };
}
