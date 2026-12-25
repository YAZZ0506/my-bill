import { toUsdCents } from '@shared/currency'
import type { AssetAccount, CurrencyCode } from '@shared/types'
import { alive, db, newId, syncFields, touched } from '@/db/db'
import { liveStore } from '@/db/live'
import { type AssetData, groupHistory } from './assetTrend'
import { type LatestRates, ensureRatesSince, rateOf, resolveFx, resolvePending } from './fx'

const assetStore = liveStore(async (): Promise<AssetData> => {
  const [accounts, snaps] = await Promise.all([
    db.assetAccounts.orderBy('sort').filter(alive).toArray(),
    db.assetSnapshots.filter(alive).toArray(),
  ])
  return { accounts, history: groupHistory(snaps) }
})

export const loadAssets = assetStore.load
export const useAssets = assetStore.use

/** 看谁的资产：全部、两人共同的，或者某个成员的 id */
export const ALL = 'all'
export const SHARED = 'shared'

export const accountsOf = (data: AssetData, whose: string): AssetAccount[] =>
  data.accounts.filter((a) => whose === ALL || (whose === SHARED ? a.ownerId === null : a.ownerId === whose))

/** 现在的余额按最新汇率换成美分 */
export function currentUsd(balance: number, currency: CurrencyCode, rates: LatestRates): number {
  return toUsdCents(balance, currency, rateOf(rates, currency))
}

export interface BalanceEntry {
  account: Pick<AssetAccount, 'id' | 'currency'>
  /** 原币余额（最小单位） */
  balance: number
}

/**
 * 记余额。同一天同一个平台只留一条：当天再记就是改成新的数字。
 * 汇率先用本机有的，不等网络；没有那天的就标「待更新」，联网后自动补。
 */
export async function saveBalances(entries: BalanceEntry[], date: string): Promise<void> {
  const rates = new Map<CurrencyCode, Awaited<ReturnType<typeof resolveFx>>>()
  for (const { account } of entries) {
    if (!rates.has(account.currency)) rates.set(account.currency, await resolveFx(account.currency, date, false))
  }
  await db.transaction('rw', db.assetSnapshots, async () => {
    for (const { account, balance } of entries) {
      const fx = rates.get(account.currency)!
      const values = { balance, fxRate: fx.rate, fxStatus: fx.status, amountUsd: toUsdCents(balance, account.currency, fx.rate) }
      const sameDay = await db.assetSnapshots.where('accountId').equals(account.id).filter((s) => !s.deleted && s.date === date).sortBy('createdAt')
      const last = sameDay.at(-1)
      if (last) await db.assetSnapshots.update(last.id, touched(values))
      else await db.assetSnapshots.add({ ...syncFields(), id: newId(), accountId: account.id, date, note: '', ...values })
    }
  })
  if ([...rates.values()].some((fx) => fx.status === 'pending')) void resolvePending().catch(() => {})
}

let askingHistory = false

/** 有外币平台时，把第一条余额以来的汇率补齐。补过就记在 prefs 里，不会再取；没网就等下次打开资产页 */
export async function ensureAssetRates(data: AssetData): Promise<void> {
  const first = data.accounts
    .filter((a) => a.currency !== 'USD')
    .map((a) => data.history.get(a.id)?.[0]?.date)
    .filter((d) => d !== undefined)
    .sort()[0]
  if (!first || askingHistory || !navigator.onLine) return
  askingHistory = true
  await ensureRatesSince(first)
    .catch(() => {})
    .finally(() => {
      askingHistory = false
    })
}
