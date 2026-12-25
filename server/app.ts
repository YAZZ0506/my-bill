// HTTP 路由：一个进程同时提供前端页面和 /api。
import { Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { compress } from 'hono/compress'
import { z } from 'zod'
import { type AppEnv, makeAuth } from './auth.ts'
import { runBackup } from './backup.ts'
import type { Config } from './config.ts'
import { type DB, getMeta } from './db.ts'
import { MAX_PHOTO, MAX_THUMB, PHOTO_ID, isJpeg, photoPath, readIfExists, readStatic, savePhoto } from './files.ts'
import { SyncRequest } from './schemas.ts'
import { sync } from './sync.ts'

export const VERSION = '0.3.0'

const UnlockBody = z.object({ code: z.string().max(200), name: z.string().max(60).default('') })

/** 只允许同源的写请求（防止别的网站借着 Cookie 改数据） */
function sameOrigin(origin: string | undefined, host: string | undefined): boolean {
  if (!origin) return true
  try {
    return new URL(origin).host === host
  } catch {
    return false
  }
}

export function createApp(cfg: Config, db: DB, log: (msg: string) => void = console.log) {
  const app = new Hono<AppEnv>()
  const auth = makeAuth(db, cfg.accessCode, cfg.trustProxy)

  app.use('*', async (c, next) => {
    await next()
    c.header('X-Content-Type-Options', 'nosniff')
    c.header('Referrer-Policy', 'same-origin')
    c.header('X-Frame-Options', 'DENY')
    c.header(
      'Content-Security-Policy',
      "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; " +
        "connect-src 'self' https://api.frankfurter.dev; manifest-src 'self'; worker-src 'self'; frame-ancestors 'none'",
    )
  })

  // 页面和同步数据都是文本，压缩后只有三分之一大；照片本来就压过，不会再压
  app.use('*', compress())

  app.use('/api/*', async (c, next) => {
    if (c.req.method !== 'GET' && c.req.method !== 'HEAD') {
      const host = (cfg.trustProxy && c.req.header('x-forwarded-host')) || c.req.header('host')
      if (!sameOrigin(c.req.header('origin'), host)) return c.json({ error: 'bad origin' }, 403)
    }
    c.header('Cache-Control', 'no-store')
    return next()
  })

  // —— 不需要口令的接口 ——
  app.get('/api/health', (c) => c.json({ ok: true, version: VERSION }))

  app.get('/api/status', (c) =>
    c.json({
      version: VERSION,
      serverId: getMeta(db, 'serverId'),
      protected: auth.protected,
      unlocked: !auth.protected || !!auth.deviceFor(c),
    }),
  )

  app.post('/api/unlock', bodyLimit({ maxSize: 4 * 1024 }), async (c) => {
    const parsed = UnlockBody.safeParse(await c.req.json().catch(() => null))
    if (!parsed.success) return c.json({ error: '格式不对' }, 400)
    const name = parsed.data.name || (c.req.header('user-agent') ?? '').slice(0, 60)
    const result = auth.unlock(c, parsed.data.code, name)
    if (!result.ok) {
      log(`口令错误（${auth.clientIp(c)}）`)
      return c.json({ error: result.error }, result.status)
    }
    log(`新设备已连接：${name}`)
    return c.json({ ok: true })
  })

  // —— 下面的都要先输过口令 ——
  app.use('/api/*', auth.requireDevice)

  app.post('/api/sync', bodyLimit({ maxSize: 8 * 1024 * 1024 }), async (c) => {
    const parsed = SyncRequest.safeParse(await c.req.json().catch(() => null))
    if (!parsed.success) return c.json({ error: '同步请求格式不对' }, 400)
    const result = sync(db, parsed.data)
    if (result.errors.length) log(`同步时有 ${result.errors.length} 条记录格式不对：${JSON.stringify(result.errors.slice(0, 3))}`)
    return c.json(result)
  })

  app.post('/api/photos/:id', bodyLimit({ maxSize: MAX_PHOTO + MAX_THUMB + 64 * 1024 }), async (c) => {
    const id = c.req.param('id')
    if (!PHOTO_ID.test(id)) return c.json({ error: '照片 id 不对' }, 400)
    const body = await c.req.parseBody()
    const full = body.full
    const thumb = body.thumb
    if (!(full instanceof File) || !(thumb instanceof File)) return c.json({ error: '缺少照片文件' }, 400)
    if (full.size > MAX_PHOTO || thumb.size > MAX_THUMB) return c.json({ error: '照片太大' }, 413)
    const fullBytes = new Uint8Array(await full.arrayBuffer())
    const thumbBytes = new Uint8Array(await thumb.arrayBuffer())
    if (!isJpeg(fullBytes) || !isJpeg(thumbBytes)) return c.json({ error: '只接受 JPEG' }, 415)
    await savePhoto(cfg.dataDir, id, fullBytes, thumbBytes)
    return c.json({ ok: true })
  })

  app.get('/api/photos/:id', async (c) => {
    const id = c.req.param('id')
    if (!PHOTO_ID.test(id)) return c.json({ error: '照片 id 不对' }, 400)
    const size = c.req.query('size') === 'thumb' ? 'thumb' : 'full'
    const bytes = await readIfExists(photoPath(cfg.dataDir, id, size))
    if (!bytes) return c.json({ error: '照片还没传上来' }, 404)
    return c.body(bytes as Uint8Array<ArrayBuffer>, 200, {
      'Content-Type': 'image/jpeg',
      'Cache-Control': 'private, max-age=31536000, immutable',
    })
  })

  app.get('/api/devices', (c) => {
    const rows = db
      .prepare('select id, name, created_at, last_seen_at from devices where revoked = 0 order by last_seen_at desc')
      .all() as { id: string; name: string; created_at: number; last_seen_at: number }[]
    const me = c.get('device')?.id
    return c.json(rows.map((r) => ({ id: r.id, name: r.name, createdAt: r.created_at, lastSeenAt: r.last_seen_at, current: r.id === me })))
  })

  app.delete('/api/devices/:id', (c) => {
    db.prepare('update devices set revoked = 1 where id = ?').run(c.req.param('id'))
    return c.json({ ok: true })
  })

  app.post('/api/backup', async (c) => {
    const file = await runBackup(db, cfg)
    log(`手动备份：${file}`)
    return c.json({ ok: true, at: Date.now() })
  })

  app.get('/api/backup', (c) => c.json({ lastBackupAt: Number(getMeta(db, 'lastBackupAt') ?? 0) || null }))

  app.all('/api/*', (c) => c.json({ error: 'not found' }, 404))

  // —— 前端页面 ——
  app.get('*', async (c) => {
    const path = new URL(c.req.url).pathname
    const file = path !== '/' && (await readStatic(cfg.staticDir, path))
    if (file) {
      const immutable = path.startsWith('/assets/')
      return c.body(file.body as Uint8Array<ArrayBuffer>, 200, {
        'Content-Type': file.type,
        'Cache-Control': immutable ? 'public, max-age=31536000, immutable' : 'no-cache',
      })
    }
    // 单页应用：其他路径都返回 index.html
    const index = await readStatic(cfg.staticDir, '/index.html')
    if (!index) return c.text('前端还没构建：先运行 pnpm build', 503)
    return c.body(index.body as Uint8Array<ArrayBuffer>, 200, { 'Content-Type': index.type, 'Cache-Control': 'no-cache' })
  })

  app.onError((err, c) => {
    log(`出错：${c.req.method} ${c.req.path} ${err.stack ?? err.message}`)
    return c.json({ error: '服务器出错了' }, 500)
  })

  return app
}
