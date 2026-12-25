import type { AssetAccount, AssetSnapshot, CurrencyCode } from '@shared/types'
import { describe, expect, it } from 'vitest'
import { type RateOn, type TrendInput, archivedOn, buildTrend, dayLogs, groupHistory, monthlyChanges, totalOn, trendChange } from './assetTrend'

const account = (id: string, extra: Partial<AssetAccount> = {}): AssetAccount => ({
  id, name: id, type: 'bank', ownerId: null, currency: 'USD', sort: 0, archived: 0, note: '', createdAt: 0, updatedAt: 0, deleted: 0, dirty: 0, ...extra,
})
let seq = 0
const snap = (accountId: string, date: string, balance: number, extra: Partial<AssetSnapshot> = {}): AssetSnapshot => ({
  id: `s${++seq}`, accountId, date, balance, fxRate: 1, amountUsd: balance, note: '', createdAt: seq, updatedAt: seq, deleted: 0, dirty: 0, ...extra,
})

/** 人民币：12/1 是 7，12/20 起是 8；更早的没存 */
const rateOn: RateOn = (currency, date) => {
  if (currency !== 'CNY') return undefined
  if (date >= '2026-12-20') return { rate: 8, date: '2026-12-20' }
  if (date >= '2026-12-01') return { rate: 7, date: '2026-12-01' }
  return undefined
}

const input = (accounts: AssetAccount[], snaps: AssetSnapshot[], extra: Partial<TrendInput> = {}): TrendInput => ({
  accounts, history: groupHistory(snaps), today: '2026-12-25', currency: 'USD', rateOn, ...extra,
})

describe('资产走势', () => {
  it('每次更新的日期一个点，没更新的平台沿用上次的余额，最后一个点是今天', () => {
    const i = input(
      [account('chase'), account('boa')],
      [snap('chase', '2026-12-01', 1000_00), snap('boa', '2026-12-05', 500_00), snap('chase', '2026-12-10', 1200_00)],
    )
    expect(buildTrend(i, null)).toEqual([
      { date: '2026-12-01', value: 1000_00 },
      { date: '2026-12-05', value: 1500_00 },
      { date: '2026-12-10', value: 1700_00 },
      { date: '2026-12-25', value: 1700_00 },
    ])
    expect(totalOn(i, '2026-11-30')).toBe(0)
  })

  it('只看一段时间时，从这段的第一天开始画；那天之前没有记录就从第一条记录开始', () => {
    const i = input([account('chase')], [snap('chase', '2026-12-01', 1000_00), snap('chase', '2026-12-10', 1200_00)])
    expect(buildTrend(i, '2026-12-05').map((p) => p.date)).toEqual(['2026-12-05', '2026-12-10', '2026-12-25'])
    expect(buildTrend(i, '2026-12-05')[0].value).toBe(1000_00)
    expect(buildTrend(i, '2026-06-25')[0].date).toBe('2026-12-01')
    expect(buildTrend(input([account('empty')], []), null)).toEqual([])
  })

  it('同一天记了几次，以最后一次为准', () => {
    const i = input([account('chase')], [snap('chase', '2026-12-10', 1), snap('chase', '2026-12-10', 1200_00)])
    expect(buildTrend(i, null).map((p) => p.value)).toEqual([1200_00, 1200_00])
  })

  it('外币按那天的汇率折算；没存那段汇率时用记余额时的', () => {
    const cny = account('cmb', { currency: 'CNY' })
    const i = input([cny], [snap('cmb', '2026-11-01', 700_00, { fxRate: 7.5 }), snap('cmb', '2026-12-02', 700_00, { fxRate: 7 })])
    // 11/1 那时手机上没有汇率 → 记录里的 7.5
    expect(totalOn(i, '2026-11-01')).toBe(93_33)
    expect(totalOn(i, '2026-12-02')).toBe(100_00)
    // 余额没动，汇率从 7 变成 8
    expect(totalOn(i, '2026-12-25')).toBe(87_50)
  })

  it('用同一种外币显示时，余额没动走势就是平的，不会被汇率带歪', () => {
    const i = input([account('cmb', { currency: 'CNY' })], [snap('cmb', '2026-12-02', 700_00, { fxRate: 7 })], { currency: 'CNY' })
    expect(buildTrend(i, null).map((p) => p.value)).toEqual([700_00, 700_00])
    // 美元平台显示成人民币：各用各那天的汇率
    const usd = input([account('chase')], [snap('chase', '2026-12-02', 100_00)], { currency: 'CNY' })
    expect(buildTrend(usd, null).map((p) => p.value)).toEqual([700_00, 800_00])
  })

  it('停用的平台只从停用那天起不算，之前的走势不变', () => {
    const closed = account('old', { archived: 1, archivedAt: '2026-12-15' })
    const i = input([account('chase'), closed], [snap('chase', '2026-12-01', 1000_00), snap('old', '2026-12-01', 300_00), snap('chase', '2026-12-15', 1300_00)])
    expect(buildTrend(i, null)).toEqual([
      { date: '2026-12-01', value: 1300_00 },
      { date: '2026-12-15', value: 1300_00 },
      { date: '2026-12-25', value: 1300_00 },
    ])
    // 老数据没记停用日期：用最后一次改动的日期
    expect(archivedOn(account('x', { archived: 1, updatedAt: new Date(2026, 10, 3, 9).getTime() }))).toBe('2026-11-03')
    expect(archivedOn(account('x', { archivedAt: '2026-12-15' }))).toBeNull()
  })

  it('另一部手机时区更早、日期是明天时，那条余额也算进来', () => {
    const i = input([account('chase')], [snap('chase', '2026-12-20', 1), snap('chase', '2026-12-26', 5)])
    expect(buildTrend(i, null).at(-1)).toEqual({ date: '2026-12-26', value: 5 })
  })
})

