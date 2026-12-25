import type { AssetAccount, AssetSnapshot, CurrencyCode, Expense } from '@shared/types'
import { describe, expect, it } from 'vitest'
import { type TrendInput, accountOn, buildTrend, monthlyChanges, totalOn } from './assetTrend'
import { displayExpenses, groupList, groupSum, sumExpenses } from './stats'

const sync = { createdAt: 0, updatedAt: 0, deleted: 0, dirty: 0 } as const
const date = '2026-12-13'

function expense(id: string, currency: CurrencyCode, amount: number, amountUsd: number, extra: Partial<Expense> = {}): Expense {
  return {
    ...sync, id, currency, amount, amountUsd, date, fxRate: 7, fxDate: date, fxStatus: 'auto',
    categoryId: 'food', spenderId: 'miao', methodId: 'card', note: '', createdBy: null, ...extra,
  }
}

describe('支出按显示币种统计', () => {
  it.each(['USD', 'CNY', 'HKD', 'JPY'] as const)('同币种 %s 使用原金额，不读美元折算值', (currency) => {
    const item = expense('exact', currency, 10_001, 1_429)
    const displayed = displayExpenses([item], currency, 7.2)
    expect(sumExpenses(displayed)).toBe(10_001)
    expect(item).not.toHaveProperty('displayAmount')
  })

  it('首选原金额；不同币种用已保存的美元额逐笔取整，分组和明细能对账', () => {
    const displayed = displayExpenses([
      expense('cny', 'CNY', 10_000, 1_429),
      expense('tiny', 'CNY', 1, 0),
      expense('usd', 'USD', 1, 1, { categoryId: 'travel', date: '2026-12-12' }),
      expense('manual', 'HKD', 25, 1, { categoryId: 'travel', spenderId: 'wang', methodId: null, fxStatus: 'manual' }),
    ], 'CNY', 7.5)
    expect(displayed.map((e) => e.displayAmount)).toEqual([10_000, 1, 8, 8])
    expect(sumExpenses(displayed)).toBe(10_017)
    expect(groupSum(displayed, (e) => e.categoryId)).toEqual(new Map([['food', 10_001], ['travel', 16]]))
    expect(groupSum(displayed, (e) => e.spenderId)).toEqual(new Map([['miao', 10_009], ['wang', 8]]))
    expect(groupSum(displayed, (e) => e.methodId)).toEqual(new Map([['card', 10_009], [null, 8]]))
    expect(Array.from(groupList(displayed, (e) => e.date).values(), sumExpenses)).toEqual([10_009, 8])
  })

  it('日元按元取整，美元显示沿用手动设置的美元金额', () => {
    const item = expense('manual', 'CNY', 1_580, 199, { fxStatus: 'manual' })
    expect(sumExpenses(displayExpenses([item], 'JPY', 156))).toBe(310)
    expect(sumExpenses(displayExpenses([item], 'USD', 1))).toBe(199)
    expect(sumExpenses(displayExpenses([], 'CNY', 7.2))).toBe(0)
  })
})

const account = (id: string, currency: CurrencyCode, archived: AssetAccount['archived'] = 0): AssetAccount =>
  ({ ...sync, id, name: id, currency, type: 'bank', ownerId: null, sort: 0, archived, note: '' })
const snapshot = (accountId: string, date: string, balance: number, amountUsd: number): AssetSnapshot =>
  ({ ...sync, id: `${accountId}-${date}`, accountId, date, balance, amountUsd, fxRate: 7, note: '' })
const assets: TrendInput = {
  currency: 'CNY',
  today: date,
  rateOn: (currency, day) => {
    if (currency === 'CNY') return { date: day, rate: day < date ? 7 : 7.2 }
    if (currency === 'HKD') return { date: day, rate: 7.8 }
  },
  accounts: [account('cny', 'CNY'), account('hkd', 'HKD'), account('empty', 'JPY'), account('archived', 'CNY', 1)],
  history: new Map([
    ['cny', [snapshot('cny', '2026-11-30', 9_999, 1_428), snapshot('cny', date, 10_001, 1_429)]],
    ['hkd', [snapshot('hkd', '2026-11-30', 7_800, 900)]],
    ['archived', [snapshot('archived', '2026-11-30', 5_000, 714)]],
  ]),
}

describe('资产按显示币种统计', () => {
  it('当前余额同币种不折算，异币种按最新汇率，空账户和停用账户不计入', () => {
    expect(assets.accounts.map((a) => accountOn(assets, a, date))).toEqual([10_001, 7_200, 0, 0])
    expect(totalOn(assets, date)).toBe(17_201)
    expect(accountOn({ ...assets, currency: 'HKD' }, assets.accounts[1], date)).toBe(7_800)
  })

  it('历史余额取当日及之前的快照，同币种保留原金额，异币种按图上当天汇率折算', () => {
    expect(totalOn(assets, '2026-11-29')).toBe(0)
    expect(totalOn(assets, '2026-11-30')).toBe(9_999 + 7_000)
    expect(buildTrend(assets, null)).toEqual([
      { date: '2026-11-30', value: 9_999 + 7_000 },
      { date, value: 10_001 + 7_200 },
    ])
    expect(monthlyChanges(assets)).toEqual([{ month: '2026-12', value: 202 }])
  })
})
