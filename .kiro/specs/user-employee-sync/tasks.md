# Implementation Plan: 用户与员工信息同步

## Overview

修复两个核心bug：
1. 员工信息修改后不同步到已绑定用户
2. 新用户可以绕过验证直接登录别人的账号（数据隔离问题）

## Tasks

- [x] 1. 云函数新增用户管理接口
  - [x] 1.1 新增 getCurrentUser 接口
    - 使用 cloud.getWXContext().OPENID 获取当前用户openid
    - 查询 users 集合中 _openid 匹配的记录
    - 返回用户数据或 null
    - _Requirements: 2.6_
  - [x] 1.2 新增 bindEmployee 接口
    - 验证工号和姓名是否匹配 employees 集合
    - 创建或更新 users 记录
    - 使用 OPENID 确保数据归属正确
    - _Requirements: 2.3, 2.4_
  - [ ]* 1.3 编写 getCurrentUser 和 bindEmployee 的单元测试
    - 测试正常获取用户数据
    - 测试用户不存在的情况
    - 测试绑定成功和失败的情况
    - _Requirements: 2.3, 2.4, 2.6_

- [x] 2. 修改 updateEmployee 函数同步用户信息
  - [x] 2.1 实现员工信息同步逻辑
    - 获取旧的员工工号
    - 更新员工信息后，同步更新 users 集合中绑定该工号的记录
    - 同步失败时记录日志但不阻止保存
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5_
  - [ ]* 2.2 编写员工信息同步的属性测试
    - **Property 1: 员工信息修改同步**
    - **Validates: Requirements 1.1, 1.2, 1.3, 1.4**

- [x] 3. 修改前端登录逻辑
  - [x] 3.1 修改 checkLoginStatus 函数
    - 改用云函数 getCurrentUser 获取用户数据
    - 增加 employeeId 非空检查
    - _Requirements: 2.2, 2.5, 2.6_
  - [x] 3.2 修改 handleLogin 函数
    - 改用云函数 getCurrentUser 检查用户状态
    - _Requirements: 2.1, 2.5_
  - [x] 3.3 修改 handleEmployeeLogin 函数
    - 改用云函数 bindEmployee 处理绑定
    - _Requirements: 2.3, 2.4_
  - [ ]* 3.4 编写登录逻辑的属性测试
    - **Property 2: 未绑定用户不能自动登录**
    - **Property 5: 已绑定用户自动登录**
    - **Validates: Requirements 2.2, 2.5**

- [x] 4. Checkpoint - 验证修复效果
  - 确保所有测试通过
  - 手动测试：新微信用户打开小程序应显示登录弹窗
  - 手动测试：修改员工信息后"我的"页面应显示最新信息
  - 如有问题请联系用户确认

## Notes

- 任务标记 `*` 的为可选测试任务
- 核心修复在任务1和任务3，任务2是增强功能
- 修改云函数后需要重新上传部署
