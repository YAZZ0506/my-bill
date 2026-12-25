export const KINDS = ['members', 'methods', 'categories', 'subscriptions', 'expenses', 'photos', 'assetAccounts', 'assetSnapshots'] as const
export type Kind = (typeof KINDS)[number]

export interface Row {
  id: string
  updatedAt: number
  dirty: 0 | 1
  demo?: 0 | 1
  [key: string]: unknown
}

export type Changes = Partial<Record<Kind, Row[]>>
export type Pushed = Partial<Record<Kind, Pick<Row, 'id' | 'updatedAt'>[]>>

// 留出足够余量，避免移动端一次发送接近服务端 8 MiB 的请求。
export const MAX_PUSH_ROWS = 200
export const MAX_PUSH_BYTES = 512 * 1024
const encoder = new TextEncoder()

export async function makeSyncBatch(
  since: number,
  serverId: string | null,
  readDirty: (kind: Kind, limit: number) => Promise<Row[]>,
): Promise<{ body: string; pushed: Pushed; hasMore: boolean; oversized: { kind: Kind; id: string }[] }> {
  const prefix = JSON.stringify({ since, serverId, changes: {} }).slice(0, -2)
  const overhead = encoder.encode(prefix).byteLength + 2 // 末尾的 }}
  const groups: string[] = []
  const pushed: Pushed = {}
  const oversized: { kind: Kind; id: string }[] = []
  let bytes = overhead
  let remaining = MAX_PUSH_ROWS
  let hasMore = false

  for (const kind of KINDS) {
    const limit = remaining + 1
    const rows = await readDirty(kind, limit)
    const picked: NonNullable<Pushed[Kind]> = []
    const entries: string[] = []
    const key = `"${kind}":[`
    for (const row of rows) {
      // 照片 Blob 走独立上传；其余本机标记也无须进请求。
      const { dirty: _dirty, demo: _demo, blob: _blob, thumb: _thumb, uploaded: _uploaded, ...data } = row
      const json = JSON.stringify(data)
      const length = encoder.encode(json).byteLength
      if (overhead + key.length + length + 1 > MAX_PUSH_BYTES) {
        oversized.push({ kind, id: row.id })
        continue
      }
      const cost = length + (entries.length ? 1 : key.length + 1 + (groups.length ? 1 : 0))
      if (!remaining || bytes + cost > MAX_PUSH_BYTES) {
        hasMore = true
        break
      }
      picked.push({ id: row.id, updatedAt: row.updatedAt })
      entries.push(json)
      bytes += cost
      remaining--
    }
    if (entries.length) {
      pushed[kind] = picked
      groups.push(`${key}${entries.join(',')}]`)
    }
    // 查到上限时，即使其中有超大的记录，也可能还有未读取的数据。
    if (hasMore || rows.length === limit) {
      hasMore = true
      break
    }
  }
  return { body: `${prefix}${groups.join(',')}}}`, pushed, hasMore, oversized }
}
