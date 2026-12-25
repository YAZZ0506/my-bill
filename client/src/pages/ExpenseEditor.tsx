import { evalExpr, hasOperator, pressKey, type KeypadKey } from '@shared/calc'
import { CURRENCIES, CURRENCY_LIST, formatMoney, fromMinor, minorToInput, toUsdCents } from '@shared/currency'
import { addDays, dayLabel, monthDay, todayStr } from '@shared/dates'
import type { CurrencyCode, Expense, Photo } from '@shared/types'
import { IconCalendar, IconCameraPlus, IconChevronDown, IconPencil, IconPhoto, IconRepeat, IconSettings, IconTrash, IconX } from '@tabler/icons-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Keypad } from '@/components/Keypad'
import { Mascot } from '@/components/Mascot'
import { PhotoViewer, Sheet } from '@/components/Sheet'
import { showCelebrate, showToast } from '@/components/Toast'
import { CategoryBadge, ChipStrip, MethodBadge, PageHeader, cardFor, cx, memberColors, useBack, useGo } from '@/components/ui'
import { alive, db, newId, syncFields, touched } from '@/db/db'
import { useLookup } from '@/db/hooks'
import { type ResolvedFx, resolveFx, resolvePending } from '@/lib/fx'
import { processPhoto, useThumbSrc } from '@/lib/photos'
import { setPref, usePrefs } from '@/lib/prefs'
import { recordDue, useSubscriptions } from '@/lib/subscriptions'

interface Form {
  spenderId: string
  methodId: string | null
  currency: CurrencyCode
  expr: string
  categoryId: string | null
  date: string
  note: string
  /** 手动改成账单上的实际美元金额（美分） */
  manualUsd: number | null
  /** 以后每个月这天自动记一笔 */
  repeat: boolean
}

type DraftPhoto = Omit<Photo, keyof ReturnType<typeof syncFields> | 'expenseId' | 'uploaded'> & { isNew: boolean }

interface Draft {
  id: string | undefined
  original: Expense | null
  form: Form
  photos: DraftPhoto[]
  removed: string[]
}
/** 去「管理」加分类、支付方式时，填了一半的内容先放在这里，回来接着填 */
let parked: Draft | null = null

