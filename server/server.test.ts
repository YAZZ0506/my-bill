import { copyFileSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { backup } from 'node:sqlite'
import { gunzipSync } from 'node:zlib'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createApp } from './app.ts'
import { pickExpired } from './backup.ts'
import { loadConfig } from './config.ts'
import { openDb } from './db.ts'

let dir: string
const silent = () => {}

function setup(accessCode = 'meow-woof') {
  const cfg = { ...loadConfig({}), dataDir: dir, backupDir: join(dir, 'backups'), staticDir: join(dir, 'static'), accessCode }
  const db = openDb(':memory:')
  return { app: createApp(cfg, db, silent), db }
}

type App = ReturnType<typeof setup>['app']

async function unlock(app: App, code = 'meow-woof'): Promise<string> {
  const res = await app.request('/api/unlock', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code, name: 'test' }) })
  expect(res.status).toBe(200)
  const cookie = res.headers.get('set-cookie') ?? ''
  return cookie.split(';')[0]
}

const post = (app: App, path: string, cookie: string, body: unknown) =>
  app.request(path, { method: 'POST', headers: { 'content-type': 'application/json', cookie }, body: JSON.stringify(body) })

const expense = (id: string, updatedAt: number, extra: Record<string, unknown> = {}) => ({
  id,
  createdAt: 1,
  updatedAt,
  deleted: 0,
  dirty: 1,
  amount: 1250,
  currency: 'USD',
  fxRate: 1,
  fxDate: null,
  fxStatus: 'base',
  amountUsd: 1250,
  spenderId: 'm-miao',
  methodId: 'pm-card-wang',
  categoryId: 'c-food',
  date: '2026-12-10',
  note: '拉面',
  createdBy: 'm-miao',
  ...extra,
})

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'miaowang-'))
})
afterEach(() => {
  rmSync(dir, { recursive: true, force: true })
})

describe('家庭口令', () => {
  it('没输口令不能同步，输错不发凭证，输对之后一直有效', async () => {
    const { app } = setup()
    const status = await (await app.request('/api/status')).json()
    expect(status).toMatchObject({ protected: true, unlocked: false })

    expect((await post(app, '/api/sync', '', { since: 0, changes: {} })).status).toBe(401)
    const wrong = await post(app, '/api/unlock', '', { code: 'nope' })
    expect(wrong.status).toBe(401)
    expect(wrong.headers.get('set-cookie')).toBeNull()

    const cookie = await unlock(app)
    expect(cookie).toMatch(/^mw_device=/)
    const ok = await app.request('/api/status', { headers: { cookie } })
    expect(await ok.json()).toMatchObject({ unlocked: true })
    expect((await post(app, '/api/sync', cookie, { since: 0, changes: {} })).status).toBe(200)
  })

  it('连续输错会被限流', async () => {
    const { app } = setup()
    for (let i = 0; i < 8; i++) expect((await post(app, '/api/unlock', '', { code: 'x' })).status).toBe(401)
    expect((await post(app, '/api/unlock', '', { code: 'meow-woof' })).status).toBe(429)
  })

  it('不设口令时直接可用', async () => {
    const { app } = setup('')
    expect(await (await app.request('/api/status')).json()).toMatchObject({ protected: false, unlocked: true })
    expect((await post(app, '/api/sync', '', { since: 0, changes: {} })).status).toBe(200)
  })

  it('拒绝别的网站发来的写请求', async () => {
    const { app } = setup('')
    const res = await app.request('/api/sync', {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: 'https://evil.example', host: 'localhost' },
      body: JSON.stringify({ since: 0, changes: {} }),
    })
    expect(res.status).toBe(403)
  })
})

