import { CURRENCIES, formatMoney, minorToInput, toMinor } from '@shared/currency'
import { dayLabel, relativeDays } from '@shared/dates'
import type { AssetAccount } from '@shared/types'
import { IconCalendar } from '@tabler/icons-react'
import { useState } from 'react'
import { showCelebrate, showToast } from '@/components/Toast'
import { Empty, PageHeader, ToneText, signedMoney, toneOf, useBack } from '@/components/ui'
import { useLookup, useToday } from '@/db/hooks'
import { snapOn, totalOn } from '@/lib/assetTrend'
import { saveBalances, useAssets } from '@/lib/assets'
import { useRateOn } from '@/lib/fx'
import { ASSET_TYPES } from '@/lib/icons'
import { usePrefs } from '@/lib/prefs'

/** 输入框里的数字；没填或填得不对是 null。从网银复制来的逗号、货币符号会去掉 */
function parseBalance(text: string, account: AssetAccount): number | null {
  const n = Number.parseFloat(text.replace(/[^\d.]/g, ''))
  return Number.isFinite(n) ? toMinor(n, account.currency) : null
}

/** 一次把几个平台的余额都更新了，日期都记同一天 */
export default function AssetUpdate() {
  const lk = useLookup()
  const data = useAssets()
  const prefs = usePrefs()
  const rateOn = useRateOn()
  const back = useBack('/assets')
  const today = useToday()
  const [date, setDate] = useState(today)
  const [texts, setTexts] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  if (!lk || !data) return null

  const accounts = data.accounts.filter((a) => !a.archived)
  const me = lk.member(prefs.me)
  // 自己的在最前，然后是共同的，最后是对方的
  const groups = [
    { id: prefs.me, title: '我的' },
    { id: null, title: '共同的' },
    ...lk.members.filter((m) => m.id !== prefs.me).map((m) => ({ id: m.id as string | null, title: `${m.name}的` })),
  ]
    .map((g) => ({ ...g, accounts: accounts.filter((a) => a.ownerId === g.id) }))
    .filter((g) => g.accounts.length)

  const entries = accounts.flatMap((account) => {
    const balance = parseBalance(texts[account.id] ?? '', account)
    return balance === null ? [] : [{ account, balance }]
  })

  // 预览：假设这些余额已经记上，那天的总资产是多少
  const input = { history: data.history, accounts: data.accounts, today, currency: prefs.displayCurrency, rateOn }
  const before = totalOn(input, date)
  const preview = new Map(data.history)
  for (const { account, balance } of entries) {
    const list = data.history.get(account.id) ?? []
    const base = snapOn(list, date) ?? list[0]
    preview.set(account.id, [
      ...list.filter((s) => s.date < date),
      { ...(base ?? { id: '', accountId: account.id, note: '', createdAt: 0, updatedAt: 0, deleted: 0, dirty: 0, amountUsd: 0 }), date, balance, fxRate: rateOn(account.currency, date)?.rate ?? base?.fxRate ?? 1 },
    ])
  }
  const after = totalOn({ ...input, history: preview }, date)

  const save = async () => {
    if (!entries.length) {
      showToast('先填一个平台的余额')
      return
    }
    setBusy(true)
    try {
      await saveBalances(entries, date)
      if (me) showCelebrate(me.avatar)
      showToast(`${entries.length} 个平台的余额记好啦`)
      back()
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="pb-8">
      <PageHeader title="更新余额" back="/assets" />
      {accounts.length === 0 ? (
        <Empty avatar={me?.avatar ?? 'dog-shiba'} title="还没有添加平台" />
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            void save()
          }}
        >
          <div className="mb-3 flex items-center justify-between px-1 text-[13px] text-mute">
            <span>只填变了的，没变的空着就行</span>
            <label className="chip press relative">
              <IconCalendar size={14} />
              {date === today ? '今天的余额' : `${dayLabel(date, today)}的余额`}
              <input type="date" value={date} max={today} onChange={(e) => e.target.value && setDate(e.target.value > today ? today : e.target.value)} className="absolute inset-0 opacity-0" aria-label="余额日期" />
            </label>
          </div>

          {groups.map((g) => (
            <section key={g.title} className="mb-4">
              <div className="section-title">{g.title}</div>
              <div className="card overflow-hidden">
                {g.accounts.map((a) => {
                  const T = ASSET_TYPES[a.type]
                  const last = snapOn(data.history.get(a.id), date)
                  const text = texts[a.id] ?? ''
                  const balance = parseBalance(text, a)
                  const delta = balance !== null && last ? balance - last.balance : null
                  return (
                    <label key={a.id} className="row-dash flex items-center gap-2.5 px-3 py-2">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-[1.5px] border-ink" style={{ background: T.color }}>
                        <T.icon size={17} stroke={1.8} />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[14px]">{a.name}</span>
                        <span className="block truncate text-[12px] text-mute">
                          {delta !== null ? (
                            <ToneText tone={toneOf(delta)}>{delta ? signedMoney(delta, a.currency) : '没有变化'}</ToneText>
                          ) : last ? (
                            `${relativeDays(last.date, today)} ${formatMoney(last.balance, a.currency)}`
                          ) : (
                            '还没记过'
                          )}
                        </span>
                      </span>
                      <span className="field flex !w-[136px] shrink-0 items-center gap-1 !px-2.5 !py-1.5">
                        <span className="num text-[13px] text-mute">{CURRENCIES[a.currency].symbol}</span>
                        <input
                          className="num w-full min-w-0 bg-transparent text-right outline-none placeholder:font-normal placeholder:text-faint"
                          inputMode={CURRENCIES[a.currency].digits ? 'decimal' : 'numeric'}
                          placeholder={last ? minorToInput(last.balance, a.currency) : '0'}
                          value={text}
                          onChange={(e) => setTexts((t) => ({ ...t, [a.id]: e.target.value.replace(/[^\d.,]/g, '') }))}
                          aria-label={`${a.name}的余额`}
                        />
                      </span>
                    </label>
                  )
                })}
              </div>
            </section>
          ))}

          <div className="mb-2 flex items-baseline justify-between px-1 text-[13px] text-mute">
            <span>{entries.length ? `更新 ${entries.length} 个平台后，总资产` : '总资产'}</span>
            <span>
              {after !== before && (
                <ToneText tone={toneOf(after - before)}>
                  <span className="mr-1.5">{signedMoney(after - before, prefs.displayCurrency)}</span>
                </ToneText>
              )}
              <span className="num text-[16px] text-text">{formatMoney(after, prefs.displayCurrency)}</span>
            </span>
          </div>
          <button type="submit" disabled={busy || !entries.length} className="press w-full rounded-2xl border-[1.5px] border-ink bg-honey py-3 text-[16px] font-semibold disabled:opacity-50">
            记下
          </button>
        </form>
      )}
    </div>
  )
}
