# 喵汪账本

两个人用的记账 PWA：每笔账分清「谁花的」和「怎么付的」（支付方式可自定义），支持多币种和每日汇率，可以附照片，有周 / 月 / 年统计、按支付方式统计、信用卡账单期统计、两个人的资产走势，每月订阅到日子自动记，以前的账随时能搜。界面是原创的线条风小猫小狗。

完整方案见 [docs/PLAN.md](docs/PLAN.md)。

## 现在的进度

- [x] 前端全部页面：明细、记一笔（币种、照片）、统计（周 / 月 / 年 / 信用卡账单期）、支付方式管理、资产、我的 / 设置
- [x] 本地优先：数据先存在手机里（IndexedDB），离线照样能记，打开不用等 Mac
- [x] 资产走势（总的 / 每个人 / 共同）、批量更新余额、每月变化
- [x] 每月订阅：设一次，到扣款日自动记一笔
- [x] 搜索：按备注、分类、支付方式、谁花的、金额、日期搜以前所有的账，看一共花了多少
- [x] 后端：家庭口令、两部手机同步、照片上传、自动备份、开机自启（部署见 [docs/DEPLOY.md](docs/DEPLOY.md)）
- [x] 网络：走家里局域网，手机在家连上 Wi-Fi 时同步，出门照常记、回家自动补上（见 [docs/DEPLOY.md](docs/DEPLOY.md#局域网用法现在的方案)）

## 本地开发

需要 Node.js 26（见 `.nvmrc`）和 pnpm。

```bash
nvm use
pnpm install
pnpm dev:server # 后端 http://127.0.0.1:5200（需要 .env，见 .env.example）
pnpm dev        # 前端 http://localhost:5173，/api 自动转给后端；同一网络下 iPhone 也能打开
pnpm test       # 单元测试（金额、算式、账单周期、汇率、资产走势、每月订阅、搜索、同步、口令、照片）
pnpm typecheck
pnpm build      # 前端产物在 dist/client
pnpm start      # 生产模式启动（页面 + 接口一个端口）
pnpm icons      # 重新生成 App 图标
```

部署和常驻见 [docs/DEPLOY.md](docs/DEPLOY.md)。

局域网用 http 打开时，iOS 不允许离线缓存（Service Worker 需要 HTTPS）：账照样存在手机里，但 App 被系统清出后台后，在外面可能打不开页面。

## 目录

```
client/   前端（React + TypeScript + Vite + Tailwind + Dexie）
server/   后端（Node 26 + Hono + node:sqlite），直接运行 TypeScript
shared/   前后端共用的纯逻辑：货币、算式、日期、账单周期
scripts/  图标生成、launchd 服务管理
docs/     方案、部署说明
```
