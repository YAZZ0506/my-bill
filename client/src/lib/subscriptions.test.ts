import type { Expense, Subscription } from '@shared/types'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { autoExpense, autoExpenseId, autoStamp, dueDates, dueInMonth, nextDue, recordDue, startFrom } from './subscriptions'

const { subs, expenses, resolveFx } = vi.hoisted(() => ({
  subs: [] as Subscription[],
  expenses: new Map<string, Expense>(),
  resolveFx: vi.fn(),
}))
vi.mock('@/db/live', () => ({ liveStore: () => ({ load: vi.fn(), use: vi.fn() }) }))
vi.mock('./fx', () => ({ resolveFx, resolvePending: vi.fn(async () => 0) }))
vi.mock('@/db/db', () => ({
  alive: (r: { deleted: 0 | 1 }) => !r.deleted,
  touched: (changes: object) => ({ ...changes, updatedAt: Date.now(), dirty: 1 }),
  db: {
    subscriptions: { toArray: async () => [...subs] },
    expenses: {
      where: () => ({ anyOf: (ids: string[]) => ({ each: async (fn: (e: Expense) => void) => [...expenses.values()].filter((e) => ids.includes(e.subscriptionId ?? '')).forEach(fn) }) }),
      get: async (id: string) => expenses.get(id),
      put: async (e: Expense) => expenses.set(e.id, e),
      update: async (id: string, patch: Partial<Expense>) => Object.assign(expenses.get(id)!, patch),
    },
    transaction: async (_m: string, _t: unknown, run: () => Promise<unknown>) => run(),
  },
}))

const at = (y: number, m: number, d: number, h = 12) => new Date(y, m - 1, d, h).getTime()
const sub = (extra: Partial<Subscription> = {}): Subscription => ({
  id: 'netflix', name: 'Netflix', amount: 15_49, currency: 'USD', day: 5, spenderId: 'm-miao', methodId: 'pm-applepay', categoryId: 'c-other',
  startDate: '2026-10-01', stoppedAt: null, createdBy: 'm-miao', createdAt: 0, updatedAt: at(2026, 10, 1), deleted: 0, dirty: 0, ...extra,
})
const fx = { rate: 1, fxDate: null, status: 'base' as const }

beforeEach(() => {
  subs.length = 0
  expenses.clear()
  resolveFx.mockReset().mockResolvedValue(fx)
})

describe('扣款日', () => {
  it('小月按月底，闰年 2 月是 29 号', () => {
    expect(dueInMonth(31, '2026-04')).toBe('2026-04-30')
    expect(dueInMonth(30, '2027-02')).toBe('2027-02-28')
    expect(dueInMonth(31, '2028-02')).toBe('2028-02-29')
    expect(dueInMonth(5, '2026-12')).toBe('2026-12-05')
  })

  it('从开始那天起，每个月到了日子才记；几个月没打开也会补上', () => {
    expect(dueDates(sub(), '2026-12-04')).toEqual(['2026-10-05', '2026-11-05'])
    expect(dueDates(sub(), '2026-12-05')).toEqual(['2026-10-05', '2026-11-05', '2026-12-05'])
    expect(dueDates(sub({ startDate: '2026-12-06' }), '2026-12-25')).toEqual([])
    expect(dueDates(sub({ startDate: '2020-01-01' }), '2026-12-25')).toHaveLength(13)
  })

  it('停掉之后不再记，停掉之前的照旧', () => {
    expect(dueDates(sub({ stoppedAt: '2026-11-20' }), '2026-12-25')).toEqual(['2026-10-05', '2026-11-05'])
    expect(nextDue(sub({ stoppedAt: '2026-11-20' }), '2026-12-25')).toBeNull()
  })

  it('下一次扣款日，跨年也对', () => {
    expect(nextDue(sub(), '2026-12-04')).toBe('2026-12-05')
    expect(nextDue(sub(), '2026-12-05')).toBe('2027-01-05')
    expect(nextDue(sub({ day: 31 }), '2027-01-31')).toBe('2027-02-28')
  })

  it('这个月的日子已经过了时，补不补由用户定', () => {
    expect(startFrom(28, '2026-12-25', false)).toBe('2026-12-25')
    expect(startFrom(5, '2026-12-25', true)).toBe('2026-12-05')
    expect(startFrom(5, '2026-12-25', false)).toBe('2026-12-26')
    expect(startFrom(25, '2026-12-25', true)).toBe('2026-12-25')
  })
})

