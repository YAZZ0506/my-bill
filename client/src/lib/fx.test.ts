import { FALLBACK_RATES } from '@shared/currency'
import type { FxRate } from '@shared/types'
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { ensureRatesSince, refreshLatestRates, resolveFx, resolvePending } from './fx'
import { getPrefs, setPrefs } from './prefs'

type AnyRow = Record<string, unknown> & { id: string }
const { rates, tables, fetchMock } = vi.hoisted(() => ({
  rates: new Map<string, FxRate>(),
  tables: { expenses: [] as AnyRow[], assetAccounts: [] as AnyRow[], assetSnapshots: [] as AnyRow[] },
  fetchMock: vi.fn(),
}))

vi.hoisted(() => {
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: vi.fn() })
  vi.stubGlobal('fetch', fetchMock)
})
vi.mock('@/db/live', () => ({ liveStore: () => ({ load: vi.fn(), use: vi.fn() }) }))
vi.mock('@/db/db', () => {
  const table = (name: keyof typeof tables) => {
    const pick = (match: (r: AnyRow) => boolean) => ({
      toArray: async () => tables[name].filter(match).map((r) => ({ ...r })),
      modify: async (fn: (r: AnyRow) => void) => tables[name].filter(match).forEach(fn),
    })
    return {
      toArray: pick(() => true).toArray,
      filter: pick,
      where: (key: string) => ({ equals: (v: unknown) => pick((r) => r[key] === v) }),
    }
  }
  const fxRates = {
    bulkPut: async (rows: FxRate[]) => rows.forEach((r) => rates.set(r.key, r)),
    get: async (key: string) => rates.get(key),
    where: () => ({
      between: ([currency]: [string], [, to]: [string, unknown]) => ({
        last: async () =>
          [...rates.values()].filter((r) => r.currency === currency && (typeof to !== 'string' || r.date <= to)).sort((a, b) => (a.date < b.date ? -1 : 1)).at(-1),
      }),
    }),
  }
  return { db: { fxRates, expenses: table('expenses'), assetAccounts: table('assetAccounts'), assetSnapshots: table('assetSnapshots') } }
})

/** 接口上每个工作日的日元汇率；12/25 圣诞节欧洲央行不更新 */
const ECB: Record<string, number> = { '2026-12-10': 150, '2026-12-11': 151, '2026-12-14': 152, '2026-12-15': 153, '2026-12-23': 158, '2026-12-24': 159 }
const upTo = (date: string) => Object.keys(ECB).filter((d) => d <= date).at(-1)

const online = (on: boolean) => vi.stubGlobal('navigator', { onLine: on })
const urls = () => fetchMock.mock.calls.map(([url]) => String(url).replace('https://api.frankfurter.dev/v1/', '').split('?')[0])

