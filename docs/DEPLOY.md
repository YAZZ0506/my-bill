# 部署到家里的 Mac

一个 Node 进程同时提供页面和接口，默认只监听本机 `127.0.0.1:5200`，由隧道或反向代理对外提供 HTTPS。

## 第一次安装

```bash
cd ~/MyProjects/FianceRecordAPP
nvm use                 # Node.js 26（.nvmrc）
pnpm install
cp .env.example .env    # 然后编辑 .env，至少填 ACCESS_CODE（家庭口令）
pnpm build              # 构建前端到 dist/client
pnpm service install    # 用 launchd 常驻：Mac 登录后自动启动、崩溃自动重启
pnpm service status     # 看看是否正常
```

打开 `http://127.0.0.1:5200` 应该能看到输口令的页面。

## 日常

| 做什么 | 命令 |
|---|---|
| 更新代码后重新部署 | `git pull && pnpm install && pnpm release` |
| 看运行状态 | `pnpm service status` |
| 看日志 | `pnpm service logs`（日志在 `~/Library/Logs/miaowang-ledger.log`） |
| 重启 | `pnpm service restart` |
| 卸载服务（数据不动） | `pnpm service uninstall` |

手机上不用重装：页面更新后，下次打开会提示「有新版本」，点「刷新」就好。

## 配置（.env）

| 变量 | 默认 | 说明 |
|---|---|---|
| `ACCESS_CODE` | 空 | 家庭口令。每部手机输一次；改了口令并重启后，所有设备都要重输。留空表示不设防 |
| `HOST` | `127.0.0.1` | 用隧道/本机反向代理时保持默认；想在局域网里直接用手机访问时改成 `0.0.0.0` |
| `PORT` | `5200` | |
| `DATA_DIR` | `./data` | 数据库 `ledger.db` 和照片 `photos/` 都在这里 |
| `BACKUP_DIR` | `DATA_DIR/backups` | 可以设成 iCloud 云盘里的文件夹，多一份异地备份 |
| `TLS_CERT` / `TLS_KEY` | 空 | 想让服务自己跑 HTTPS 时填证书和私钥路径 |
| `TRUST_PROXY` | 监听本机时为是 | 是否信任 `X-Forwarded-For` / `X-Forwarded-Proto` |

## 局域网用法（现在的方案）

不买域名、不开隧道：手机在家连上 Wi-Fi 时直接访问 Mac，出门时只记在手机里，回家后自动同步（打开 App、切回前台时会试一次，开着时每分钟试一次）。

1. `.env` 里设 `HOST=0.0.0.0`，然后 `pnpm service restart`。
2. 手机 Safari 打开 `http://Mac的本地主机名.local:5200`（「系统设置 → 通用 → 共享」最下面能看到本地主机名），输口令，再添加到主屏幕。用 `.local` 名字比用 IP 稳：路由器给 Mac 换了 IP 也不用重新添加。
3. Mac 开着防火墙的话，第一次会问是否允许 node 接收连接，选允许。

出门时 App 里「我的 → 同步状态」会显示「未连上 Mac」和上次同步的时间，这是正常的。另一部手机拍的照片：在家同步时会把缩略图存到本机，看过的原图也会存下来，出门也能看。

**用 http 打开的限制**：iOS 只给 https 网页做离线缓存。账不会丢（都在手机里），但 App 被系统清出后台后，在外面点图标可能打不开页面，要回家连上 Wi-Fi 才行。想在外面也随时能打开，需要 https：给 Mac 配一张两部手机都信任的证书（填 `.env` 的 `TLS_CERT` / `TLS_KEY`，手机上安装并信任对应的根证书）。

## 走域名时的网络对接要求（备用）

1. 对外必须是 **HTTPS，证书受信任**：iOS 上离线缓存和登录 Cookie 都依赖它。
2. 把整个域名（所有路径）转发到 `http://127.0.0.1:5200`。
3. 照片上传一次几 MB，代理的请求体上限至少 20MB。

用 Cloudflare Tunnel 的话，大致是：

```bash
brew install cloudflared
cloudflared tunnel login
cloudflared tunnel create miaowang
cloudflared tunnel route dns miaowang zhang.你的域名
cloudflared tunnel run --url http://127.0.0.1:5200 miaowang   # 试跑；常驻用 cloudflared service install
```

## 手机上安装

1. Safari 打开 `https://你的域名`
2. 输家庭口令（只输一次）→ 选「我是喵喵 / 我是汪汪」
3. 分享 → 添加到主屏幕

第一部手机连上时会自动清掉演示数据；之前自己记过的账会传到 Mac 上。

## 备份与恢复

- 服务每小时检查一次，距离上次备份超过一天就自动备份：数据库保留最近 30 份，更早的每月留一份（最多 12 个月）；照片增量复制。
- 「我的 → 立即备份到 Mac」可以手动备份。
- 恢复：`pnpm service uninstall`，把 `BACKUP_DIR/db/` 里想要的那份复制成 `DATA_DIR/ledger.db`（删掉旁边的 `ledger.db-wal`、`ledger.db-shm`），照片从 `BACKUP_DIR/photos/` 拷回 `DATA_DIR/photos/`，再 `pnpm service install`。手机下次同步时会发现数据库换过，自动把本机的数据重新推一遍补齐。

## Mac 一直开着

- 「系统设置 → 电池 → 选项」里打开「使用电源适配器时防止自动睡眠」，插着电；没接显示器时盖子要开着。
- 开了 FileVault 的话，重启后要有人登录一次，服务才会起来（launchd 用户服务在登录后启动）。
- 自动安装系统更新可能会重启，建议改成手动。
