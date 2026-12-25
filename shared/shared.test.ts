import { describe, expect, it } from 'vitest'
import { evalExpr, pressKey, type KeypadKey } from './calc'
import { formatMoney, fromUsdCents, minorToInput, toUsdCents } from './currency'
import { billingCycle, dayHeader, dayLabel, lastWorkday, monthLabel, monthRanges, periodRange, shiftCycle, timeTicks } from './dates'

const type = (keys: KeypadKey[], digits = 2) => keys.reduce((e, k) => pressKey(e, k, digits), '')

describe('键盘算式', () => {
  it('支持加减，并用整数计算避免小数误差', () => {
    expect(evalExpr('12.5+8', 2)).toBe(2050)
    expect(evalExpr('0.1+0.2', 2)).toBe(30)
    expect(evalExpr('100-25.5', 2)).toBe(7450)
    expect(evalExpr('980+300', 0)).toBe(1280)
    expect(evalExpr('', 2)).toBeNull()
    expect(evalExpr('12+', 2)).toBe(1200)
  })

  it('限制小数位数，日元不能输小数点', () => {
    expect(type(['1', '.', '2', '3', '4'])).toBe('1.23')
    expect(type(['1', '.', '5'], 0)).toBe('15')
    expect(type(['.', '5'])).toBe('0.5')
  })

  it('处理前导零、连续运算符和退格', () => {
    expect(type(['0', '0', '7'])).toBe('7')
    expect(type(['00'])).toBe('0')
    expect(type(['5', '+', '-', '3'])).toBe('5-3')
    expect(type(['+', '5'])).toBe('5')
    expect(type(['5', '.', '+'])).toBe('5+')
    expect(type(['1', '2', 'back'])).toBe('1')
  })
})

describe('货币', () => {
  it('格式化各币种', () => {
    expect(formatMoney(123456, 'USD')).toBe('$1,234.56')
    expect(formatMoney(53300, 'CNY')).toBe('¥533.00')
    expect(formatMoney(1280, 'JPY')).toBe('JP¥1,280')
    expect(formatMoney(-680, 'HKD')).toBe('-HK$6.80')
    expect(formatMoney(4200, 'USD', { trimZeros: true })).toBe('$42')
  })

  it('换算成美分再换回来', () => {
    expect(toUsdCents(1280, 'JPY', 161.05)).toBe(795)
    expect(toUsdCents(53300, 'CNY', 6.6706)).toBe(7990)
    expect(toUsdCents(1234, 'USD', 1)).toBe(1234)
    expect(fromUsdCents(10000, 'JPY', 161.05)).toBe(16105)
  })

  it('最小单位转回键盘输入', () => {
    expect(minorToInput(1250, 'USD')).toBe('12.5')
    expect(minorToInput(1200, 'USD')).toBe('12')
    expect(minorToInput(1280, 'JPY')).toBe('1280')
  })
})

describe('日期区间', () => {
  it('周可以从周一或周日开始', () => {
    // 2026-12-04 是周五
    expect(periodRange('week', '2026-12-04', 1)).toEqual({ start: '2026-11-30', end: '2026-12-06' })
    expect(periodRange('week', '2026-12-04', 0)).toEqual({ start: '2026-11-29', end: '2026-12-05' })
    expect(periodRange('week', '2026-11-30', 1)).toEqual({ start: '2026-11-30', end: '2026-12-06' })
    expect(periodRange('month', '2026-02-14', 1)).toEqual({ start: '2026-02-01', end: '2026-02-28' })
  })

  it('列表日期标题', () => {
    expect(dayHeader('2026-12-04', '2026-12-04')).toBe('今天 · 12月4日 周五')
    expect(dayHeader('2026-12-03', '2026-12-04')).toBe('昨天 · 12月3日 周四')
    expect(dayHeader('2025-12-03', '2026-12-04')).toBe('2025年12月3日 周三')
  })
})

describe('对比和刻度用的日期', () => {
  it('本月和上月同一段比，以前的月份整月比', () => {
    expect(monthRanges('2026-12', '2026-12-25')).toEqual({ start: '2026-12-01', end: '2026-12-31', prevStart: '2026-11-01', prevEnd: '2026-11-25' })
    expect(monthRanges('2026-11', '2026-12-25')).toEqual({ start: '2026-11-01', end: '2026-11-30', prevStart: '2026-10-01', prevEnd: '2026-10-31' })
    // 3/31 时上个月没有 31 号
    expect(monthRanges('2026-03', '2026-03-31').prevEnd).toBe('2026-02-28')
  })

  it('周末退到周五，工作日不变', () => {
    expect(lastWorkday('2026-12-25')).toBe('2026-12-25')
    expect(lastWorkday('2026-12-26')).toBe('2026-12-25')
    expect(lastWorkday('2026-12-27')).toBe('2026-12-25')
    expect(lastWorkday('2026-12-28')).toBe('2026-12-28')
  })

  it('日期写法：不是今年的带年份', () => {
    expect(dayLabel('2026-12-04', '2026-12-25')).toBe('12月4日')
    expect(dayLabel('2025-12-04', '2026-12-25')).toBe('2025年12月4日')
    expect(monthLabel('2026-08', '2026-12-25')).toBe('8月')
    expect(monthLabel('2025-12', '2026-12-25')).toBe('2025年12月')
  })

  it('时间轴刻度：短的按天从今天往前数，长的落在每月 1 号，数量不会太多', () => {
    expect(timeTicks('2026-12-25', '2026-12-25')).toEqual([{ date: '2026-12-25', label: '12/25' }])
    expect(timeTicks('2026-11-25', '2026-12-25').map((t) => t.label)).toEqual(['11/27', '12/4', '12/11', '12/18', '12/25'])
    expect(timeTicks('2026-06-25', '2026-12-25').map((t) => t.label)).toEqual(['7月', '8月', '9月', '10月', '11月', '12月'])
    expect(timeTicks('2025-12-25', '2026-12-25').map((t) => t.label)).toEqual(['2026年', '3月', '5月', '7月', '9月', '11月'])
    for (const start of ['2026-12-20', '2026-10-11', '2026-10-10', '2025-01-01', '2020-03-01']) {
      const n = timeTicks(start, '2026-12-25').length
      expect(n).toBeGreaterThan(1)
      expect(n).toBeLessThanOrEqual(7)
    }
  })
})

describe('信用卡账单周期', () => {
  it('账单日当天算本期', () => {
    expect(billingCycle(5, '2026-12-05')).toEqual({ start: '2026-11-06', end: '2026-12-05' })
    expect(billingCycle(5, '2026-12-04')).toEqual({ start: '2026-11-06', end: '2026-12-05' })
    expect(billingCycle(5, '2026-12-06')).toEqual({ start: '2026-12-06', end: '2027-01-05' })
  })

  it('账单日大于当月天数时按月底算', () => {
    expect(billingCycle(31, '2026-02-15')).toEqual({ start: '2026-02-01', end: '2026-02-28' })
    expect(billingCycle(31, '2026-03-10')).toEqual({ start: '2026-03-01', end: '2026-03-31' })
    expect(billingCycle(30, '2026-03-31')).toEqual({ start: '2026-03-31', end: '2026-04-30' })
  })

  it('前后挪周期', () => {
    const c = billingCycle(5, '2026-12-04')
    expect(shiftCycle(5, c, -1)).toEqual({ start: '2026-10-06', end: '2026-11-05' })
    expect(shiftCycle(5, c, 2)).toEqual({ start: '2027-01-06', end: '2027-02-05' })
  })
})
