// SQLite（Node 自带的 node:sqlite）。所有要同步的数据都以 JSON 文档存在 records 表里，
// 按「类型 + id」区分；每次写入分配一个全局递增的版本号，手机按版本号增量拉取。
import { randomUUID } from 'node:crypto'
import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

const MIGRATIONS: string[] = [
  `create table records (
     kind text not null,
     id text not null,
     data text not null,
     updated_at integer not null,
     deleted integer not null default 0,
     version integer not null,
     primary key (kind, id)
   );
   create index records_version on records(version);
   create table devices (
     id text primary key,
     token_hash text not null unique,
     code_hash text not null,
     name text not null default '',
     created_at integer not null,
     last_seen_at integer not null,
     revoked integer not null default 0
   );
   create table meta (key text primary key, value text not null);`,
  // 旧备份仍带着原库身份；首次打开任意旧库时，都让手机重新核对一次。
  `delete from meta where key = 'serverId';`,
]

export type DB = DatabaseSync

export function openDb(path: string): DB {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true })
  const db = new DatabaseSync(path)
  db.exec('pragma journal_mode = wal; pragma synchronous = normal; pragma busy_timeout = 5000;')
  const current = Number((db.prepare('pragma user_version').get() as { user_version: number }).user_version)
  for (let v = current; v < MIGRATIONS.length; v++) {
    transaction(db, () => {
      db.exec(MIGRATIONS[v])
      db.exec(`pragma user_version = ${v + 1}`)
    })
  }
  // 每个数据库有一个随机 id：如果数据库被换掉（比如从备份恢复），手机能发现并重新全量同步
  if (!getMeta(db, 'serverId')) setMeta(db, 'serverId', randomUUID())
  return db
}

export function transaction<T>(db: DB, fn: () => T): T {
  db.exec('begin immediate')
  try {
    const result = fn()
    db.exec('commit')
    return result
  } catch (err) {
    db.exec('rollback')
    throw err
  }
}

export function getMeta(db: DB, key: string): string | undefined {
  const row = db.prepare('select value from meta where key = ?').get(key) as { value: string } | undefined
  return row?.value
}

export function setMeta(db: DB, key: string, value: string): void {
  db.prepare('insert into meta (key, value) values (?, ?) on conflict(key) do update set value = excluded.value').run(key, value)
}

/** 分配下一个版本号（要在事务里调用） */
export function nextVersion(db: DB): number {
  const v = Number(getMeta(db, 'version') ?? 0) + 1
  setMeta(db, 'version', String(v))
  return v
}

export function currentVersion(db: DB): number {
  return Number(getMeta(db, 'version') ?? 0)
}
