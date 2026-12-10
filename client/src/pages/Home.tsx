import { billingCycle, dayHeader, diffDays, todayStr } from '@shared/dates'
import { IconChevronLeft, IconChevronRight, IconPaw } from '@tabler/icons-react'
import dayjs from 'dayjs'
import { useMemo, useState } from 'react'
import { ExpenseRow } from '@/components/ExpenseRow'
import { Mascot } from '@/components/Mascot'
import { BucketAvatar, DisplayCurrencyToggle, Empty, ToneText, bucketColors, cx, useMoney } from '@/components/ui'
import { bucketShort, isCardBucket, useExpenses, useLookup, usePhotoCounts } from '@/db/hooks'
import { usePrefs } from '@/lib/prefs'
import { byNewest, changePct, changeText, groupList, sumUsd } from '@/lib/stats'

export default function Home() {
  const lk = useLookup()
  const prefs = usePrefs()
  const money = useMoney()
  const today = todayStr()
  const [month, setMonth] = useState(today.slice(0, 7))
  const [filter, setFilter] = useState<string | null>(null)

  const m = dayjs(`${month}-01`)
  const start = m.format('YYYY-MM-DD')
  const end = m.endOf('month').format('YYYY-MM-DD')
  const isThisMonth = month === today.slice(0, 7)
  // 本月和上月同期比较；以前的月份整月比较
  const prev = m.subtract(1, 'month')
  const prevStart = prev.format('YYYY-MM-DD')
  const prevEnd = isThisMonth
    ? prev.date(Math.min(dayjs(today).date(), prev.daysInMonth())).format('YYYY-MM-DD')
    : prev.endOf('month').format('YYYY-MM-DD')

  const expenses = useExpenses(start, end)
  const prevExpenses = useExpenses(prevStart, prevEnd)
  const shown = useMemo(
    () => (expenses ?? []).filter((e) => !filter || e.bucketId === filter).sort(byNewest),
    [expenses, filter],
  )
  const photoCounts = usePhotoCounts(shown.map((e) => e.id))

  if (!lk) return null
  const me = lk.member(prefs.me)
  const other = lk.members.find((x) => x.id !== prefs.me)
  const total = sumUsd(expenses ?? [])
  const change = changeText(changePct(total, sumUsd(prevExpenses ?? [])), isThisMonth ? '上月同期' : '上月')
  const days = groupList(shown, (e) => e.date)

  return (
    <div className="pb-4">
      <div className="safe-top mb-3 flex items-center justify-between">
        <div className="flex items-center gap-1.5 text-[17px] font-semibold">
          <IconPaw size={20} />
          喵汪账本
        </div>
        <div className="flex items-center gap-1">
          <button type="button" className="press p-1" aria-label="上个月" onClick={() => setMonth(prev.format('YYYY-MM'))}>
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
        </div>
      </div>

      <div className="card relative overflow-hidden bg-honey-soft! px-4 py-3">
        <div className="flex items-center gap-2 text-[12px] text-mute">
          {isThisMonth ? '本月' : `${m.month() + 1}月`}一共花了
          <DisplayCurrencyToggle />
        </div>
        <div className="num mt-0.5 text-[30px] leading-tight">{money.fmt(total)}</div>
        <div className="text-[12px]">
          <ToneText tone={change.tone}>{change.text}</ToneText>
        </div>
        <div className="absolute right-3 bottom-2 flex items-end">
          {me && <Mascot avatar={me.avatar} size={46} className="anim-bob" />}
          {other && <Mascot avatar={other.avatar} size={46} className="-ml-2 anim-bob [animation-delay:.6s]" />}
        </div>
      </div>

      <div className="mt-2 mb-4 grid grid-cols-3 gap-2">
        {lk.buckets.map((b) => {
          const c = bucketColors(b, lk)
          const sum = sumUsd((expenses ?? []).filter((e) => e.bucketId === b.id))
          const active = filter === b.id
          let hint: string | null = null
          if (isCardBucket(b) && b.statementDay) {
            const left = diffDays(billingCycle(b.statementDay, today).end, today)
            hint = left === 0 ? '今天出账' : left === 1 ? '明天出账' : `${left} 天后出账`
          }
          return (
            <button
              type="button"
              key={b.id}
              onClick={() => setFilter(active ? null : b.id)}
              className={cx('card press px-2 py-1.5 text-left', active && 'outline-2 outline-offset-2 outline-ink')}
              style={{ background: c.tint }}
            >
              <div className="flex items-center gap-1 text-[12px]">
                <BucketAvatar bucket={b} lk={lk} size={22} />
                <span className="truncate">{b.name || (isCardBucket(b) ? bucketShort(b, lk) : `${bucketShort(b, lk)}花的`)}</span>
              </div>
              <div className="num mt-0.5 text-[15px]">{money.fmt(sum, { trimZeros: true })}</div>
              {hint && <div className="text-[11px]" style={{ color: c.deep }}>{hint}</div>}
            </button>
          )
        })}
      </div>

      {shown.length === 0 && (
        <Empty avatar={me?.avatar ?? 'cat-orange'} title={filter ? '这一类还没有账' : '这个月还没有记账'}>
          点下面的「+」记第一笔吧
        </Empty>
      )}

      {[...days.entries()].map(([date, list]) => (
        <section key={date} className="mb-3">
          <div className="mx-1 mb-1.5 flex justify-between text-[12px] text-mute">
            <span>{dayHeader(date, today)}</span>
            <span className="num !font-medium">{money.fmt(sumUsd(list))}</span>
          </div>
          <div className="card overflow-hidden">
            {list.map((e) => (
              <ExpenseRow key={e.id} e={e} lk={lk} photos={photoCounts.get(e.id)} />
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

