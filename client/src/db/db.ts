import Dexie, { type EntityTable } from 'dexie'
import type {
  AssetAccount,
  AssetSnapshot,
  Bucket,
  Category,
  Expense,
  FxRate,
  Member,
  Photo,
  SyncFields,
} from '@shared/types'

export class LedgerDB extends Dexie {
  members!: EntityTable<Member, 'id'>
  buckets!: EntityTable<Bucket, 'id'>
  categories!: EntityTable<Category, 'id'>
  expenses!: EntityTable<Expense, 'id'>
  photos!: EntityTable<Photo, 'id'>
  fxRates!: EntityTable<FxRate, 'key'>
  assetAccounts!: EntityTable<AssetAccount, 'id'>
  assetSnapshots!: EntityTable<AssetSnapshot, 'id'>

  constructor() {
    super('miaowang-ledger')
    this.version(1).stores({
      members: 'id, sort',
      buckets: 'id, sort',
      categories: 'id, sort',
      expenses: 'id, date, bucketId, categoryId, fxStatus, updatedAt, dirty',
      photos: 'id, expenseId, uploaded',
      fxRates: 'key, date, [currency+date]',
      assetAccounts: 'id, sort',
      assetSnapshots: 'id, accountId, date, [accountId+date]',
    })
  }
}

export const db = new LedgerDB()

/** crypto.randomUUID 只在 HTTPS 下可用；局域网 http 调试时用 getRandomValues 兜底 */
export function newId(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID()
  const b = crypto.getRandomValues(new Uint8Array(16))
  b[6] = (b[6] & 0x0f) | 0x40
  b[8] = (b[8] & 0x3f) | 0x80
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('')
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`
}

export function syncFields(now = Date.now()): SyncFields {
  return { createdAt: now, updatedAt: now, deleted: 0, dirty: 1 }
}

/** 修改记录时统一打时间戳、标记待同步 */
export function touched<T extends object>(changes: T): T & { updatedAt: number; dirty: 1 } {
  return { ...changes, updatedAt: Date.now(), dirty: 1 }
}

export const alive = <T extends { deleted: 0 | 1 }>(row: T) => !row.deleted
