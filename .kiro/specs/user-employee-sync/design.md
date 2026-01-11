# Design Document: 用户与员工信息同步

## Overview

本设计解决两个核心问题：
1. 管理员修改员工信息后，已绑定用户的信息不同步
2. 新用户可以绕过工号验证直接登录

解决方案：
- 在员工管理云函数中增加用户信息同步逻辑
- 修复登录检查逻辑，确保必须有有效的employeeId才能自动登录

## Architecture

```
┌─────────────────────────────────────────────────────────────┐
│                      小程序前端                              │
├─────────────────────────────────────────────────────────────┤
│  Mine Page                    │  Employees Page             │
│  - checkLoginStatus()         │  - saveEmployee()           │
│  - handleEmployeeLogin()      │                             │
└──────────────┬────────────────┴──────────────┬──────────────┘
               │                               │
               ▼                               ▼
┌──────────────────────────────────────────────────────────────┐
│                      云函数层                                 │
├──────────────────────────────────────────────────────────────┤
│  employeeManage                                              │
│  - updateEmployee() → 同步更新users集合                      │
└──────────────────────────────────────────────────────────────┘
               │
               ▼
┌──────────────────────────────────────────────────────────────┐
│                      数据库层                                 │
├─────────────────────────┬────────────────────────────────────┤
│  employees集合          │  users集合                         │
│  - _id                  │  - _id                             │
│  - employeeId           │  - _openid                         │
│  - name                 │  - employeeId (关联字段)           │
│  - department           │  - name                            │
│  - isAdmin              │  - department                      │
│                         │  - isAdmin                         │
└─────────────────────────┴────────────────────────────────────┘
```

## Components and Interfaces

### 1. Employee Manage Service (云函数修改)

修改 `cloudfunctions/employeeManage/index.js` 中的 `updateEmployee` 函数：

```javascript
async function updateEmployee({ id, employeeId, name, department, isAdmin }) {
  // 1. 获取旧的员工信息（用于查找关联用户）
  const oldEmployee = await db.collection('employees').doc(id).get();
  const oldEmployeeId = oldEmployee.data.employeeId;
  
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
  try {
    await db.collection('users').where({
      employeeId: oldEmployeeId
    }).update({
      data: {
        employeeId: employeeId,
        name: name,
        nickName: name,
        department: department,
        isAdmin: isAdmin,
        syncTime: new Date()
      }
    });
  } catch (syncErr) {
    console.error('同步用户信息失败', syncErr);
    // 不阻止员工信息保存
  }
  
  return { success: true };
}
```

### 2. Login Service (前端修改)

**问题根因**：当前代码使用 `db.collection('users').get()` 查询，如果数据库权限设置不当，可能返回所有用户的数据而不是当前用户的数据，导致新用户"登录"到别人的账号。

**解决方案**：使用云函数查询用户数据，确保只返回当前openid对应的记录。

修改 `miniprogram/pages/mine/mine.js` 中的 `checkLoginStatus` 函数：

```javascript
async checkLoginStatus() {
  // 先检查本地缓存
  const userInfo = app.globalData.userInfo;
  if (userInfo && userInfo.employeeId) {  // 必须有employeeId
    this.setData({ userInfo });
    return;
  }

  // 通过云函数检查用户状态（确保只查询当前openid）
  try {
    const res = await wx.cloud.callFunction({
      name: 'employeeManage',
      data: { action: 'getCurrentUser' }
    });
    
    if (res.result.success && res.result.data) {
      const existUser = res.result.data;
      
      // 关键检查：必须有employeeId才算已绑定
      if (!existUser.employeeId) {
        // 未绑定员工，不自动登录
        return;
      }
      
      // 已绑定，自动登录
      const finalUserInfo = {
        nickName: existUser.name || existUser.nickName,
        name: existUser.name,
        employeeId: existUser.employeeId,
        department: existUser.department || '',
        avatarUrl: existUser.avatarUrl || '/images/avatar.png',
        isAdmin: existUser.isAdmin || false
      };
      
      app.saveUserInfo(finalUserInfo);
      this.setData({ userInfo: finalUserInfo, isFirstLogin: false });
      this.loadOrderStats();
    }
  } catch (err) {
    console.log('检查登录状态失败', err);
  }
}
```

同样修改 `handleLogin` 和 `handleEmployeeLogin` 函数使用云函数。

### 3. 云函数新增接口

在 `cloudfunctions/employeeManage/index.js` 中新增：

