// 家庭口令：每部手机输对一次口令，换一个长期有效的设备凭证（httpOnly Cookie），之后不再问。
// 服务器只存口令和凭证的哈希。改了口令，所有设备都要重新输一次。
import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto'
import { getConnInfo } from '@hono/node-server/conninfo'
import type { Context, MiddlewareHandler } from 'hono'
import { deleteCookie, getCookie, setCookie } from 'hono/cookie'
import type { DB } from './db.ts'

export const COOKIE = 'mw_device'
/** 浏览器规定 Cookie 最长 400 天；设备每次连上来时会续期，所以常用的手机永远不用重输 */
const COOKIE_MAX_AGE = 400 * 24 * 3600
const WINDOW_MS = 15 * 60 * 1000
const MAX_FAILURES = 8

export interface DeviceRow {
  id: string
  token_hash: string
  code_hash: string
  name: string
  created_at: number
  last_seen_at: number
  revoked: number
}

export type AppEnv = { Variables: { device: DeviceRow | null } }

const sha = (s: string) => createHash('sha256').update(s).digest('hex')

export function makeAuth(db: DB, accessCode: string, trustProxy: boolean) {
  const codeHash = accessCode ? sha(`miaowang:${accessCode}`) : null
  const failures = new Map<string, number[]>()

  const clientIp = (c: Context): string => {
    if (trustProxy) {
      const forwarded = c.req.header('cf-connecting-ip') ?? c.req.header('x-forwarded-for')?.split(',')[0]?.trim()
      if (forwarded) return forwarded
    }
    try {
      return getConnInfo(c).remote.address ?? 'unknown'
    } catch {
      return 'unknown'
    }
  }

  const isHttps = (c: Context): boolean =>
    new URL(c.req.url).protocol === 'https:' || (trustProxy && c.req.header('x-forwarded-proto') === 'https')

  const issueCookie = (c: Context, token: string) =>
    setCookie(c, COOKIE, token, { httpOnly: true, sameSite: 'Lax', secure: isHttps(c), path: '/', maxAge: COOKIE_MAX_AGE })

  const deviceFor = (c: Context): DeviceRow | null => {
    const token = getCookie(c, COOKIE)
    if (!token || !codeHash) return null
    const row = db.prepare('select * from devices where token_hash = ? and revoked = 0').get(sha(token)) as DeviceRow | undefined
    if (!row || row.code_hash !== codeHash) return null
    const now = Date.now()
    if (now - row.last_seen_at > 3600_000) {
      db.prepare('update devices set last_seen_at = ? where id = ?').run(now, row.id)
      issueCookie(c, token)
    }
    return row
  }

  const recentFailures = (ip: string): number[] => {
    const now = Date.now()
    const list = (failures.get(ip) ?? []).filter((t) => now - t < WINDOW_MS)
    if (list.length) failures.set(ip, list)
    else failures.delete(ip)
    return list
  }

  /** 输口令：成功时发设备凭证 */
  const unlock = (c: Context, code: string, name: string): { ok: true } | { ok: false; status: 400 | 401 | 429; error: string } => {
    if (!codeHash) return { ok: true }
    const ip = clientIp(c)
    if (recentFailures(ip).length >= MAX_FAILURES) return { ok: false, status: 429, error: '试错太多次了，过 15 分钟再试' }
    const given = Buffer.from(sha(`miaowang:${code.trim()}`))
    const expected = Buffer.from(codeHash)
    if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
      failures.set(ip, [...recentFailures(ip), Date.now()])
      return { ok: false, status: 401, error: '口令不对' }
    }
    failures.delete(ip)
    const token = randomBytes(32).toString('base64url')
    const now = Date.now()
    db.prepare('insert into devices (id, token_hash, code_hash, name, created_at, last_seen_at) values (?, ?, ?, ?, ?, ?)').run(
      randomUUID(),
      sha(token),
      codeHash,
      name.slice(0, 60),
      now,
      now,
    )
    issueCookie(c, token)
    return { ok: true }
  }

  const requireDevice: MiddlewareHandler<AppEnv> = async (c, next) => {
    if (!codeHash) {
      c.set('device', null)
      return next()
    }
    const device = deviceFor(c)
    if (!device) {
      deleteCookie(c, COOKIE, { path: '/' })
      return c.json({ error: 'locked' }, 401)
    }
    c.set('device', device)
    return next()
  }

  return { protected: !!codeHash, deviceFor, unlock, requireDevice, clientIp }
}