beforeEach(async () => {
  vi.useFakeTimers({ now: new Date(2026, 11, 25, 9), toFake: ['Date'] })
  online(true)
  rates.clear()
  tables.expenses = []
  tables.assetAccounts = []
  tables.assetSnapshots = []
  setPrefs({ fxFrom: null, fxTo: null, fxRefreshedAt: null })
  fetchMock.mockReset().mockImplementation(async (url: string) => {
    const path = String(url).split('/v1/')[1].split('?')[0]
    const [from, to] = path.split('..')
    if (to === undefined) {
      const date = upTo(from)
      return date ? Response.json({ date, rates: { JPY: ECB[date] } }) : new Response('{}', { status: 404 })
    }
    const first = upTo(from) ?? from
    return Response.json({ rates: Object.fromEntries(Object.entries(ECB).filter(([d]) => d >= first && d <= to).map(([d, JPY]) => [d, { JPY }])) })
  })
})
afterAll(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

/** 12/10 更新过一次汇率，之后一直没打开 App */
async function lastOpenedOn1210() {
  vi.setSystemTime(new Date(2026, 11, 10, 9))
  await refreshLatestRates()
  vi.setSystemTime(new Date(2026, 11, 25, 9))
  fetchMock.mockClear()
}

describe('按日期确定汇率', () => {
  it('几天没打开之后补记前几天的账：把中间缺的补齐，用那天的汇率，不拿手机上旧的凑数', async () => {
    await lastOpenedOn1210()
    expect(await resolveFx('JPY', '2026-12-15')).toEqual({ rate: 153, fxDate: '2026-12-15', status: 'auto' })
    expect(urls()).toEqual(['2026-12-10..2026-12-25'])
    expect(getPrefs()).toMatchObject({ fxTo: '2026-12-24' })
    // 中间的日子都存下来了，不用再联网；周末用周五的
    expect(await resolveFx('JPY', '2026-12-13')).toEqual({ rate: 151, fxDate: '2026-12-11', status: 'auto' })
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('没网时先用最近的汇率，标成待更新；存过的那段日期不受影响', async () => {
    await lastOpenedOn1210()
    online(false)
    expect(await resolveFx('JPY', '2026-12-15')).toEqual({ rate: 150, fxDate: '2026-12-10', status: 'pending' })
    expect(await resolveFx('JPY', '2026-12-10')).toMatchObject({ rate: 150, status: 'auto' })
    expect(fetchMock).not.toHaveBeenCalled()
    rates.clear()
    expect(await resolveFx('JPY', '2026-12-15')).toEqual({ rate: FALLBACK_RATES.JPY, fxDate: null, status: 'pending' })
  })

  it('当天还没公布或赶上节假日：用最近一个工作日的，刚更新过就不重复问接口', async () => {
    expect(await resolveFx('JPY', '2026-12-25')).toEqual({ rate: 159, fxDate: '2026-12-24', status: 'auto' })
    expect(await resolveFx('JPY', '2026-12-25')).toMatchObject({ status: 'auto' })
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('比存下来的更早的日期单独取；还没到的日子先估一个，不当成最终汇率', async () => {
    vi.setSystemTime(new Date(2027, 2, 1, 9))
    setPrefs({ fxFrom: '2027-01-15', fxTo: '2027-02-26', fxRefreshedAt: Date.now() })
    expect(await resolveFx('JPY', '2026-12-12')).toEqual({ rate: 151, fxDate: '2026-12-11', status: 'auto' })
    expect(urls()).toEqual(['2026-12-12'])
    expect((await resolveFx('JPY', '2027-03-20')).status).toBe('pending')
  })

  it('补历史汇率时和已有的那段连起来，补过就不再取', async () => {
    await refreshLatestRates()
    setPrefs({ fxFrom: '2026-12-14' })
    fetchMock.mockClear()
    await ensureRatesSince('2026-12-10')
    await ensureRatesSince('2026-12-12')
    expect(urls()).toEqual(['2026-12-10..2026-12-14'])
    expect(getPrefs()).toMatchObject({ fxFrom: '2026-12-10', fxTo: '2026-12-24' })
  })
})

describe('联网后补上待更新的汇率', () => {
  const expense = (id: string, extra: object = {}) => ({ id, date: '2026-12-15', currency: 'JPY', amount: 1530, fxStatus: 'pending', fxRate: 150, amountUsd: 1020, updatedAt: 100, deleted: 0, dirty: 0, ...extra })

  it('账目换成那天的汇率，时间戳只挪 1 毫秒，不会盖掉对方更晚的修改', async () => {
    tables.expenses = [expense('e1'), expense('gone', { deleted: 1 }), expense('future', { date: '2027-01-05' }), expense('manual', { fxStatus: 'manual' })]
    expect(await resolvePending()).toBe(1)
    expect(tables.expenses[0]).toMatchObject({ fxStatus: 'auto', fxRate: 153, fxDate: '2026-12-15', amountUsd: 1000, updatedAt: 101, dirty: 1 })
    expect(tables.expenses.slice(1).every((e) => e.dirty === 0)).toBe(true)
  })

  it('资产余额也会补，包括以前没网时直接存成兜底汇率的老记录', async () => {
    tables.assetAccounts = [{ id: 'jp', currency: 'JPY' }, { id: 'us', currency: 'USD' }]
    const snap = (id: string, extra: object) => ({ id, accountId: 'jp', date: '2026-12-15', balance: 15300, fxRate: 1, amountUsd: 0, updatedAt: 100, deleted: 0, dirty: 0, ...extra })
    tables.assetSnapshots = [
      snap('pending', { fxStatus: 'pending', fxRate: 150 }),
      snap('legacy', { fxRate: FALLBACK_RATES.JPY }),
      snap('fine', { fxRate: 152.5 }),
      snap('usd', { accountId: 'us' }),
    ]
    expect(await resolvePending()).toBe(2)
    expect(tables.assetSnapshots.map((s) => [s.fxRate, s.dirty])).toEqual([[153, 1], [153, 1], [152.5, 0], [1, 0]])
    expect(tables.assetSnapshots[0].amountUsd).toBe(100_00)
  })

  it('没网时试两次就停，不会每一笔都等', async () => {
    fetchMock.mockReset().mockRejectedValue(new TypeError('fetch failed'))
    tables.expenses = Array.from({ length: 6 }, (_, i) => expense(`e${i}`))
    expect(await resolvePending()).toBe(0)
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })
})