export default function ExpenseEditor({ params }: { params: { id?: string } }) {
  const editingId = params.id
  const lk = useLookup()
  const prefs = usePrefs()
  const back = useBack('/')
  const go = useGo()
  const [draft] = useState(() => (parked?.id === editingId ? parked : null))
  const [form, setForm] = useState<Form | null>(draft?.form ?? null)
  const [photos, setPhotos] = useState<DraftPhoto[]>(draft?.photos ?? [])
  const [removed, setRemoved] = useState<string[]>(draft?.removed ?? [])
  const [processing, setProcessing] = useState(0)
  const [busy, setBusy] = useState(false)
  const [curOpen, setCurOpen] = useState(false)
  const [viewer, setViewer] = useState<DraftPhoto | null>(null)
  /** 查到的汇率，连同它是哪个币种、哪天的 */
  const [found, setFound] = useState<{ key: string; fx: ResolvedFx } | null>(null)
  const [manualOpen, setManualOpen] = useState(false)
  const [manualText, setManualText] = useState('')
  const original = useRef<Expense | null>(draft?.original ?? null)
  const fileInput = useRef<HTMLInputElement>(null)
  const today = todayStr()

  useEffect(() => {
    parked = null
  }, [])

  // 载入要编辑的账，或者按习惯填好默认值
  useEffect(() => {
    if (!lk || form) return
    void (async () => {
      if (editingId) {
        const e = await db.expenses.get(editingId)
        if (!e || e.deleted) {
          showToast('这笔账不存在了')
          back()
          return
        }
        original.current = e
        const ps = await db.photos.where('expenseId').equals(editingId).filter(alive).sortBy('sort')
        setPhotos(ps.map((p) => ({ ...p, isNew: false })))
        setForm({
          spenderId: e.spenderId,
          methodId: e.methodId,
          currency: e.currency,
          expr: minorToInput(e.amount, e.currency),
          categoryId: e.categoryId,
          date: e.date,
          note: e.note,
          manualUsd: e.fxStatus === 'manual' ? e.amountUsd : null,
          repeat: false,
        })
        return
      }
      const last = lk.method(prefs.lastMethodId)
      setForm({
        spenderId: lk.member(prefs.me)?.id ?? lk.members[0].id,
        methodId: last && !last.hidden ? last.id : (lk.methods.find((m) => !m.hidden)?.id ?? null),
        currency: prefs.defaultCurrency,
        expr: '',
        categoryId: null,
        date: today,
        note: '',
        manualUsd: null,
        repeat: false,
      })
    })()
  }, [lk, form, editingId, prefs.me, prefs.lastMethodId, prefs.defaultCurrency, today, back])

  // 外币按消费日期取汇率。换了币种或日期、新汇率还没查到时先不显示「≈」，不拿上一个币种的来凑
  const currency = form?.currency ?? 'USD'
  const date = form?.date ?? today
  const fxKey = `${currency}|${date}`
  useEffect(() => {
    let alive = true
    resolveFx(currency, date).then((fx) => alive && setFound({ key: fxKey, fx }))
    return () => {
      alive = false
    }
  }, [currency, date, fxKey])
  // 改以前的账时，币种和日期没变就沿用当时的汇率：只是改个备注，金额不能跟着变
  const orig = original.current
  const kept: ResolvedFx | null = orig?.fxStatus === 'auto' && orig.currency === currency && orig.date === date ? { rate: orig.fxRate, fxDate: orig.fxDate, status: 'auto' } : null
  const fx = kept ?? (found?.key === fxKey ? found.fx : null)
  /** 这笔账属于哪个还在扣的订阅 */
  const subscription = useSubscriptions()?.find((s) => s.id === orig?.subscriptionId && !s.stoppedAt)

  const digits = CURRENCIES[currency].digits
  const amount = useMemo(() => (form ? (evalExpr(form.expr, digits) ?? 0) : 0), [form, digits])

  if (!lk || !form) return null
  const set = (patch: Partial<Form>) => setForm((f) => (f ? { ...f, ...patch } : f))
  const categories = lk.categories.filter((c) => !c.hidden || c.id === form.categoryId)
  const methods = lk.methods.filter((m) => !m.hidden || m.id === form.methodId)
  const autoUsd = fx ? toUsdCents(amount, currency, fx.rate) : null
  const usdPreview = form.manualUsd ?? autoUsd

  // 用函数式更新：连续快速点按时也基于最新的算式
  const onKey = (k: KeypadKey) => setForm((f) => (f ? { ...f, expr: pressKey(f.expr, k, digits), manualUsd: null } : f))

  const pickCurrency = (c: CurrencyCode) => {
    const value = evalExpr(form.expr, digits)
    // 换币种时保留数字本身，日元去掉小数
    const expr = value === null ? '' : minorToInput(Math.round(fromMinor(value, currency) * 10 ** CURRENCIES[c].digits), c)
    set({ currency: c, expr, manualUsd: null })
    setCurOpen(false)
  }

  const applyManual = () => {
    const v = Number.parseFloat(manualText)
    if (!Number.isFinite(v) || v <= 0) {
      showToast('输入账单上的美元金额')
      return
    }
    set({ manualUsd: Math.round(v * 100) })
    setManualOpen(false)
  }

  const addPhotos = async (files: FileList | null) => {
    if (!files?.length) return
    const list = [...files].slice(0, 9 - photos.length)
    if (files.length > list.length) showToast('一笔最多 9 张照片')
    setProcessing((n) => n + list.length)
    for (const file of list) {
      try {
        const p = await processPhoto(file)
        setPhotos((arr) => [...arr, { id: newId(), ...p, sort: arr.length, isNew: true }])
      } catch {
        showToast('这张照片处理不了')
      } finally {
        setProcessing((n) => n - 1)
      }
    }
  }

  const removePhoto = (p: DraftPhoto) => {
    setPhotos((arr) => arr.filter((x) => x.id !== p.id))
    if (!p.isNew) setRemoved((r) => [...r, p.id])
  }

  /** 去管理页，回来时接着填 */
  const manage = (path: string) => {
    parked = { id: editingId, original: original.current, form, photos, removed }
    go(path)
  }

  const save = async () => {
    if (amount <= 0) {
      showToast(hasOperator(form.expr) && amount < 0 ? '算出来是负数，检查一下' : '先输入金额')
      return
    }
    if (!form.categoryId) {
      showToast('选一个分类')
      return
    }
    if (processing > 0) {
      showToast('照片还在处理，稍等一下')
      return
    }
    const note = form.note.trim()
    if (form.repeat && !note) {
      showToast('在备注里写一下是什么订阅，比如 Netflix')
      return
    }
    setBusy(true)
    try {
      let rate = 1
      let fxDate: string | null = null
      let fxStatus: Expense['fxStatus'] = 'base'
      let amountUsd = amount
      if (currency !== 'USD') {
        if (form.manualUsd) {
          rate = fromMinor(amount, currency) / (form.manualUsd / 100)
          fxDate = fx?.fxDate ?? form.date
          fxStatus = 'manual'
          amountUsd = form.manualUsd
        } else {
          // 不等网络：汇率还没查到就先用本机最近的，标成「待更新」，保存后再补
          const r = fx?.status === 'auto' ? fx : await resolveFx(currency, form.date, false)
          rate = r.rate
          fxDate = r.fxDate
          fxStatus = r.status
          amountUsd = toUsdCents(amount, currency, rate)
        }
      }
      const now = Date.now()
      const id = editingId ?? newId()
      const newSubscription = form.repeat && !subscription ? newId() : null
      const record: Expense = {
        ...(orig ?? syncFields(now)),
        id,
        amount,
        currency,
        fxRate: rate,
        fxDate,
        fxStatus,
        amountUsd,
        spenderId: form.spenderId,
        methodId: form.methodId,
        categoryId: form.categoryId,
        date: form.date,
        note,
        createdBy: orig?.createdBy ?? prefs.me,
        subscriptionId: newSubscription ?? orig?.subscriptionId ?? null,
        auto: 0,
        updatedAt: now,
        deleted: 0,
        dirty: 1,
      }
      await db.transaction('rw', [db.expenses, db.photos, db.subscriptions], async () => {
        await db.expenses.put(record)
        if (newSubscription) {
          await db.subscriptions.add({
            ...syncFields(now),
            id: newSubscription,
            name: note,
            amount,
            currency,
            day: Number(form.date.slice(8)),
            spenderId: form.spenderId,
            methodId: form.methodId,
            categoryId: record.categoryId,
            // 这个月的就是正在记的这笔，从下个月开始自动记
            startDate: addDays(form.date, 1),
            stoppedAt: null,
            createdBy: prefs.me,
          })
        }
        const fresh = photos.filter((p) => p.isNew)
        if (fresh.length) {
          await db.photos.bulkAdd(
            fresh.map(({ isNew: _isNew, ...p }) => ({ ...syncFields(now), ...p, expenseId: id, uploaded: 0 as const })),
          )
        }
        for (const [i, p] of photos.entries()) if (!p.isNew && p.sort !== i) await db.photos.update(p.id, touched({ sort: i }))
        for (const pid of removed) await db.photos.update(pid, touched({ deleted: 1 as const }))
      })
      if (fxStatus === 'pending') void resolvePending().catch(() => {})
      if (form.methodId) setPref('lastMethodId', form.methodId)
      const spender = lk.member(form.spenderId)
      if (spender) showCelebrate(spender.avatar, cardFor(form.spenderId, lk.method(form.methodId)))
      showToast(newSubscription ? `记好啦，以后每月 ${Number(form.date.slice(8))} 号自动记` : editingId ? '改好啦' : '记好啦')
      if (newSubscription) void recordDue()
      back()
    } finally {
      setBusy(false)
    }
  }

  const remove = async () => {
    if (!editingId || !window.confirm('删除这笔账？')) return
    await db.expenses.update(editingId, touched({ deleted: 1 as const }))
    showToast('已删除', { label: '撤销', run: () => void db.expenses.update(editingId, touched({ deleted: 0 as const })) })
    back()
  }

  const quick = [
    { label: '今天', date: today },
    { label: '昨天', date: addDays(today, -1) },
    { label: '前天', date: addDays(today, -2) },
  ]
  const customDate = !quick.some((q) => q.date === form.date)

  return (
    <div className="flex min-h-dvh flex-col" style={{ paddingBottom: 'max(10px, env(safe-area-inset-bottom))' }}>
      <PageHeader
        title={editingId ? '改一笔' : '记一笔'}
        back="/"
        right={
          editingId && (
            <button type="button" onClick={remove} className="press text-bad" aria-label="删除这笔账">
              <IconTrash size={21} />
            </button>
          )
        }
      />

      <div className="grid grid-cols-2 gap-2">
        {lk.members.map((mb) => {
          const on = mb.id === form.spenderId
          return (
            <button
              type="button"
              key={mb.id}
              onClick={() => set({ spenderId: mb.id })}
              className={cx('card press flex items-center justify-center gap-2 py-1.5 text-[14px]', on && 'outline-2 outline-offset-2 outline-ink')}
              style={on ? { background: memberColors(mb).tint } : undefined}
            >
              <Mascot avatar={mb.avatar} size={30} card={on ? cardFor(mb.id, lk.method(form.methodId)) : undefined} />
              {mb.name}花的
            </button>
          )
        })}
      </div>

      <ChipStrip className="mt-2.5">
        {methods.map((pm) => (
          <button
            type="button"
            key={pm.id}
            onClick={() => set({ methodId: pm.id })}
            className={cx('chip press shrink-0 !py-1 !pl-1.5', pm.id === form.methodId && 'chip-on')}
          >
            <MethodBadge method={pm} size={18} />
            {pm.name}
          </button>
        ))}
        <button type="button" onClick={() => manage('/me/methods')} className="chip press shrink-0 border-dashed !py-1 text-mute">
          <IconSettings size={14} />
          管理
        </button>
      </ChipStrip>

      <div className="card mt-3 flex items-center gap-2 px-3 py-2">
        <button type="button" onClick={() => setCurOpen(true)} className="chip press !px-2 !text-[12px]" aria-label="选择币种">
          {CURRENCIES[currency].symbol}
          <IconChevronDown size={12} />
        </button>
        <div className="min-w-0 flex-1 text-right">
          {hasOperator(form.expr) && <div className="truncate text-[12px] text-mute">{form.expr.replace(/-/g, ' − ').replace(/\+/g, ' + ')}</div>}
          <div className={cx('num truncate text-[28px] leading-tight', !form.expr && 'text-faint')}>
            {form.expr ? formatMoney(amount, currency) : formatMoney(0, currency)}
          </div>
          {currency !== 'USD' && usdPreview !== null && amount > 0 && (
            <button type="button" onClick={() => { setManualText(usdPreview ? (usdPreview / 100).toFixed(2) : ''); setManualOpen(true) }} className="text-[11px] text-mute">
              ≈ {formatMoney(usdPreview, 'USD')}
              {form.manualUsd ? '（手动）' : fx?.status === 'pending' ? '（汇率待更新）' : ''}
              <IconPencil size={11} className="ml-0.5 inline" />
            </button>
          )}
        </div>
      </div>

      <div className="mt-3 grid grid-cols-4 gap-x-1 gap-y-2.5">
        {categories.map((c) => (
          <button type="button" key={c.id} onClick={() => set({ categoryId: c.id })} className="press flex flex-col items-center gap-1 text-[12px]">
            <CategoryBadge category={c} size={38} ring={c.id === form.categoryId} />
            <span className={cx('w-full truncate text-center', c.id === form.categoryId && 'font-semibold')}>{c.name}</span>
          </button>
        ))}
        <button type="button" onClick={() => manage('/me/categories')} className="press flex flex-col items-center gap-1 text-[12px] text-mute">
          <span className="flex h-[38px] w-[38px] items-center justify-center rounded-full border-[1.5px] border-dashed border-ink bg-white text-ink">
            <IconSettings size={19} />
          </span>
          管理
        </button>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-1.5">
        {quick.map((q) => (
          <button type="button" key={q.label} onClick={() => set({ date: q.date })} className={cx('chip press', form.date === q.date && 'chip-on')}>
            {q.label}
            {q.label === '今天' && ` ${monthDay(today)}`}
          </button>
        ))}
        <label className={cx('chip press relative', customDate && 'chip-on')}>
          <IconCalendar size={15} />
          {customDate && (form.date.slice(0, 4) === today.slice(0, 4) ? monthDay(form.date) : dayLabel(form.date, today))}
          <input
            type="date"
            value={form.date}
            onChange={(e) => e.target.value && set({ date: e.target.value })}
            className="absolute inset-0 opacity-0"
            aria-label="选择日期"
          />
        </label>
        <button
          type="button"
          onClick={() => (subscription ? manage('/me/subscriptions') : set({ repeat: !form.repeat }))}
          className={cx('chip press', (form.repeat || subscription) && 'chip-on')}
          aria-pressed={form.repeat || !!subscription}
        >
          <IconRepeat size={14} />
          每月
        </button>
        {form.date > today && <span className="text-[12px] text-bad">这天还没到</span>}
      </div>

      {(form.repeat || subscription) && (
        <p className="mt-1.5 px-1 text-[12px] text-mute">{subscription ? `每月 ${subscription.day} 号自动记，点「每月」去改金额或停掉` : `以后每月 ${Number(form.date.slice(8))} 号自动记一笔，不用再输`}</p>
      )}

      <div className="mt-2 flex items-center gap-1.5">
        <input
          className="field !py-1.5 text-[15px]"
          placeholder={form.repeat ? '是什么订阅，比如 Netflix' : '备注（可不填）'}
          value={form.note}
          maxLength={60}
          onChange={(e) => set({ note: e.target.value })}
        />
        {photos.length < 9 && (
          <button
            type="button"
            onClick={() => fileInput.current?.click()}
            className="press flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border-[1.5px] border-dashed border-ink bg-white"
            aria-label="添加照片"
          >
            <IconCameraPlus size={20} />
          </button>
        )}
        <input ref={fileInput} type="file" accept="image/*" multiple hidden onChange={(e) => { void addPhotos(e.target.files); e.target.value = '' }} />
      </div>
      {(photos.length > 0 || processing > 0) && (
        <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pt-2.5 pb-0.5 [scrollbar-width:none]">
          {photos.map((p) => (
            <Thumb key={p.id} photo={p} onOpen={() => setViewer(p)} onRemove={() => removePhoto(p)} />
          ))}
          {processing > 0 && <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg border-[1.5px] border-ink bg-white text-[12px] text-mute">处理中</div>}
        </div>
      )}

      <div className="mt-auto pt-3">
        <Keypad onKey={onKey} onDone={save} noDecimal={digits === 0} busy={busy} doneLabel={editingId ? '保存' : '完成'} />
      </div>

      <Sheet open={curOpen} onClose={() => setCurOpen(false)} title="这笔用什么币种">
        <div className="card overflow-hidden">
          {CURRENCY_LIST.map((c) => (
            <button type="button" key={c} onClick={() => pickCurrency(c)} className="row-dash flex w-full items-center gap-3 px-4 py-3 text-left">
              <span className="num w-10 text-[16px]">{CURRENCIES[c].symbol}</span>
              <span className="flex-1 text-[15px]">{CURRENCIES[c].name}</span>
              <span className="text-[12px] text-mute">{c}</span>
              {c === currency && <span className="text-[13px]">✓</span>}
            </button>
          ))}
        </div>
        <p className="mt-2 px-1 text-[12px] text-mute">统计时，和显示币种相同的账直接用原金额；其他币种通过入账时保存的美元金额折算。默认币种在「我的 → 币种与汇率」里改。</p>
      </Sheet>

      <Sheet open={manualOpen} onClose={() => setManualOpen(false)} title="按账单实际扣款修正">
        <p className="mb-2 text-[13px] text-mute">刷外币时，信用卡实际扣的美元可能和参考汇率算的不一样，可以改成账单上的数字。</p>
        <div className="flex items-center gap-2">
          <span className="num text-[18px]">$</span>
          <input className="field num" inputMode="decimal" value={manualText} onChange={(e) => setManualText(e.target.value)} autoFocus />
        </div>
        <div className="mt-3 flex gap-2">
          {form.manualUsd !== null && (
            <button type="button" className="chip press flex-1 justify-center !py-2" onClick={() => { set({ manualUsd: null }); setManualOpen(false) }}>
              恢复自动换算
            </button>
          )}
          <button type="button" className="chip chip-on press flex-1 justify-center !py-2" onClick={applyManual}>
            确定
          </button>
        </div>
      </Sheet>

      <PhotoViewer photo={viewer} onClose={() => setViewer(null)} />
    </div>
  )
}

function Thumb({ photo, onOpen, onRemove }: { photo: DraftPhoto; onOpen: () => void; onRemove: () => void }) {
  const url = useThumbSrc(photo)
  // 不在家时，另一部手机拍的照片（还没存到这部手机上）读不到
  const [broken, setBroken] = useState<string | null>(null)
  return (
    <div className="relative h-12 w-12 shrink-0">
      <button
        type="button"
        onClick={onOpen}
        className="flex h-12 w-12 items-center justify-center overflow-hidden rounded-lg border-[1.5px] border-ink bg-white text-faint"
        aria-label="查看照片"
      >
        {url && broken !== url ? <img src={url} alt="" className="h-full w-full object-cover" onError={() => setBroken(url)} /> : <IconPhoto size={20} />}
      </button>
      <button
        type="button"
        onClick={onRemove}
        aria-label="移除照片"
        className="absolute -top-1.5 -right-1.5 flex h-[18px] w-[18px] items-center justify-center rounded-full border border-ink bg-white"
      >
        <IconX size={11} stroke={2.4} />
      </button>
    </div>
  )
}
