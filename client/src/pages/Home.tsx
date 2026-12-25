import { billingCycle, dayHeader, diffDays, monthRanges } from '@shared/dates'
import { IconChevronLeft, IconChevronRight, IconPaw, IconSearch } from '@tabler/icons-react'
import dayjs from 'dayjs'
import { useMemo, useState } from 'react'
import { ExpenseRow } from '@/components/ExpenseRow'
import { Mascot } from '@/components/Mascot'
import { DisplayCurrencyToggle, Empty, MethodBadge, ToneText, cx, memberColors, useGo, useMoney } from '@/components/ui'
import { isCreditCard, useExpenses, useLookup, usePhotoCounts, useToday } from '@/db/hooks'
import { usePrefs } from '@/lib/prefs'
import { byNewest, changePct, changeText, displayExpenses, groupList, groupSum, sumExpenses } from '@/lib/stats'

export default function Home() {
  const lk = useLookup()
  const prefs = usePrefs()
  const { currency, rate, fmt } = useMoney()
  const go = useGo()
  const today = useToday()
  const thisMonth = today.slice(0, 7)
  /** 在看哪个月；null 就是本月，跨月之后自动换到新的月份 */
  const [pickedMonth, setPickedMonth] = useState<string | null>(null)
  const month = pickedMonth ?? thisMonth
  const setMonth = (v: string) => setPickedMonth(v === thisMonth ? null : v)
  /** 点顶部的小卡片筛选：按谁花的，或者按某张信用卡 */
  const [filter, setFilter] = useState<{ kind: 'spender' | 'method'; id: string } | null>(null)

  const m = dayjs(`${month}-01`)
  const isThisMonth = month === thisMonth
  const { start, end, prevStart, prevEnd } = monthRanges(month, today)

  const expenses = useExpenses(start, end)
  const prevExpenses = useExpenses(prevStart, prevEnd)
  const current = useMemo(() => displayExpenses(expenses ?? [], currency, rate), [expenses, currency, rate])
  const previousTotal = useMemo(() => sumExpenses(displayExpenses(prevExpenses ?? [], currency, rate)), [prevExpenses, currency, rate])
  const shown = useMemo(
    () =>
      current
        .filter((e) => !filter || (filter.kind === 'spender' ? e.spenderId === filter.id : e.methodId === filter.id))
        .sort(byNewest),
    [current, filter],
  )
  const photoCounts = usePhotoCounts(shown.map((e) => e.id))

  if (!lk) return null
  const me = lk.member(prefs.me)
  const other = lk.members.find((x) => x.id !== prefs.me)
  const total = sumExpenses(current)
  const change = changeText(changePct(total, previousTotal), isThisMonth ? '上月同期' : '上月')
  const bySpender = groupSum(current, (e) => e.spenderId)
  const byMethod = groupSum(current, (e) => e.methodId)
  const days = groupList(shown, (e) => e.date)
  const cards = lk.methods.filter((pm) => isCreditCard(pm) && !pm.hidden)
  // 最多一屏放三张；更多信用卡时左右滑，第四张露出一点边
  const tile = cx('card press shrink-0 py-1.5 text-left', lk.members.length + cards.length > 3 ? 'w-[31%] px-1.5' : 'w-[calc((100%-16px)/3)] px-2')

  return (
    <div className="pb-4">
      <div className="safe-top mb-3 flex items-center justify-between">
        <div className="flex items-center gap-1.5 text-[17px] font-semibold">
          <IconPaw size={20} />
          喵汪账本
        </div>
        <div className="flex items-center gap-1">
          <button type="button" className="press p-1" aria-label="上个月" onClick={() => setMonth(m.subtract(1, 'month').format('YYYY-MM'))}>
            <IconChevronLeft size={18} />
          </button>
          <label className="chip press relative">
            {m.year()}年{m.month() + 1}月
            <input
              type="month"
              value={month}
              onChange={(e) => e.target.value && setMonth(e.target.value)}
              className="absolute inset-0 opacity-0"
              aria-label="选择月份"
            />
          </label>
          <button
            type="button"
            className="press p-1 disabled:opacity-30"
            aria-label="下个月"
            disabled={isThisMonth}
            onClick={() => setMonth(m.add(1, 'month').format('YYYY-MM'))}
          >
            <IconChevronRight size={18} />
          </button>
          <button type="button" className="press -mr-1.5 ml-1 p-1.5" aria-label="搜索" onClick={() => go('/search')}>
            <IconSearch size={20} />
          </button>
        </div>
      </div>

      <div className="card relative overflow-hidden bg-honey-soft! px-4 py-3">
        <div className="flex items-center gap-2 text-[12px] text-mute">
          {isThisMonth ? '本月' : `${m.month() + 1}月`}一共花了
          <DisplayCurrencyToggle />
        </div>
        <div className="num mt-0.5 text-[30px] leading-tight">{fmt(total)}</div>
        <div className="text-[12px]">
          <ToneText tone={change.tone}>{change.text}</ToneText>
        </div>
        <div className="absolute right-3 bottom-2 flex items-end">
          {me && <Mascot avatar={me.avatar} size={46} className="anim-bob" />}
          {other && <Mascot avatar={other.avatar} size={46} className="-ml-2 anim-bob [animation-delay:.6s]" />}
        </div>
      </div>

      <div className="-mx-4 mt-1 mb-3 flex gap-2 overflow-x-auto px-4 py-1 [scrollbar-width:none]">
        {lk.members.map((mb) => {
          const c = memberColors(mb)
          const active = filter?.kind === 'spender' && filter.id === mb.id
          const sum = bySpender.get(mb.id) ?? 0
          return (
            <button
              type="button"
              key={mb.id}
              onClick={() => setFilter(active ? null : { kind: 'spender', id: mb.id })}
              className={cx(tile, active && 'outline-2 outline-offset-2 outline-ink')}
              style={{ background: c.tint }}
            >
              <div className="flex items-center gap-1 text-[12px]">
                <Mascot avatar={mb.avatar} size={22} />
                <span className="truncate">{mb.name}花的</span>
              </div>
              <div className="num mt-0.5 text-[15px]">{fmt(sum, { trimZeros: true })}</div>
            </button>
          )
        })}
        {cards.map((pm) => {
          const active = filter?.kind === 'method' && filter.id === pm.id
          const sum = byMethod.get(pm.id) ?? 0
          const left = diffDays(billingCycle(pm.statementDay ?? 1, today).end, today)
          return (
            <button
              type="button"
              key={pm.id}
              onClick={() => setFilter(active ? null : { kind: 'method', id: pm.id })}
              className={cx(tile, active && 'outline-2 outline-offset-2 outline-ink')}
              style={{ background: `${pm.color}66` }}
            >
              <div className="flex items-center gap-1 text-[12px]">
                <MethodBadge method={pm} size={18} />
                <span className="truncate">{pm.name}</span>
              </div>
              <div className="num mt-0.5 text-[15px]">{fmt(sum, { trimZeros: true })}</div>
              <div className="text-[11px] text-mute">{left === 0 ? '今天出账' : left === 1 ? '明天出账' : `${left} 天后出账`}</div>
            </button>
          )
        })}
      </div>

      {expenses && shown.length === 0 && (
        <Empty avatar={me?.avatar ?? 'cat-orange'} title={filter ? '没有符合的账' : '这个月还没有记账'}>
          点下面的「+」记第一笔吧
        </Empty>
      )}

      {[...days.entries()].map(([date, list]) => (
        <section key={date} className="mb-3">
          <div className="mx-1 mb-1.5 flex justify-between text-[12px] text-mute">
            <span>{dayHeader(date, today)}</span>
            <span className="num !font-medium">{fmt(sumExpenses(list))}</span>
          </div>
          <div className="card overflow-hidden">
            {list.map((e) => (
              <ExpenseRow key={e.id} e={e} lk={lk} currency={currency} photos={photoCounts.get(e.id)} />
            ))}
          </div>
        </section>
      ))}

      {shown.length > 0 && (
        <div className="py-2 text-center text-[12px] text-faint">· 这个月就这些啦 ·</div>
      )}
    </div>
  )
}

