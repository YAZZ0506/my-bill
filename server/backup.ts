// 自动备份：数据库每天一份（保留最近 30 份，更早的每月留 1 份、最多 12 个月），照片增量复制。
import { randomUUID } from 'node:crypto'
import { cp, mkdir, readdir, rename, rm } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync, backup } from 'node:sqlite'
import type { Config } from './config.ts'
import { type DB, getMeta, setMeta } from './db.ts'

const KEEP_RECENT = 30
const KEEP_MONTHS = 12
const DAY = 24 * 3600_000

function stamp(d = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`
}

/** 留最近 30 份；再往前每个月只留最早的一份，最多 12 个月 */
export function pickExpired(names: string[]): string[] {
  const sorted = names.filter((n) => /^ledger-\d{8}-\d{6}\.db$/.test(n)).sort().reverse()
  const older = sorted.slice(KEEP_RECENT)
  const keepMonthly = new Map<string, string>()
  for (const n of older) keepMonthly.set(n.slice(7, 13), n) // 倒序遍历，最后留下的是当月最早的
  const monthly = new Set([...keepMonthly.values()].sort().reverse().slice(0, KEEP_MONTHS))
  return older.filter((n) => !monthly.has(n))
}

export async function runBackup(db: DB, cfg: Config): Promise<string> {
  const dir = join(cfg.backupDir, 'db')
  await mkdir(dir, { recursive: true })
  const file = join(dir, `ledger-${stamp()}.db`)
  const tmp = `${file}.${randomUUID()}.tmp`
  try {
    await backup(db, tmp)
    const snapshot = new DatabaseSync(tmp)
    try {
      // 不把运行中的同步身份写进备份。同一份备份每次恢复都会由 openDb 生成新身份。
      snapshot.prepare("delete from meta where key = 'serverId'").run()
    } finally {
      snapshot.close()
    }
    await rename(tmp, file)
  } finally {
    await rm(tmp, { force: true })
  }
  for (const name of pickExpired(await readdir(dir))) await rm(join(dir, name), { force: true })
  const photos = join(cfg.dataDir, 'photos')
  if (existsSync(photos)) {
    await cp(photos, join(cfg.backupDir, 'photos'), { recursive: true, force: false, errorOnExist: false })
  }
  setMeta(db, 'lastBackupAt', String(Date.now()))
  return file
}

/** 每小时看一眼，距离上次备份超过一天就备份（不依赖本机时区） */
export function scheduleBackups(db: DB, cfg: Config, log: (msg: string) => void): () => void {
  let running = false
  const check = async () => {
    if (running) return
    const last = Number(getMeta(db, 'lastBackupAt') ?? 0)
    if (Date.now() - last < DAY) return
    running = true
    try {
      log(`已备份：${await runBackup(db, cfg)}`)
    } catch (err) {
      log(`备份失败：${err instanceof Error ? err.message : String(err)}`)
    } finally {
      running = false
    }
  }
  const first = setTimeout(check, 60_000)
  const timer = setInterval(check, 3600_000)
  return () => {
    clearTimeout(first)
    clearInterval(timer)
  }
}