describe('变化说明', () => {
  it('涨跌金额和百分比；新加的平台单独列出来', () => {
    const i = input(
      [account('chase'), account('401k')],
      [snap('chase', '2026-12-01', 1000_00), snap('chase', '2026-12-20', 1100_00), snap('401k', '2026-12-10', 5000_00), snap('401k', '2026-12-20', 5200_00)],
    )
    expect(trendChange(i, buildTrend(i, null))).toEqual({ delta: 5300_00, pct: 530, added: { count: 1, value: 5000_00 } })
    // 从 12/15 看，两个平台都已经在了
    expect(trendChange(i, buildTrend(i, '2026-12-15'))).toEqual({ delta: 300_00, pct: 5, added: { count: 0, value: 0 } })
  })

  it('只有今天一个点时没有变化可说；起点是 0 时不算百分比', () => {
    const one = input([account('chase')], [snap('chase', '2026-12-25', 1000_00)])
    expect(trendChange(one, buildTrend(one, null))).toBeNull()
    const zero = input([account('chase')], [snap('chase', '2026-12-01', 0), snap('chase', '2026-12-20', 10_00)])
    expect(trendChange(zero, buildTrend(zero, null))).toMatchObject({ delta: 10_00, pct: null })
  })
})

describe('按日期的更新记录', () => {
  it('新的在前，列出每个平台比上次多了多少，金额对得上', () => {
    const cny: CurrencyCode = 'CNY'
    const i = input(
      [account('chase'), account('cmb', { currency: cny }), account('old', { archived: 1, archivedAt: '2026-12-22' })],
      [
        snap('chase', '2026-12-02', 1000_00),
        snap('cmb', '2026-12-02', 700_00, { fxRate: 7 }),
        snap('old', '2026-12-02', 50_00),
        snap('chase', '2026-12-21', 1200_00),
      ],
    )
    const logs = dayLogs(i)
    expect(logs.map((l) => l.date)).toEqual(['2026-12-22', '2026-12-21', '2026-12-02'])
    expect(logs[2]).toMatchObject({ total: 1150_00, change: null, fx: 0 })
    expect(logs[2].updates.map((u) => [u.account.id, u.delta])).toEqual([['chase', null], ['cmb', null], ['old', null]])
    // 12/21：Chase 多了 200；招行余额没动，汇率 7 → 8 少了 12.5
    expect(logs[1]).toMatchObject({ total: 1337_50, change: 187_50, fx: -12_50, updates: [{ balance: 1200_00, delta: 200_00 }] })
    // 12/22：停用了一个平台
    expect(logs[0]).toMatchObject({ change: -50_00, fx: 0, updates: [] })
    expect(logs[0].archived.map((a) => a.id)).toEqual(['old'])
  })
})

describe('每月变化', () => {
  it('月底减上月底，本月算到今天；开始记的第一个月不算', () => {
    const i = input(
      [account('chase')],
      [snap('chase', '2026-10-12', 1000_00), snap('chase', '2026-10-28', 1100_00), snap('chase', '2026-11-28', 1050_00), snap('chase', '2026-12-20', 1400_00)],
    )
    expect(monthlyChanges(i)).toEqual([
      { month: '2026-11', value: -50_00 },
      { month: '2026-12', value: 350_00 },
    ])
    expect(monthlyChanges(i, 1)).toEqual([{ month: '2026-12', value: 350_00 }])
    expect(monthlyChanges(input([account('new')], [snap('new', '2026-12-11', 5)]))).toEqual([])
  })
})
