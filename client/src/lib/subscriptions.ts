// 每月订阅：到了扣款日自动记一笔。
//
// 两部手机都会各自记，而且可能有一部好几天没同步。怎么保证不重复、不记错：
// 1. 同一个订阅、同一个月，记出来的账 id 是固定的，同步时自然合成一条。
// 2. 自动记的账时间戳取扣款日，不取现在。同步是「改得晚的赢」，所以有人改过或删掉之后，
//    另一部手机后来才自动记的那条盖不掉它。
// 3. 时间戳里还带着订阅的新旧：按旧价格记的，会被按新价格记的换掉。
// 4. 已经停掉的订阅，被还没同步到的那部手机多记了一笔，同步后会撤掉。
import { toUsdCents } from '@shared/currency'
import { addDays, todayStr } from '@shared/dates'
import type { Expense, Subscription } from '@shared/types'
import dayjs from 'dayjs'
import { alive, db, touched } from '@/db/db'
import { liveStore } from '@/db/live'
import { type ResolvedFx, resolveFx, resolvePending } from './fx'

/** 隔了很久没打开 App 时，最多往前补这么多个月 */
const CATCH_UP_MONTHS = 12
const HOUR = 3600_000

type Schedule = Pick<Subscription, 'day' | 'startDate' | 'stoppedAt'>

/** 某个月（YYYY-MM）的扣款日；小月没有 31 号就按月底 */
export function dueInMonth(day: number, month: string): string {
  const m = dayjs(`${month}-01`)
  return m.date(Math.min(day, m.daysInMonth())).format('YYYY-MM-DD')
}

const monthAfter = (today: string, n: number) => dayjs(`${today.slice(0, 7)}-01`).add(n, 'month').format('YYYY-MM')

/** 到今天为止该记的扣款日，从早到晚 */
export function dueDates(sub: Schedule, today: string): string[] {
  const out: string[] = []
  for (let i = -CATCH_UP_MONTHS; i <= 0; i++) {
    const due = dueInMonth(sub.day, monthAfter(today, i))
    if (due <= today && due >= sub.startDate && (!sub.stoppedAt || due < sub.stoppedAt)) out.push(due)
  }
  return out
}

/** 下一次扣款日（今天之后）；停掉了是 null */
export function nextDue(sub: Schedule, today: string): string | null {
  if (sub.stoppedAt) return null
  for (let i = 0; ; i++) {
    const due = dueInMonth(sub.day, monthAfter(today, i))
    if (due > today && due >= sub.startDate) return due
  }
}

/** 从哪天开始自动记。这个月的扣款日已经到了或过了时，由用户决定要不要补上这一笔 */
export function startFrom(day: number, today: string, includeThisMonth: boolean): string {
  const due = dueInMonth(day, today.slice(0, 7))
  if (due > today) return today
  return includeThisMonth ? due : addDays(today, 1)
}

const VERSION_EPOCH = Date.UTC(2026, 0, 1)

/**
 * 自动记的账用的时间戳。以扣款日的前一天为基准：不管手机在哪个时区，人手动改账的时间一定比它晚。
 * 再加上订阅最后一次修改的时间（按分钟，乘 2 是给「补汇率」挪的那 1 毫秒留位置），改得晚的设置算出来更大。
 * 扣款日之后才改的设置不影响这一笔。
 */
export function autoStamp(sub: Pick<Subscription, 'updatedAt'>, due: string): number {
  const [y, m, d] = due.split('-').map(Number)
  const day = Date.UTC(y, m - 1, d)
  const version = sub.updatedAt < day + 36 * HOUR ? Math.floor((sub.updatedAt - VERSION_EPOCH) / 60_000) : 0
  return day - 38 * HOUR + 2 * Math.max(0, version)
}

export const autoExpenseId = (subscriptionId: string, due: string) => `sub-${subscriptionId}-${due.slice(0, 7)}`

/** 自动记的那笔账。除了汇率，内容只由订阅和扣款日决定，两部手机记出来一模一样 */
export function autoExpense(sub: Subscription, due: string, fx: ResolvedFx): Expense {
  const stamp = autoStamp(sub, due)
  return {
    id: autoExpenseId(sub.id, due),
    amount: sub.amount,
    currency: sub.currency,
    fxRate: fx.rate,
    fxDate: fx.fxDate,
    fxStatus: fx.status,
    amountUsd: toUsdCents(sub.amount, sub.currency, fx.rate),
    spenderId: sub.spenderId,
    methodId: sub.methodId,
    categoryId: sub.categoryId,
    date: due,
    note: sub.name,
    createdBy: sub.createdBy,
    subscriptionId: sub.id,
    auto: 1,
    createdAt: stamp,
    updatedAt: stamp,
    deleted: 0,
    dirty: 1,
  }
}

/**
 * 自动记的、没人动过，而且扣款时订阅已经改过设置了（被没同步到的那部手机按旧设置记的）。
 * 拿它自己的日期去比：扣款之后才改的设置不算，已经扣掉的那笔就该是当时的样子。
 */
const outdated = (e: Expense, sub: Subscription) => e.auto === 1 && !e.deleted && e.updatedAt < autoStamp(sub, e.date)

/** 把到期还没记的都记上，顺便纠正另一部手机按旧设置记的。返回这次新记的 */
export async function recordDue(today = todayStr()): Promise<Expense[]> {
  const subs = await db.subscriptions.toArray()
  if (!subs.length) return []
  const recorded = new Map<string, Expense[]>(subs.map((s) => [s.id, []]))
  await db.expenses
    .where('subscriptionId')
    .anyOf([...recorded.keys()])
    .each((e) => recorded.get(e.subscriptionId ?? '')?.push(e))

  const rows: { row: Expense; sub: Subscription }[] = []
  const extra: Expense[] = []
  for (const sub of subs) {
    const list = recorded.get(sub.id) ?? []
    const { stoppedAt } = sub
    if (stoppedAt) extra.push(...list.filter((e) => e.auto === 1 && !e.deleted && e.date > stoppedAt))
    if (sub.deleted) continue
    for (const due of dueDates(sub, today)) {
      const old = list.find((e) => e.id === autoExpenseId(sub.id, due))
      // 这个月已经有属于它的账了（记的时候顺手选了「每月」的那笔、自动记过的、删掉的），就不再记
      if (old ? !outdated(old, sub) : list.some((e) => e.date.slice(0, 7) === due.slice(0, 7))) continue
      rows.push({ row: autoExpense(sub, due, await resolveFx(sub.currency, due, false)), sub })
    }
  }
  if (!rows.length && !extra.length) return []

  const added = await db.transaction('rw', db.expenses, async () => {
    const fresh: Expense[] = []
    for (const { row, sub } of rows) {
      const now = await db.expenses.get(row.id)
      if (now && !outdated(now, sub)) continue
      await db.expenses.put(row)
      if (!now) fresh.push(row)
    }
    for (const e of extra) await db.expenses.update(e.id, touched({ deleted: 1 as const }))
    return fresh
  })
  if (rows.some(({ row }) => row.fxStatus === 'pending')) void resolvePending().catch(() => {})
  return added
}

const store = liveStore(() => db.subscriptions.filter(alive).toArray())
export const useSubscriptions = store.use
