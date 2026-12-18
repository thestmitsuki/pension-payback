# 隐私与安全 / Security & Privacy

本项目是一个**纯前端静态站点**：没有后端、没有账号、没有分析统计，也没有第三方运行时依赖。

## 数据处理

- 年龄、缴费、退休、预期寿命、账单抬头等输入只存在于当前页面的内存中；刷新即清空。
- 不使用 Cookie、`localStorage`、`sessionStorage`、IndexedDB、Service Worker。
- 页面不发起 `fetch`、`XMLHttpRequest`、WebSocket 等请求；不加载第三方脚本、样式、字体、图片、统计或广告。
- 唯一的网络请求是浏览器为加载本仓库自身的静态文件（HTML / CSS / JS）而发起的请求。
- 海报 PNG 由浏览器 Canvas 在本地绘制；下载文件中的“账单抬头”来自用户输入，请勿在共享设备上填写真实身份信息。

## 防泄漏加固

- `index.html` 中设置了严格的 **Content-Security-Policy**（`default-src 'none'`；仅允许同源脚本/样式、`data:`/`blob:` 图像；`connect-src 'none'`；禁止表单提交、内嵌框架、插件与外部对象）。
- 设置了 **`Referrer-Policy: no-referrer`**，页面不会向任何外部地址发送来源信息。
- 仓库内不含开发机路径、账号名、邮箱、统计数据或第三方资源；`styles.css`、`model.js`、`app.js` 均为本地文件。
- 如果部署平台支持响应头（例如自建服务器或 CDN），建议额外设置 `X-Content-Type-Options: nosniff`、`Referrer-Policy: no-referrer` 与 `Permissions-Policy`；GitHub Pages 会自动提供其标准响应头。
- 如果你的 fork 增加了统计、分析、外部字体、CDN 或后端，请同步更新本文件与 README 的隐私说明。

## 仓库卫生

- 不要提交 `.env`、密钥、令牌、浏览器配置、带个人信息的截图或日志；`.gitignore` 已包含常见本地文件与密钥模式。
- GitHub Pages 可能按其自身政策记录标准访问日志；这部分不由本项目控制。
- 建议在 GitHub 开启 **Secret scanning** 与 **Private vulnerability reporting**。

## 报告问题

- 如发现隐私泄漏、脚本注入、意外数据发送或供应链风险，请使用仓库 **Security** 标签页中的 **Report a vulnerability** 私下报告，不要在公开 Issue 中粘贴个人信息或敏感截图。
- 报告前请先脱敏（删除姓名、路径、令牌、截图中的个人信息）。

## 范围

- **在范围内**：源码/资源中意外残留的个人或机器信息、意外网络请求、XSS/脚本注入、导出内容泄漏、依赖或构建脚本的供应链风险。
- **不在范围内**：精算模型的准确性（见 README 的模型假设与已知限制）、托管平台自身的安全策略、用户浏览器扩展或本机环境问题。
