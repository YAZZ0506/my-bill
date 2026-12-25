import { CURRENCIES, CURRENCY_LIST, formatMoney, minorToInput, toMinor, toUsdCents } from '@shared/currency'
import { dayLabel, diffDays } from '@shared/dates'
import type { CurrencyCode, Subscription } from '@shared/types'
import { IconPlus } from '@tabler/icons-react'
import { useLiveQuery } from 'dexie-react-hooks'
import { type ReactNode, useState } from 'react'
import { Mascot } from '@/components/Mascot'
import { Sheet } from '@/components/Sheet'
import { showToast } from '@/components/Toast'
import { CategoryBadge, ChipStrip, Empty, MethodBadge, PageHeader, cx, useMoney } from '@/components/ui'
import { alive, db, newId, syncFields, touched } from '@/db/db'
import { type Lookup, useLookup, useToday } from '@/db/hooks'
import { rateOf, usdToDisplay } from '@/lib/fx'
import { usePrefs } from '@/lib/prefs'
import { dueInMonth, nextDue, recordDue, startFrom, useSubscriptions } from '@/lib/subscriptions'

/** 每月订阅：设一次，之后到了扣款日自动记一笔 */
export default function Subscriptions() {
  const lk = useLookup()
  const subs = useSubscriptions()
  const { currency, rates, fmt } = useMoney()
  const today = useToday()
  const [editing, setEditing] = useState<Subscription | 'new' | null>(null)
  if (!lk || !subs) return null

  const amountOf = (s: Subscription) =>
    s.currency === currency ? s.amount : usdToDisplay(toUsdCents(s.amount, s.currency, rateOf(rates, s.currency)), currency, rates)
  const active = subs
    .flatMap((s) => {
      const next = nextDue(s, today)
      return next ? [{ s, next, amount: amountOf(s) }] : []
    })
    .sort((a, b) => (a.next === b.next ? b.s.amount - a.s.amount : a.next < b.next ? -1 : 1))
  const stopped = subs.filter((s) => s.stoppedAt)
  const total = active.reduce((sum, { amount }) => sum + amount, 0)

  const row = (s: Subscription, hint: string, amount: number) => (
    <button type="button" key={s.id} onClick={() => setEditing(s)} className={cx('row-dash flex w-full items-center gap-2.5 px-3 py-2.5 text-left', s.stoppedAt && 'opacity-55')}>
      <CategoryBadge category={lk.category(s.categoryId)} />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[14px]">{s.name}</span>
        <span className="flex min-w-0 items-center gap-1 text-[12px] text-mute">
          每月 {s.day} 号
          <MethodBadge method={lk.method(s.methodId)} size={15} />
          <span className="truncate">{lk.method(s.methodId)?.name ?? '未选支付方式'}</span>
        </span>
      </span>
      {lk.member(s.spenderId) && <Mascot avatar={lk.member(s.spenderId)!.avatar} size={24} title={`${lk.member(s.spenderId)!.name}花的`} className="shrink-0" />}
      <span className="min-w-[66px] text-right">
        <span className="num block text-[15px]">{formatMoney(s.amount, s.currency)}</span>
        <span className="block text-[11px] text-mute">{s.currency === currency ? hint : `≈ ${fmt(amount)} · ${hint}`}</span>
      </span>
    </button>
  )

  return (
    <div className="pb-8">
      <PageHeader
        title="每月订阅"
        back="/me"
        right={
          <button type="button" className="press" onClick={() => setEditing('new')} aria-label="加一个订阅">
            <IconPlus size={22} />
          </button>
        }
      />
      {subs.length === 0 ? (
        <Empty avatar={lk.members[0]?.avatar ?? 'cat-orange'} title="还没有订阅">
          Netflix、iCloud、话费、房租……每个月固定要扣的，设一次就行，到了那天会自动记一笔
          <button type="button" className="chip press mt-3 !px-4 !py-1.5 text-text" onClick={() => setEditing('new')}>
            <IconPlus size={14} />
            加一个
          </button>
        </Empty>
      ) : (
        <>
          {active.length > 0 && (
            <>
              <div className="card mb-4 bg-honey-soft! px-4 py-3">
                <div className="text-[12px] text-mute">每个月固定要扣</div>
                <div className="num text-[28px] leading-tight">{fmt(total)}</div>
                <div className="text-[12px] text-mute">
                  {active.length} 个订阅 · 一年大约 {fmt(total * 12, { whole: true })}
                </div>
              </div>
              <div className="card overflow-hidden">{active.map(({ s, next, amount }) => row(s, diffDays(next, today) === 1 ? '明天扣' : `${diffDays(next, today)} 天后扣`, amount))}</div>
            </>
          )}
          {stopped.length > 0 && (
            <>
              <div className="section-title mt-4">已经停掉</div>
              <div className="card overflow-hidden">{stopped.map((s) => row(s, `${dayLabel(s.stoppedAt!, today)}停`, amountOf(s)))}</div>
            </>
          )}
          <p className="mt-2 px-1 text-[12px] leading-relaxed text-mute">到了扣款日会自动记一笔，几天没打开也会补上。哪个月金额不一样，直接改那个月的那笔账就行，不影响以后。</p>
        </>
      )}
      {editing && <SubscriptionSheet lk={lk} sub={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
    </div>
  )
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="mb-3">
      <div className="mb-1 text-[12px] text-mute">{label}</div>
      {children}
    </div>
  )
}

function SubscriptionSheet({ lk, sub, onClose }: { lk: Lookup; sub: Subscription | null; onClose: () => void }) {
  const prefs = usePrefs()
  const today = useToday()
  const visibleMethods = lk.methods.filter((m) => !m.hidden || m.id === sub?.methodId)
  const visibleCategories = lk.categories.filter((c) => !c.hidden || c.id === sub?.categoryId)
  const [name, setName] = useState(sub?.name ?? '')
  const [amountText, setAmountText] = useState(sub ? minorToInput(sub.amount, sub.currency) : '')
  const [currency, setCurrency] = useState<CurrencyCode>(sub?.currency ?? prefs.defaultCurrency)
  const [day, setDay] = useState(sub?.day ?? Number(today.slice(8)))
  const [spenderId, setSpenderId] = useState(sub?.spenderId ?? prefs.me ?? lk.members[0].id)
  const [methodId, setMethodId] = useState(sub ? sub.methodId : ((visibleMethods.find((m) => m.id === prefs.lastMethodId) ?? visibleMethods[0])?.id ?? null))
  const [categoryId, setCategoryId] = useState(sub?.categoryId ?? (visibleCategories.find((c) => c.id === 'c-other') ?? visibleCategories[0])?.id ?? '')
  const [include, setInclude] = useState<boolean | null>(null)
  const [busy, setBusy] = useState(false)
  const recorded = useLiveQuery(() => (sub ? db.expenses.where('subscriptionId').equals(sub.id).filter(alive).toArray() : []), [sub?.id])

  // 新加的、换了日子的、停掉之后恢复的：要重新定从哪天开始记
  const reschedule = !sub || !!sub.stoppedAt || sub.day !== day
  const due = dueInMonth(day, today.slice(0, 7))
  const askThisMonth = reschedule && due <= today && !recorded?.some((e) => e.date.slice(0, 7) === due.slice(0, 7))
  const includeThis = askThisMonth && (include ?? due === today)
  const startDate = reschedule ? startFrom(day, today, includeThis) : sub.startDate
  const next = nextDue({ day, startDate, stoppedAt: null }, today)
  /** 今天刚自动记的那笔，改了设置会一起改 */
  const justRecorded = recorded?.some((e) => e.auto === 1 && e.date === today)

  const save = async () => {
    const n = name.trim()
    const amount = toMinor(Number.parseFloat(amountText) || 0, currency)
    if (!n) return showToast('起个名字，比如 Netflix')
    if (amount <= 0) return showToast('填一下每次扣多少')
    setBusy(true)
    try {
      const values = { name: n, amount, currency, day, spenderId, methodId, categoryId, startDate, stoppedAt: null }
      if (sub) await db.subscriptions.update(sub.id, touched(values))
      else await db.subscriptions.add({ ...syncFields(), id: newId(), createdBy: prefs.me, ...values })
      const added = await recordDue()
      showToast(added.length ? `设好啦，这个月的先记上了` : `设好啦，下一次是 ${dayLabel(next ?? today, today)}`)
      onClose()
    } finally {
      setBusy(false)
    }
  }
  const stop = async () => {
    if (!sub) return
    await db.subscriptions.update(sub.id, touched({ stoppedAt: today }))
    showToast('停掉了，以前记的账都还在')
    onClose()
  }
  const remove = async () => {
    if (!sub || !window.confirm(`删除「${sub.name}」这个订阅？以前自动记的账会留着。`)) return
    await db.subscriptions.update(sub.id, touched({ deleted: 1 as const, stoppedAt: sub.stoppedAt ?? today }))
    onClose()
  }

  return (
    <Sheet open onClose={onClose} title={sub ? '改订阅' : '加一个每月订阅'}>
      <Field label="名称">
        <input className="field" value={name} maxLength={30} onChange={(e) => setName(e.target.value)} placeholder="比如 Netflix、iCloud、话费" />
      </Field>
      <div className="flex gap-3">
        <div className="min-w-0 flex-1">
          <Field label="每次扣多少">
            <div className="flex gap-1.5">
              <select className="field !w-auto shrink-0 !px-2" value={currency} onChange={(e) => setCurrency(e.target.value as CurrencyCode)} aria-label="币种">
                {CURRENCY_LIST.map((c) => (
                  <option key={c} value={c}>
                    {CURRENCIES[c].symbol}
                  </option>
                ))}
              </select>
              <input
                className="field num min-w-0"
                inputMode={CURRENCIES[currency].digits ? 'decimal' : 'numeric'}
                value={amountText}
                onChange={(e) => setAmountText(e.target.value.replace(/[^\d.]/g, ''))}
                placeholder="0"
                aria-label="金额"
              />
            </div>
          </Field>
        </div>
        <Field label="每月几号扣">
          <select className="field !w-auto" value={day} onChange={(e) => { setDay(Number(e.target.value)); setInclude(null) }} aria-label="扣款日">
            {Array.from({ length: 31 }, (_, i) => (
              <option key={i + 1} value={i + 1}>
                {i + 1} 号
              </option>
            ))}
          </select>
        </Field>
      </div>
      <Field label="谁花的">
        <div className="flex gap-1.5">
          {lk.members.map((m) => (
            <button type="button" key={m.id} onClick={() => setSpenderId(m.id)} className={cx('chip press !py-0.5', spenderId === m.id && 'chip-on')}>
              <Mascot avatar={m.avatar} size={20} />
              {m.name}
            </button>
          ))}
        </div>
      </Field>
      <Field label="用什么付">
        <ChipStrip>
          {visibleMethods.map((m) => (
            <button type="button" key={m.id} onClick={() => setMethodId(m.id)} className={cx('chip press shrink-0 !py-1 !pl-1.5', methodId === m.id && 'chip-on')}>
              <MethodBadge method={m} size={18} />
              {m.name}
            </button>
          ))}
        </ChipStrip>
      </Field>
      <Field label="算在哪个分类">
        <ChipStrip>
          {visibleCategories.map((c) => (
            <button type="button" key={c.id} onClick={() => setCategoryId(c.id)} className={cx('chip press shrink-0 !py-1 !pl-1.5', categoryId === c.id && 'chip-on')}>
              <CategoryBadge category={c} size={18} />
              {c.name}
            </button>
          ))}
        </ChipStrip>
      </Field>

      {askThisMonth && (
        <label className="mb-3 flex items-center justify-between text-[14px]">
          {due === today ? '今天这笔也记上' : `这个月 ${day} 号的也补一笔`}
          <input type="checkbox" className="h-5 w-5 accent-[#4A3B33]" checked={includeThis} onChange={(e) => setInclude(e.target.checked)} />
        </label>
      )}
      <p className="mb-3 text-[12px] text-mute">
        {next && `下一次自动记：${dayLabel(next, today)}。`}
        {day > 28 && '没有这一天的月份按月底算。'}
        {!!recorded?.length && `已经记过 ${recorded.length} 次，${justRecorded ? '改金额时今天这笔会一起改，更早的不变。' : '改金额从下一次开始算。'}`}
      </p>

      <button type="button" disabled={busy} onClick={save} className="press w-full rounded-2xl border-[1.5px] border-ink bg-honey py-3 text-[16px] font-semibold disabled:opacity-60">
        {sub?.stoppedAt ? '恢复，继续自动记' : '保存'}
      </button>
      {sub && (
        <div className="mt-1 flex text-[14px]">
          {!sub.stoppedAt && (
            <button type="button" onClick={stop} className="press flex-1 py-2">
              停掉
            </button>
          )}
          <button type="button" onClick={remove} className="press flex-1 py-2 text-bad">
            删除
          </button>
        </div>
      )}
    </Sheet>
  )
}
