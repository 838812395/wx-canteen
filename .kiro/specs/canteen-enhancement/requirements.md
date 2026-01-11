# Requirements Document

## Introduction

本文档定义了机关食堂预约点餐小程序的增强功能需求，包括订阅消息提醒、Excel报表导出、餐次管理、性能优化和用量预测等功能模块。

## Glossary

- **Subscription_Message_Service**: 微信订阅消息服务，用于向用户发送预约提醒通知
- **Excel_Export_Service**: Excel报表导出服务，用于生成和下载订餐统计报表
- **Meal_Config_Service**: 餐次配置服务，用于管理餐次的开放/关闭状态
- **Cache_Service**: 数据缓存服务，用于减少数据库请求提升性能
- **Prediction_Service**: 用量预测服务，基于历史数据预测未来订餐人数
- **Order_System**: 订单系统，现有的订餐核心模块
- **Admin_Panel**: 管理员后台，管理员操作界面
- **Cloud_Function**: 微信云函数，服务端逻辑执行环境

## Requirements

### Requirement 1: 订阅消息提醒

**User Story:** As a 用户, I want 在预约成功后和用餐前收到微信消息提醒, so that 我不会忘记去食堂用餐。

#### Acceptance Criteria

1. WHEN 用户成功提交预约订单, THE Subscription_Message_Service SHALL 发送预约成功通知，包含用餐日期、餐次信息
2. WHEN 用餐日当天早上7:00, THE Subscription_Message_Service SHALL 向当日有预约的用户发送用餐提醒
3. WHEN 用户首次使用预约功能, THE Order_System SHALL 引导用户授权订阅消息
4. IF 用户未授权订阅消息, THEN THE Order_System SHALL 允许正常预约但不发送通知
5. WHEN 管理员查看统计页面, THE Admin_Panel SHALL 显示消息发送成功率统计

### Requirement 2: Excel报表导出

**User Story:** As a 管理员, I want 导出订餐统计数据为Excel文件, so that 我可以进行数据分析和存档。

#### Acceptance Criteria

1. WHEN 管理员在统计页面点击导出按钮, THE Excel_Export_Service SHALL 生成包含指定日期范围订餐数据的Excel文件
2. WHEN 生成Excel文件时, THE Excel_Export_Service SHALL 包含以下字段：日期、餐次、预约人数、员工明细（姓名、部门、工号）
3. WHEN Excel文件生成完成, THE Excel_Export_Service SHALL 将文件上传至云存储并返回下载链接
4. WHEN 用户点击下载链接, THE Excel_Export_Service SHALL 支持直接下载或转发分享
5. IF 导出数据量超过5000条, THEN THE Excel_Export_Service SHALL 分批处理并合并结果

### Requirement 3: 临时关闭餐次预约

**User Story:** As a 管理员, I want 临时关闭某个日期的某个餐次预约, so that 我可以应对食堂临时停餐等特殊情况。

#### Acceptance Criteria

1. WHEN 管理员在管理页面设置关闭某餐次, THE Meal_Config_Service SHALL 保存关闭配置（日期+餐次）
2. WHEN 用户查看点餐页面, THE Order_System SHALL 检查餐次配置并显示已关闭的餐次为不可预约状态
3. WHEN 餐次被关闭时, THE Order_System SHALL 显示关闭原因（如"食堂临时停餐"）
4. WHEN 管理员重新开放餐次, THE Meal_Config_Service SHALL 移除关闭配置
5. WHEN 餐次关闭后有用户已预约, THE Meal_Config_Service SHALL 提示管理员是否通知已预约用户

### Requirement 4: 数据库索引优化

**User Story:** As a 系统, I want 数据库查询使用合适的索引, so that 查询性能得到提升。

#### Acceptance Criteria

1. THE Order_System SHALL 在orders集合上创建复合索引（orderDate + status）
2. THE Order_System SHALL 在orders集合上创建复合索引（_openid + orderDate）
3. THE Order_System SHALL 在employees集合上创建索引（employeeId）
4. WHEN 查询订单列表时, THE Order_System SHALL 使用索引字段进行查询

### Requirement 5: 分页加载历史订单

**User Story:** As a 用户, I want 分页查看我的历史订单, so that 页面加载更快且不会卡顿。

#### Acceptance Criteria

1. WHEN 用户打开我的订单页面, THE Order_System SHALL 首次加载最近20条订单
2. WHEN 用户滚动到页面底部, THE Order_System SHALL 自动加载下一页20条订单
3. WHEN 没有更多订单时, THE Order_System SHALL 显示"没有更多了"提示
4. WHEN 加载订单时, THE Order_System SHALL 显示加载中状态
5. IF 网络请求失败, THEN THE Order_System SHALL 显示重试按钮

### Requirement 6: 数据缓存优化

**User Story:** As a 用户, I want 常用数据被缓存, so that 页面打开更快且减少流量消耗。

#### Acceptance Criteria

1. WHEN 加载菜单数据时, THE Cache_Service SHALL 优先读取本地缓存
2. WHEN 缓存数据超过30分钟, THE Cache_Service SHALL 重新从服务器获取
3. WHEN 用户信息加载后, THE Cache_Service SHALL 缓存用户信息直到退出登录
4. WHEN 管理员修改菜单后, THE Cache_Service SHALL 使相关缓存失效
5. THE Cache_Service SHALL 提供手动刷新功能以强制更新数据

### Requirement 7: 用量预测

**User Story:** As a 管理员/厨师, I want 查看未来几天的预测用餐人数, so that 我可以提前准备食材。

#### Acceptance Criteria

1. WHEN 管理员查看统计页面, THE Prediction_Service SHALL 显示未来3天的预测用餐人数
2. WHEN 计算预测值时, THE Prediction_Service SHALL 基于过去4周同一星期几的历史数据计算平均值
3. WHEN 预测日期为节假日, THE Prediction_Service SHALL 参考历史节假日数据或标记为"无法预测"
4. WHEN 显示预测结果时, THE Prediction_Service SHALL 同时显示预测值和置信区间（如±15%）
5. WHEN 历史数据不足4周时, THE Prediction_Service SHALL 使用可用数据计算并标注"数据不足，仅供参考"
6. THE Prediction_Service SHALL 分别预测早餐、午餐、晚餐的人数