```javascript
// 获取当前用户信息（通过openid精确匹配）
async function getCurrentUser(event) {
  const { OPENID } = cloud.getWXContext();
  
  const result = await db.collection('users')
    .where({ _openid: OPENID })
    .get();
  
  if (result.data.length > 0) {
    return { success: true, data: result.data[0] };
  }
  return { success: true, data: null };
}

// 绑定员工（创建或更新用户记录）
async function bindEmployee({ employeeId, name, avatarUrl }) {
  const { OPENID } = cloud.getWXContext();
  
  // 验证员工信息
  const empResult = await db.collection('employees')
    .where({ employeeId, name })
    .get();
  
  if (empResult.data.length === 0) {
    return { success: false, error: '工号或姓名不正确' };
  }
  
  const employee = empResult.data[0];
  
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
    // 新用户
    await db.collection('users').add({
      data: { ...userData, createTime: new Date() }
    });
  } else {
    // 更新现有记录
    await db.collection('users').doc(userResult.data[0]._id).update({
      data: userData
    });
  }
  
  return { success: true, data: userData };
}
```

## Data Models

### employees 集合（无变化）
| 字段 | 类型 | 说明 |
|------|------|------|
| _id | string | 文档ID |
| employeeId | string | 工号 |
| name | string | 姓名 |
| department | string | 部门 |
| isAdmin | boolean | 是否管理员 |
| createTime | date | 创建时间 |
| updateTime | date | 更新时间 |

### users 集合（增加syncTime字段）
| 字段 | 类型 | 说明 |
|------|------|------|
| _id | string | 文档ID |
| _openid | string | 微信openid |
| employeeId | string | 绑定的工号 |
| name | string | 姓名 |
| nickName | string | 昵称 |
| department | string | 部门 |
| isAdmin | boolean | 是否管理员 |
| avatarUrl | string | 头像URL |
| bindTime | date | 绑定时间 |
| syncTime | date | 最后同步时间（新增） |

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system-essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Property 1: 员工信息修改同步

*For any* 员工记录和已绑定该员工的用户记录，当管理员修改员工的任意字段（employeeId、name、department、isAdmin）后，users集合中对应记录的相应字段应该与employees集合中的值一致。

**Validates: Requirements 1.1, 1.2, 1.3, 1.4**

### Property 2: 未绑定用户不能自动登录

*For any* users集合中employeeId为空或不存在的记录，checkLoginStatus函数应该返回未登录状态，不设置userInfo。

**Validates: Requirements 2.2**

### Property 3: 有效凭证验证成功

*For any* 工号和姓名组合，如果该组合在employees集合中存在匹配记录，则bindEmployee应该成功创建或更新users记录，且users记录的employeeId、name、department、isAdmin字段与employees记录一致。

**Validates: Requirements 2.3**

### Property 4: 无效凭证验证失败

*For any* 工号和姓名组合，如果该组合在employees集合中不存在匹配记录，则bindEmployee应该返回错误，不创建或修改users记录。

**Validates: Requirements 2.4**

### Property 5: 已绑定用户自动登录

*For any* users集合中employeeId非空的记录，getCurrentUser返回该记录后，checkLoginStatus函数应该自动设置userInfo并返回已登录状态。

**Validates: Requirements 2.5**

### Property 6: 用户数据隔离

*For any* 两个不同openid的用户，getCurrentUser只能返回当前openid对应的用户记录，不能返回其他用户的数据。

**Validates: Requirements 2.6**

## Error Handling

| 场景 | 处理方式 |
|------|----------|
| 同步用户信息失败 | 记录错误日志，不阻止员工信息保存，返回成功 |
| 数据库查询失败 | 使用本地缓存，显示离线提示 |
| 工号/姓名验证失败 | 显示"工号或姓名不正确"提示 |
| 网络超时 | 显示重试按钮 |

## Testing Strategy

### 单元测试
- 测试updateEmployee函数的同步逻辑
- 测试checkLoginStatus的各种场景
- 测试handleEmployeeLogin的验证逻辑

### 属性测试
使用Jest进行属性测试，每个属性测试至少运行100次迭代。

测试框架：Jest + fast-check（JavaScript属性测试库）

**Property Test 1**: 员工信息修改同步
- 生成随机员工数据和用户数据
- 执行updateEmployee
- 验证users集合中的数据与employees一致

**Property Test 2-5**: 登录验证相关
- 生成随机的用户记录状态
- 执行checkLoginStatus或handleEmployeeLogin
- 验证返回结果符合预期

### 集成测试
- 完整流程测试：创建员工 → 用户绑定 → 修改员工 → 验证用户信息同步
- 新用户登录流程测试
