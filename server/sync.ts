// 同步：手机把本地改过的记录推上来，同时拉回上次之后所有的新改动。
// 冲突规则：updatedAt 新的赢（两个人同时改同一条账才会遇到）。
import { type DB, currentVersion, getMeta, nextVersion, transaction } from './db.ts'
import { KINDS, type Kind, type SyncRow, cleanRow } from './schemas.ts'

export interface SyncInput {
  since: number
  serverId?: string | null
  changes: Partial<Record<Kind, unknown[]>>
}

export interface SyncOutput {
  serverId: string
  cursor: number
  /** 一次没拉完，手机要接着再拉 */
  more: boolean
  changes: Partial<Record<Kind, SyncRow[]>>
  accepted: number
  rejected: number
  errors: { kind: Kind; id: string; message: string }[]
}

const PULL_LIMIT = 3000

export function sync(db: DB, input: SyncInput): SyncOutput {
  const serverId = getMeta(db, 'serverId') ?? ''
  // 数据库换过（比如从备份恢复）：从头拉
  const since = input.serverId && input.serverId !== serverId ? 0 : input.since
  const conflicts: [Kind, string][] = []
  const errors: SyncOutput['errors'] = []
  let accepted = 0

  const getUpdated = db.prepare('select updated_at from records where kind = ? and id = ?')
  const upsert = db.prepare(
    `insert into records (kind, id, data, updated_at, deleted, version) values (?, ?, ?, ?, ?, ?)
     on conflict(kind, id) do update set data = excluded.data, updated_at = excluded.updated_at,
       deleted = excluded.deleted, version = excluded.version`,
  )

  transaction(db, () => {
    for (const kind of KINDS) {
      for (const raw of input.changes[kind] ?? []) {
        let row: SyncRow
        try {
          row = cleanRow(kind, raw)
        } catch (err) {
          const id = typeof (raw as { id?: unknown })?.id === 'string' ? (raw as { id: string }).id : '?'
          errors.push({ kind, id, message: err instanceof Error ? err.message.slice(0, 200) : '格式不对' })
          continue
        }
        const existing = getUpdated.get(kind, row.id) as { updated_at: number } | undefined
        if (existing && existing.updated_at > row.updatedAt) {
          conflicts.push([kind, row.id])
          continue
        }
        upsert.run(kind, row.id, JSON.stringify(row), row.updatedAt, row.deleted, nextVersion(db))
        accepted++
      }
    }
  })

  const rows = db
    .prepare('select kind, id, data, version from records where version > ? order by version limit ?')
    .all(since, PULL_LIMIT + 1) as { kind: Kind; id: string; data: string; version: number }[]
  const more = rows.length > PULL_LIMIT
  const page = more ? rows.slice(0, PULL_LIMIT) : rows
  const changes: SyncOutput['changes'] = {}
  const seen = new Set<string>()
  const push = (kind: Kind, data: string) => {
    const row = JSON.parse(data) as SyncRow
    seen.add(`${kind}|${row.id}`)
    ;(changes[kind] ??= []).push(row)
  }
  for (const r of page) push(r.kind, r.data)
  // 被拒绝的改动：把服务器上更新的版本带回去，手机以它为准
  const getRow = db.prepare('select data from records where kind = ? and id = ?')
  for (const [kind, id] of conflicts) {
    if (seen.has(`${kind}|${id}`)) continue
    const r = getRow.get(kind, id) as { data: string } | undefined
    if (r) push(kind, r.data)
  }

  return {
    serverId,
    cursor: more ? page[page.length - 1].version : currentVersion(db),
    more,
    changes,
    accepted,
    rejected: conflicts.length,
    errors,
  }
}
