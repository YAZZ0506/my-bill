// 同步数据的校验：只检查关键字段的类型，多余的字段原样保留（方便前端以后加字段）。
import { z } from 'zod'

const id = z.string().min(1).max(64)
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)
const currency = z.enum(['USD', 'HKD', 'CNY', 'JPY'])
const flag = z.union([z.literal(0), z.literal(1)])
const nullableId = id.nullable()

const base = {
  id,
  createdAt: z.number().int().nonnegative(),
  updatedAt: z.number().int().nonnegative(),
  deleted: flag,
}

export const SCHEMAS = {
  members: z.looseObject({ ...base, name: z.string().max(40), avatar: z.string().max(40), sort: z.number() }),
  methods: z.looseObject({
    ...base,
    name: z.string().max(40),
    icon: z.string().max(40),
    color: z.string().max(20),
    ownerId: nullableId,
    statementDay: z.number().int().min(1).max(31).nullable(),
    sort: z.number(),
    hidden: flag,
  }),
  categories: z.looseObject({
    ...base,
    name: z.string().max(40),
    icon: z.string().max(40),
    color: z.string().max(20),
    sort: z.number(),
    hidden: flag,
  }),
  expenses: z.looseObject({
    ...base,
    amount: z.number().int(),
    currency,
    fxRate: z.number().positive(),
    fxDate: date.nullable(),
    fxStatus: z.enum(['base', 'auto', 'manual', 'pending']),
    amountUsd: z.number().int(),
    spenderId: id,
    methodId: nullableId,
    categoryId: id,
    date,
    note: z.string().max(200),
    createdBy: nullableId,
  }),
  subscriptions: z.looseObject({
    ...base,
    name: z.string().max(40),
    amount: z.number().int(),
    currency,
    day: z.number().int().min(1).max(31),
    spenderId: id,
    methodId: nullableId,
    categoryId: id,
    startDate: date,
    stoppedAt: date.nullable(),
    createdBy: nullableId,
  }),
  photos: z.looseObject({
    ...base,
    expenseId: id,
    width: z.number().int().nonnegative(),
    height: z.number().int().nonnegative(),
    size: z.number().int().nonnegative(),
    takenAt: z.string().max(20).nullable(),
    lat: z.number().min(-90).max(90).nullable(),
    lng: z.number().min(-180).max(180).nullable(),
    sort: z.number(),
  }),
  assetAccounts: z.looseObject({
    ...base,
    name: z.string().max(40),
    type: z.enum(['bank', 'broker', 'retirement', 'cash', 'other']),
    ownerId: nullableId,
    currency,
    sort: z.number(),
    archived: flag,
    note: z.string().max(200),
  }),
  assetSnapshots: z.looseObject({
    ...base,
    accountId: id,
    date,
    balance: z.number().int(),
    fxRate: z.number().positive(),
    amountUsd: z.number().int(),
    note: z.string().max(200),
  }),
} as const

export type Kind = keyof typeof SCHEMAS
export const KINDS = Object.keys(SCHEMAS) as Kind[]

/** 只在手机本地有意义的字段，不存到服务器 */
const LOCAL_ONLY = new Set(['dirty', 'demo', 'blob', 'thumb', 'uploaded'])

export type SyncRow = Record<string, unknown> & { id: string; updatedAt: number; deleted: 0 | 1 }

export function cleanRow(kind: Kind, raw: unknown): SyncRow {
  const parsed = SCHEMAS[kind].parse(raw) as Record<string, unknown>
  const out: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(parsed)) if (!LOCAL_ONLY.has(k)) out[k] = v
  const json = JSON.stringify(out)
  if (json.length > 8000) throw new Error('单条记录太大')
  return out as SyncRow
}

export const SyncRequest = z.object({
  since: z.number().int().nonnegative(),
  serverId: z.string().max(64).nullable().optional(),
  changes: z.partialRecord(z.enum(KINDS as [Kind, ...Kind[]]), z.array(z.unknown()).max(5000)).default({}),
})