describe('自动记账', () => {
  it('到期的都记上，再跑一遍不会重复', async () => {
    subs.push(sub())
    expect((await recordDue('2026-12-25')).map((e) => e.date)).toEqual(['2026-10-05', '2026-11-05', '2026-12-05'])
    expect(expenses.get('sub-netflix-2026-12')).toMatchObject({ amount: 15_49, note: 'Netflix', spenderId: 'm-miao', methodId: 'pm-applepay', subscriptionId: 'netflix', dirty: 1 })
    expect(await recordDue('2026-12-25')).toEqual([])
    expect(expenses.size).toBe(3)
  })

  it('这个月已经手动记过那笔、或者自动记的被删掉了，都不会再记', async () => {
    subs.push(sub({ startDate: '2026-11-01' }))
    const manual = { ...autoExpense(sub(), '2026-12-02', fx), id: 'typed-by-hand' }
    expenses.set(manual.id, manual)
    const deleted = { ...autoExpense(sub(), '2026-11-05', fx), deleted: 1 as const }
    expenses.set(deleted.id, deleted)
    expect(await recordDue('2026-12-25')).toEqual([])
  })

  it('自动记的那笔被改到上个月的日期，这个月也不会再补一笔', async () => {
    subs.push(sub({ startDate: '2026-12-01' }))
    const moved = { ...autoExpense(sub(), '2026-12-05', fx), date: '2026-11-30' }
    expenses.set(moved.id, moved)
    expect(await recordDue('2026-12-25')).toEqual([])
  })

  it('改了扣款日，这个月已经扣过的那笔不动，也不再记第二笔', async () => {
    subs.push(sub({ startDate: '2026-12-01' }))
    await recordDue('2026-12-10')
    subs[0] = sub({ day: 20, startDate: '2026-12-10', updatedAt: at(2026, 12, 10) })
    expect(await recordDue('2026-12-25')).toEqual([])
    expect([...expenses.values()].map((e) => e.date)).toEqual(['2026-12-05'])
    expect((await recordDue('2027-01-20')).map((e) => e.date)).toEqual(['2027-01-20'])
  })

  it('扣款当天改价，当天那笔跟着改，更早的不变', async () => {
    subs.push(sub({ startDate: '2026-11-01' }))
    await recordDue('2026-12-05')
    subs[0] = sub({ startDate: '2026-11-01', amount: 17_99, updatedAt: at(2026, 12, 5, 20) })
    expect(await recordDue('2026-12-05')).toEqual([])
    expect([...expenses.values()].map((e) => [e.date, e.amount])).toEqual([['2026-11-05', 15_49], ['2026-12-05', 17_99]])
  })
})

describe('两部手机', () => {
  /** 同步的规则：改得晚的赢，一样晚时后到的赢 */
  const merge = (server: Expense, incoming: Expense) => (server.updatedAt > incoming.updatedAt ? server : incoming)

  it('记出来的是同一条；人手动改过或删掉的，永远比后来自动记的新', () => {
    const a = autoExpense(sub(), '2026-12-05', fx)
    expect(autoExpense(sub(), '2026-12-05', fx)).toEqual(a)
    expect(a.id).toBe(autoExpenseId('netflix', '2026-12-31'))
    // 就算人在东京，当地刚过零点就删了
    const deleted = { ...a, deleted: 1 as const, updatedAt: Date.UTC(2026, 11, 4, 15) }
    expect(merge(deleted, a)).toBe(deleted)
    // 很多年以后也一样
    expect(autoStamp({ updatedAt: Date.UTC(2046, 5, 1) }, '2046-12-05')).toBeLessThan(Date.UTC(2046, 11, 4, 10))
  })

  it('改了价：不管谁先同步，按新价格记的赢；扣款之后才改的不影响那一笔', () => {
    const raised = sub({ amount: 17_99, updatedAt: at(2026, 11, 20) })
    const stale = autoExpense(sub(), '2026-12-05', fx)
    const right = autoExpense(raised, '2026-12-05', fx)
    expect(merge(stale, right).amount).toBe(17_99)
    expect(merge(right, stale).amount).toBe(17_99)
    // 旧的那条补过汇率（时间戳 +1）也盖不过新的
    expect(merge(right, { ...stale, updatedAt: stale.updatedAt + 1 }).amount).toBe(17_99)

    const raisedLater = sub({ amount: 17_99, updatedAt: at(2026, 12, 20) })
    expect(autoStamp(raisedLater, '2026-12-05')).toBeLessThan(stale.updatedAt)
  })

  it('同步过来一笔按旧价格自动记的：换成新价格，不算新记的', async () => {
    const stale = autoExpense(sub({ startDate: '2026-12-01' }), '2026-12-05', fx)
    expenses.set(stale.id, stale)
    subs.push(sub({ startDate: '2026-12-01', amount: 17_99, updatedAt: at(2026, 11, 20) }))
    expect(await recordDue('2026-12-25')).toEqual([])
    expect(expenses.get(stale.id)).toMatchObject({ amount: 17_99, dirty: 1 })

    // 人改过的（auto = 0）不动
    expenses.set(stale.id, { ...stale, auto: 0, amount: 9_99 })
    await recordDue('2026-12-25')
    expect(expenses.get(stale.id)?.amount).toBe(9_99)
  })

  it('扣款日提前改过，另一部手机按旧日子记了：到了新日子换过来，还是一笔', async () => {
    const stale = autoExpense(sub({ startDate: '2026-12-01' }), '2026-12-05', fx)
    expenses.set(stale.id, stale)
    subs.push(sub({ day: 20, startDate: '2026-12-01', updatedAt: at(2026, 12, 1) }))
    expect(await recordDue('2026-12-20')).toEqual([])
    expect([...expenses.values()].map((e) => e.date)).toEqual(['2026-12-20'])
  })

  it('已经停掉的，被没同步到的那部手机多记了一笔：撤掉；停掉当天和之前的留着', async () => {
    const stopped = sub({ stoppedAt: '2026-11-05' })
    for (const due of ['2026-10-05', '2026-11-05', '2026-12-05']) expenses.set(autoExpenseId('netflix', due), autoExpense(sub(), due, fx))
    subs.push(stopped)
    expect(await recordDue('2026-12-25')).toEqual([])
    expect([...expenses.values()].filter((e) => !e.deleted).map((e) => e.date)).toEqual(['2026-10-05', '2026-11-05'])

    // 整个订阅删掉时也一样，而且不会再记新的
    expenses.set(autoExpenseId('netflix', '2026-12-05'), autoExpense(sub(), '2026-12-05', fx))
    subs[0] = { ...stopped, deleted: 1 }
    await recordDue('2026-12-25')
    expect(expenses.get('sub-netflix-2026-12')?.deleted).toBe(1)
  })
})
