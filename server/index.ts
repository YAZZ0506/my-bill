// 启动入口：node server/index.ts
import { readFileSync } from 'node:fs'
import { createServer as createHttpsServer } from 'node:https'
import { join } from 'node:path'
import { serve } from '@hono/node-server'
import { VERSION, createApp } from './app.ts'
import { scheduleBackups } from './backup.ts'
import { loadConfig, loadEnvFile } from './config.ts'
import { openDb } from './db.ts'

const log = (msg: string) => console.log(`[${new Date().toISOString()}] ${msg}`)

loadEnvFile()
const cfg = loadConfig()
const db = openDb(join(cfg.dataDir, 'ledger.db'))
const app = createApp(cfg, db, log)

if (!cfg.accessCode) log('⚠️ 没有设置 ACCESS_CODE：任何能访问到这个地址的人都能看到账本。只有网络层已经限制了访问时才这样用。')

const tls = cfg.tlsCert && cfg.tlsKey ? { cert: readFileSync(cfg.tlsCert), key: readFileSync(cfg.tlsKey) } : null
const server = serve(
  {
    fetch: app.fetch,
    port: cfg.port,
    hostname: cfg.host,
    ...(tls ? { createServer: createHttpsServer, serverOptions: tls } : {}),
  },
  (info) => log(`喵汪账本 v${VERSION} 已启动：${tls ? 'https' : 'http'}://${cfg.host}:${info.port}（数据目录 ${cfg.dataDir}）`),
)

const stopBackups = scheduleBackups(db, cfg, log)

const shutdown = (signal: string) => {
  log(`收到 ${signal}，正在退出`)
  stopBackups()
  server.close(() => {
    db.close()
    process.exit(0)
  })
  setTimeout(() => process.exit(0), 5000).unref()
}
process.on('SIGINT', () => shutdown('SIGINT'))
process.on('SIGTERM', () => shutdown('SIGTERM'))