describe('同步', () => {
  it('一部手机记的账，另一部手机能拉到；本地专用字段不上传', async () => {
    const { app } = setup()
    const a = await unlock(app)
    const b = await unlock(app)
    const pushed = await (await post(app, '/api/sync', a, { since: 0, changes: { expenses: [expense('e1', 100, { demo: 0 })] } })).json()
    expect(pushed.accepted).toBe(1)

    const pulled = await (await post(app, '/api/sync', b, { since: 0, changes: {} })).json()
    expect(pulled.changes.expenses).toHaveLength(1)
    expect(pulled.changes.expenses[0]).toMatchObject({ id: 'e1', note: '拉面' })
    expect(pulled.changes.expenses[0]).not.toHaveProperty('dirty')
    expect(pulled.changes.expenses[0]).not.toHaveProperty('demo')

    const again = await (await post(app, '/api/sync', b, { since: pulled.cursor, changes: {} })).json()
    expect(again.changes).toEqual({})
  })

  it('同一条账两边都改了：新的赢，旧的改动会拿回服务器上的版本', async () => {
    const { app } = setup('')
    await post(app, '/api/sync', '', { since: 0, changes: { expenses: [expense('e1', 200, { note: '新的' })] } })
    const stale = await (await post(app, '/api/sync', '', { since: 99, changes: { expenses: [expense('e1', 150, { note: '旧的' })] } })).json()
    expect(stale.rejected).toBe(1)
    expect(stale.changes.expenses[0].note).toBe('新的')
  })

  it('删除会同步过去；格式不对的记录不会存', async () => {
    const { app } = setup('')
    await post(app, '/api/sync', '', { since: 0, changes: { expenses: [expense('e1', 100)] } })
    const res = await (
      await post(app, '/api/sync', '', { since: 0, changes: { expenses: [expense('e1', 300, { deleted: 1 }), expense('bad', 1, { currency: 'EUR' })] } })
    ).json()
    expect(res.errors).toHaveLength(1)
    expect(res.changes.expenses).toHaveLength(1)
    expect(res.changes.expenses[0]).toMatchObject({ id: 'e1', deleted: 1 })
  })

  it('每月订阅能同步；两部手机各自动记了同一笔，合成一条，删掉之后不会被另一部手机记回来', async () => {
    const { app } = setup('')
    const sub = { id: 's1', createdAt: 1, updatedAt: 5, deleted: 0, name: 'Netflix', amount: 1549, currency: 'USD', day: 5, spenderId: 'm-miao', methodId: null, categoryId: 'c-other', startDate: '2026-11-05', stoppedAt: null, createdBy: null }
    const auto = expense('sub-s1-2026-12', 100, { subscriptionId: 's1', note: 'Netflix' })
    const a = await (await post(app, '/api/sync', '', { since: 0, changes: { subscriptions: [sub], expenses: [auto] } })).json()
    expect(a).toMatchObject({ accepted: 2, errors: [] })
    const b = await (await post(app, '/api/sync', '', { since: 0, changes: { expenses: [auto] } })).json()
    expect(b.changes.subscriptions).toEqual([sub])
    expect(b.changes.expenses).toHaveLength(1)

    await post(app, '/api/sync', '', { since: b.cursor, changes: { expenses: [{ ...auto, deleted: 1, updatedAt: 200 }] } })
    const late = await (await post(app, '/api/sync', '', { since: 0, changes: { expenses: [auto] } })).json()
    expect(late.rejected).toBe(1)
    expect(late.changes.expenses).toMatchObject([{ id: 'sub-s1-2026-12', deleted: 1 }])
  })

  it('数据库换过时，手机从头拉', async () => {
    const { app } = setup('')
    const first = await (await post(app, '/api/sync', '', { since: 0, changes: { expenses: [expense('e1', 100)] } })).json()
    const res = await (await post(app, '/api/sync', '', { since: first.cursor, serverId: 'another-server', changes: {} })).json()
    expect(res.changes.expenses).toHaveLength(1)
  })

  it('还原同一份备份两次，每次都用新的同步身份，并从头拉取', async () => {
    const { app, db } = setup('')
    const first = await (await post(app, '/api/sync', '', { since: 0, changes: { expenses: [expense('before', 100)] } })).json()
    expect((await post(app, '/api/backup', '', {})).status).toBe(200)
    const backupDir = join(dir, 'backups', 'db')
    const [snapshot] = readdirSync(backupDir)
    const latest = await (
      await post(app, '/api/sync', '', {
        since: first.cursor,
        serverId: first.serverId,
        changes: { expenses: [expense('after', 200)] },
      })
    ).json()
    expect(latest.serverId).toBe(first.serverId)

    let checkpoint = latest
    for (const n of [1, 2]) {
      const path = join(dir, `restored-${n}.db`)
      copyFileSync(join(backupDir, snapshot), path)
      const restored = openDb(path)
      try {
        const restoredApp = createApp({ ...loadConfig({}), accessCode: '' }, restored, silent)
        const res = await (
          await post(restoredApp, '/api/sync', '', { since: checkpoint.cursor, serverId: checkpoint.serverId, changes: {} })
        ).json()
        expect(res.serverId).not.toBe(checkpoint.serverId)
        expect(res.changes.expenses.map((row: { id: string }) => row.id)).toEqual(['before'])
        checkpoint = res
      } finally {
        restored.close()
      }
    }
    db.close()
  })

  it('打开仍携带原同步身份的旧版备份时换一次身份，正常重启时保留新身份', async () => {
    const { app, db } = setup('')
    const original = await (await post(app, '/api/sync', '', { since: 0, changes: { expenses: [expense('e1', 100)] } })).json()
    // v1 与当前表结构相同，只是不清理同步身份。
    db.exec('pragma user_version = 1')
    const path = join(dir, 'legacy.db')
    await backup(db, path)
    db.close()

    let serverId: string | undefined
    for (const n of [1, 2]) {
      const restored = openDb(path)
      try {
        const restoredApp = createApp({ ...loadConfig({}), accessCode: '' }, restored, silent)
        const res = await (
          await post(restoredApp, '/api/sync', '', { since: original.cursor, serverId: original.serverId, changes: {} })
        ).json()
        expect(res.serverId).not.toBe(original.serverId)
        expect(res.changes.expenses).toHaveLength(1)
        if (n === 1) serverId = res.serverId
        else expect(res.serverId).toBe(serverId)
      } finally {
        restored.close()
      }
    }
  })
})

