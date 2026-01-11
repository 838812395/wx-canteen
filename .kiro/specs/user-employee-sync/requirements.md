# Requirements Document

## Introduction

本文档定义了用户登录与员工信息同步功能的需求，解决以下问题：
1. 管理员修改员工信息后，已绑定该员工的用户信息不同步更新
2. 新用户（新微信）打开小程序时，未正确要求输入工号和姓名进行验证

## Glossary

- **User_Record**: 用户记录，存储在users集合中，与微信openid关联
- **Employee_Record**: 员工记录，存储在employees集合中，包含工号、姓名、部门等信息
- **Employee_Manage_Service**: 员工管理云函数，处理员工的增删改查
- **Login_Service**: 登录服务，处理用户身份验证和绑定
- **Mine_Page**: "我的"页面，显示用户个人信息

## Requirements

### Requirement 1: 员工信息修改同步

**User Story:** As a 管理员, I want 修改员工信息后自动同步到已绑定的用户记录, so that 用户看到的信息始终是最新的。

#### Acceptance Criteria

1. WHEN 管理员修改员工的工号, THE Employee_Manage_Service SHALL 同步更新users集合中绑定该员工的记录的employeeId字段
2. WHEN 管理员修改员工的姓名, THE Employee_Manage_Service SHALL 同步更新users集合中绑定该员工的记录的name和nickName字段
3. WHEN 管理员修改员工的部门, THE Employee_Manage_Service SHALL 同步更新users集合中绑定该员工的记录的department字段
4. WHEN 管理员修改员工的管理员权限, THE Employee_Manage_Service SHALL 同步更新users集合中绑定该员工的记录的isAdmin字段
5. WHEN 同步更新失败, THE Employee_Manage_Service SHALL 记录错误日志但不阻止员工信息的保存

### Requirement 2: 新用户登录验证

**User Story:** As a 新用户, I want 首次使用小程序时必须输入工号和姓名进行验证, so that 只有在员工名单中的人才能使用系统。

#### Acceptance Criteria

1. WHEN 新微信用户首次打开小程序, THE Login_Service SHALL 要求用户输入工号和姓名进行验证
2. WHEN users集合中存在该openid的记录但employeeId为空, THE Login_Service SHALL 视为未完成绑定，要求重新验证
3. WHEN 用户输入的工号和姓名与employees集合中的记录匹配, THE Login_Service SHALL 创建或更新users记录并完成绑定
4. IF 用户输入的工号和姓名不匹配, THEN THE Login_Service SHALL 显示"工号或姓名不正确"错误提示
5. WHEN 用户退出登录后重新登录, THE Login_Service SHALL 检查users集合中是否有已绑定的记录，如有则自动登录
6. WHEN 查询users集合时, THE Login_Service SHALL 只查询当前用户openid对应的记录，不能获取其他用户的数据

### Requirement 3: 用户信息实时刷新

**User Story:** As a 用户, I want 每次打开"我的"页面时获取最新的用户信息, so that 我看到的信息始终是准确的。

#### Acceptance Criteria

1. WHEN 用户打开Mine_Page, THE Mine_Page SHALL 从users集合获取最新的用户信息
2. WHEN 获取到的用户信息与本地缓存不同, THE Mine_Page SHALL 更新本地缓存和全局状态
3. WHEN 用户信息获取失败, THE Mine_Page SHALL 使用本地缓存数据并显示离线提示
