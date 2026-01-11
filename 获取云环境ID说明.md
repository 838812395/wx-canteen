# 如何获取正确的云环境ID

## 方法一：在微信开发者工具中获取

1. 打开微信开发者工具
2. 点击顶部工具栏的 **"云开发"** 按钮（云朵图标）
3. 点击左侧菜单的 **"设置"**
4. 在"环境设置"页面，可以看到：
   - 环境名称（如：production）
   - 环境ID（如：cloud1-xxxxx）← 这个就是需要的
5. 复制环境ID

## 方法二：在微信公众平台获取

1. 登录 https://mp.weixin.qq.com/
2. 进入"开发" → "开发管理" → "开发设置"
3. 找到"云开发"板块
4. 查看环境列表，复制环境ID

## 环境ID格式说明

正确的环境ID格式通常是：
- `cloud1-xxxxxxxxx` （数字1）
- `prod-xxxxxxxxx`
- `test-xxxxxxxxx`

注意：不是环境名称，而是环境ID！

## 常见错误

❌ 错误：填写环境名称（如：production）
✅ 正确：填写环境ID（如：cloud1-0gpfw2iqebbbd61f）

## 配置位置

需要在 `miniprogram/app.js` 文件中配置：

```javascript
wx.cloud.init({
  env: "你的环境ID", // 填写环境ID，不是环境名称
  traceUser: true
});
```

## 留空使用默认环境

如果你只有一个云环境，也可以留空：

```javascript
wx.cloud.init({
  env: "", // 留空自动使用第一个环境
  traceUser: true
});
```