describe('照片', () => {
  it('上传 JPEG 之后能取回原图和缩略图，不是 JPEG 的拒收', async () => {
    const { app } = setup('')
    const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3])
    const form = new FormData()
    form.set('full', new File([jpeg], 'a.jpg', { type: 'image/jpeg' }))
    form.set('thumb', new File([jpeg.slice(0, 5)], 'a.thumb.jpg', { type: 'image/jpeg' }))
    expect((await app.request('/api/photos/abcd1234-0000', { method: 'POST', body: form })).status).toBe(200)

    const full = await app.request('/api/photos/abcd1234-0000')
    expect(full.headers.get('content-type')).toBe('image/jpeg')
    expect(new Uint8Array(await full.arrayBuffer())).toEqual(jpeg)
    const thumb = await app.request('/api/photos/abcd1234-0000?size=thumb')
    expect((await thumb.arrayBuffer()).byteLength).toBe(5)

    const bad = new FormData()
    bad.set('full', new File([new Uint8Array([1, 2, 3, 4])], 'x.png'))
    bad.set('thumb', new File([new Uint8Array([1, 2, 3, 4])], 'x.png'))
    expect((await app.request('/api/photos/abcd1234-0001', { method: 'POST', body: bad })).status).toBe(415)
    expect((await app.request('/api/photos/..%2F..%2Fetc')).status).toBe(400)
    expect((await app.request('/api/photos/abcd1234-9999')).status).toBe(404)
  })
})

describe('其他', () => {
  it('前端还没构建时提示先 build', async () => {
    const { app } = setup('')
    const res = await app.request('/stats')
    expect(res.status).toBe(503)
  })

  it('页面和同步数据压缩后再传，照片不再压；压缩不影响发凭证', async () => {
    const { app } = setup()
    const js = 'console.log("喵汪账本")\n'.repeat(200)
    mkdirSync(join(dir, 'static', 'assets'), { recursive: true })
    writeFileSync(join(dir, 'static', 'assets', 'index.js'), js)
    const headers = { 'accept-encoding': 'gzip, deflate, br' }

    const res = await app.request('/assets/index.js', { headers })
    expect(res.headers.get('content-encoding')).toBe('gzip')
    expect(res.headers.get('cache-control')).toContain('immutable')
    const body = Buffer.from(await res.arrayBuffer())
    expect(body.byteLength).toBeLessThan(js.length / 3)
    expect(gunzipSync(body).toString()).toBe(js)
    expect(await (await app.request('/assets/index.js')).text()).toBe(js)

    const unlocked = await app.request('/api/unlock', { method: 'POST', headers: { ...headers, 'content-type': 'application/json' }, body: JSON.stringify({ code: 'meow-woof', name: 'test' }) })
    const cookie = (unlocked.headers.get('set-cookie') ?? '').split(';')[0]
    expect(cookie).toMatch(/^mw_device=/)

    const jpeg = new Uint8Array([0xff, 0xd8, 0xff, ...new Uint8Array(4000)])
    const form = new FormData()
    form.set('full', new File([jpeg], 'a.jpg'))
    form.set('thumb', new File([jpeg], 'a.thumb.jpg'))
    await app.request('/api/photos/abcd1234-0000', { method: 'POST', headers: { cookie }, body: form })
    const photo = await app.request('/api/photos/abcd1234-0000', { headers: { ...headers, cookie } })
    expect(photo.headers.get('content-encoding')).toBeNull()
    expect((await photo.arrayBuffer()).byteLength).toBe(jpeg.byteLength)
  })

  it('备份保留最近 30 份，更早的每月留一份', () => {
    const names: string[] = []
    for (let m = 1; m <= 12; m++) for (let d = 1; d <= 28; d += 3) names.push(`ledger-2026${String(m).padStart(2, '0')}${String(d).padStart(2, '0')}-030000.db`)
    const expired = new Set(pickExpired(names))
    const kept = names.filter((n) => !expired.has(n)).sort()
    expect(kept.slice(-30)).toEqual([...names].sort().slice(-30))
    expect(kept.length).toBeLessThanOrEqual(30 + 12)
    expect(kept).toContain('ledger-20260101-030000.db')
  })
})
