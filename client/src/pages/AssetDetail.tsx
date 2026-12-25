import { evalExpr, pressKey } from '@shared/calc'
import { CURRENCIES, formatMoney } from '@shared/currency'
import { dayLabel, monthDay, relativeDays } from '@shared/dates'
import { IconCalendar, IconTrash } from '@tabler/icons-react'
import { useMemo, useState } from 'react'
import { TrendChart } from '@/components/charts'
import { Keypad } from '@/components/Keypad'
import { Mascot } from '@/components/Mascot'
import { Sheet } from '@/components/Sheet'
import { showCelebrate, showToast } from '@/components/Toast'
import { Empty, PageHeader, ToneText, cx, signedMoney, toneOf, useGo } from '@/components/ui'
import { db, touched } from '@/db/db'
import { useLookup, useToday } from '@/db/hooks'
import { archivedOn, buildTrend, valueOn } from '@/lib/assetTrend'
import { saveBalances, useAssets } from '@/lib/assets'
import { useRateOn } from '@/lib/fx'
import { ASSET_TYPES } from '@/lib/icons'
import { usePrefs } from '@/lib/prefs'

export default function AssetDetail({ params }: { params: { id: string } }) {
  const lk = useLookup()
  const data = useAssets()
  const rateOn = useRateOn()
  const prefs = usePrefs()
  const currency = prefs.displayCurrency
  const go = useGo()
  const today = useToday()
  const [open, setOpen] = useState(false)
  const [expr, setExpr] = useState('')
  const [date, setDate] = useState(today)
  const [busy, setBusy] = useState(false)
  const [picked, setPicked] = useState<string | null>(null)

  const account = data?.accounts.find((a) => a.id === params.id)
  // 单个平台按它自己的币种画，不掺汇率
  const points = useMemo(
    () => (data && account ? buildTrend({ history: data.history, accounts: [{ ...account, archived: 0 }], today, currency: account.currency, rateOn: () => undefined }, null) : []),
    [data, account, today],
  )
  if (!lk || !data) return null
  if (!account) {
    return (
      <div>
        <PageHeader title="资产" back="/assets" />
        <Empty avatar="dog-shiba" title="这个平台不存在了" />
      </div>
    )
  }
  const T = ASSET_TYPES[account.type]
  const owner = lk.member(account.ownerId)
  const history = data.history.get(account.id) ?? []
  const latest = history.at(-1)
  const converted = latest && account.currency !== currency
    ? valueOn({ currency, rateOn }, account, latest, latest.balance, points.at(-1)?.date ?? today)
    : null
  const digits = CURRENCIES[account.currency].digits
  const amount = evalExpr(expr, digits)

  const startUpdate = () => {
    setExpr('')
    setDate(today)
    setOpen(true)
  }

  const save = async () => {
    if (amount === null || amount < 0) {
      showToast('输入当前余额')
      return
    }
    setBusy(true)
    try {
      await saveBalances([{ account, balance: amount }], date)
      setOpen(false)
      const me = lk.member(prefs.me)
      if (me) showCelebrate(me.avatar)
      showToast('余额记好啦')
    } finally {
      setBusy(false)
    }
  }

  const removeSnap = async (id: string) => {
    if (!window.confirm('删除这条余额记录？')) return
    await db.assetSnapshots.update(id, touched({ deleted: 1 as const }))
  }

  const rows = [...history].reverse()
  const sameDay = history.findLast((s) => s.date === date)
  const gone = archivedOn(account)
  const point = points.find((p) => p.date === picked)
  const first = points[0]
  const growth = first ? points[points.length - 1].value - first.value : 0

  return (
    <div className="pb-6">
      <PageHeader
        title={account.name}
        back="/assets"
        right={
          <button type="button" className="press text-[15px]" onClick={() => go(`/assets/${account.id}/edit`)}>
            编辑
          </button>
        }
      />

      <div className="card relative overflow-hidden px-4 py-3" style={{ background: T.color }}>
        <div className="flex items-center gap-1.5 text-[12px]">
          <T.icon size={15} />
          {T.name} · {owner ? owner.name : '共同'} · {CURRENCIES[account.currency].name}
          {gone ? ` · ${dayLabel(gone, today)}停用` : ''}
        </div>
        <div className="num mt-1 text-[30px] leading-tight">{latest ? formatMoney(latest.balance, account.currency) : '还没记余额'}</div>
        {latest && (
          <div className="text-[12px] text-ink/70">
            {converted !== null && `≈ ${formatMoney(converted, currency)} · `}
            {relativeDays(latest.date, today)}更新
          </div>
        )}
        {owner && <Mascot avatar={owner.avatar} size={48} className="absolute right-3 bottom-2" />}
      </div>

      <button type="button" onClick={startUpdate} className="press mt-3 w-full rounded-2xl border-[1.5px] border-ink bg-honey py-3 text-[16px] font-semibold">
        更新余额
      </button>

      {points.length > 1 && (
        <div className="card mt-3 px-3 pt-3 pb-1.5">
          <div className="mb-1.5 flex h-[22px] items-baseline justify-between text-[13px] leading-[22px] text-mute">
            <span>{point ? dayLabel(point.date, today) : `${dayLabel(first.date, today)}到现在`}</span>
            {point ? <span className="num text-[15px] text-text">{formatMoney(point.value, account.currency)}</span> : <ToneText tone={toneOf(growth)}>{growth ? signedMoney(growth, account.currency) : '没有变化'}</ToneText>}
          </div>
          <TrendChart points={points} color={T.color} format={(v) => formatMoney(v, account.currency, { compact: true })} selected={picked} onSelect={setPicked} height={140} />
        </div>
      )}

      {rows.length > 0 && (
        <>
          <div className="section-title mt-4">余额记录</div>
          <div className="card overflow-hidden">
            {rows.map((s, i) => {
              const prev = rows[i + 1]
              const delta = prev ? s.balance - prev.balance : null
              return (
                <div key={s.id} className={cx('row-dash flex items-center gap-2 px-3 py-2.5', s.date === picked && 'bg-honey-soft')}>
                  <span className="w-24 text-[13px] text-mute">{s.date}</span>
                  <span className="num flex-1 text-[15px]">{formatMoney(s.balance, account.currency)}</span>
                  {delta !== null && (
                    <span className="num text-[12px] !font-medium">
                      <ToneText tone={toneOf(delta)}>{delta ? signedMoney(delta, account.currency, { trimZeros: true }) : '没变'}</ToneText>
                    </span>
                  )}
                  <button type="button" onClick={() => removeSnap(s.id)} className="press p-1 text-faint" aria-label="删除这条记录">
                    <IconTrash size={16} />
                  </button>
                </div>
              )
            })}
          </div>
        </>
      )}

      <Sheet open={open} onClose={() => setOpen(false)} title={`${account.name} 现在有多少`}>
        <div className="card mb-2 flex items-center justify-between px-3 py-2">
          <label className="chip press relative">
            <IconCalendar size={14} />
            {date === today ? '今天' : monthDay(date)}
            <input type="date" value={date} max={today} onChange={(e) => e.target.value && setDate(e.target.value > today ? today : e.target.value)} className="absolute inset-0 opacity-0" aria-label="余额日期" />
          </label>
          <span className={cx('num text-[26px]', !expr && 'text-faint')}>{formatMoney(amount ?? 0, account.currency)}</span>
        </div>
        {latest && (
          <p className="mb-2 px-1 text-[12px] text-mute">
            {sameDay ? `${date === today ? '今天' : '这天'}已经记过 ${formatMoney(sameDay.balance, account.currency)}，记下后换成新的` : `上次：${formatMoney(latest.balance, account.currency)}（${latest.date}）`}
          </p>
        )}
        <Keypad onKey={(k) => setExpr((e) => pressKey(e, k, digits))} onDone={save} noDecimal={digits === 0} busy={busy} doneLabel="记下" />
      </Sheet>
    </div>
  )
}
