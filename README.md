# 喵汪账本

两个人用的记账 PWA：每笔账分清「谁花的」和「怎么付的」（支付方式可自定义），支持多币种和每日汇率，可以附照片，有周 / 月 / 年统计、按支付方式统计、信用卡账单期统计和资产统计。界面是原创的线条风小猫小狗。

完整方案见 [docs/PLAN.md](docs/PLAN.md)。

## 现在的进度

- [x] 前端全部页面：明细、记一笔（币种、照片）、统计（周 / 月 / 年 / 信用卡账单期）、支付方式管理、资产、我的 / 设置
- [x] 数据存在手机本地（IndexedDB），第一次打开会放演示数据，可在「我的」里清除
- [x] 汇率直接从 Frankfurter（欧洲央行参考汇率）取
- [ ] 后端：家里的 Mac 上跑的服务、家庭口令、两人同步、照片上传
- [ ] 开机自启、自动备份、部署文档

## 本地开发

需要 Node.js 26（见 `.nvmrc`）和 pnpm。

```bash
nvm use
pnpm install
pnpm dev        # http://localhost:5173 ，同一 Wi-Fi 下 iPhone 也能打开
pnpm test       # 单元测试（金额、算式、账单周期等）
pnpm typecheck
pnpm build      # 产物在 dist/client
pnpm icons      # 重新生成 App 图标
```

局域网用 http 打开时，iOS 不允许离线缓存（Service Worker 需要 HTTPS），其他功能都能用。

## 目录

```
client/   前端（React + TypeScript + Vite + Tailwind）
shared/   前后端共用的纯逻辑：货币、算式、日期、账单周期
scripts/  工具脚本
docs/     方案
```
