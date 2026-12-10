import { CURRENCIES, CURRENCY_LIST, FOREIGN_CURRENCIES } from '@shared/currency'
import type { Bucket, Category, CurrencyCode } from '@shared/types'
import { IconArrowDown, IconArrowUp, IconEye, IconEyeOff, IconPlus, IconRefresh, IconTrash } from '@tabler/icons-react'
import dayjs from 'dayjs'
import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { Mascot } from '@/components/Mascot'
import { Sheet } from '@/components/Sheet'
import { showToast } from '@/components/Toast'
import { BucketAvatar, CategoryBadge, PageHeader, cx } from '@/components/ui'
import { alive, db, newId, syncFields, touched } from '@/db/db'
import { type Lookup, bucketName, isCardBucket, useLookup } from '@/db/hooks'
import { rateText, refreshLatestRates, resolvePendingExpenses, useLatestRates } from '@/lib/fx'
import { CATEGORY_COLORS, CATEGORY_ICONS } from '@/lib/icons'
import { setPref, usePrefs } from '@/lib/prefs'
import { Group } from './Me'

// ———————————————————— 大类与账单日 ————————————————————

export function BucketsPage() {
  const lk = useLookup()
  const prefs = usePrefs()
  if (!lk) return null
  const add = async () => {
    const me = prefs.me ?? lk.members[0].id
    const other = lk.members.find((m) => m.id !== me)?.id ?? me
    await db.buckets.add({ ...syncFields(), id: newId(), name: null, spenderId: other, payerId: me, statementDay: 1, sort: lk.buckets.length })
  }
  return (
    <div className="pb-8">
      <PageHeader title="大类与账单日" back="/me" />
      <p className="mb-3 px-1 text-[12px] text-mute">每个大类由「谁花的」和「谁的钱或卡付的」组成。刷对方卡的大类可以设账单日，统计页会按账单周期汇总。</p>
      <div className="space-y-3">
        {lk.buckets.map((b) => (
          <BucketCard key={b.id} b={b} lk={lk} />
        ))}
      </div>
      <button type="button" onClick={add} className="chip press mx-auto mt-4 flex !py-2">
        <IconPlus size={15} />
        加一个大类
      </button>
    </div>
  )
}

function BucketCard({ b, lk }: { b: Bucket; lk: Lookup }) {
  const used = useLiveQuery(() => db.expenses.where('bucketId').equals(b.id).filter(alive).count(), [b.id])
  const update = (patch: Partial<Bucket>) => db.buckets.update(b.id, touched(patch))
  const remove = async () => {
    if (used) {
      showToast(`这个大类下有 ${used} 笔账，不能删`)
      return
    }
    if (window.confirm(`删除「${bucketName(b, lk)}」？`)) await db.buckets.update(b.id, touched({ deleted: 1 as const }))
  }
  const memberChips = (value: string, onPick: (id: string) => void) => (
    <div className="flex gap-1.5">
      {lk.members.map((m) => (
        <button type="button" key={m.id} onClick={() => onPick(m.id)} className={cx('chip press !py-0.5', value === m.id && 'chip-on')}>
          <Mascot avatar={m.avatar} size={18} />
          {m.name}
        </button>
      ))}
    </div>
  )
  return (
    <div className="card p-3">
      <div className="mb-2 flex items-center gap-2">
        <BucketAvatar bucket={b} lk={lk} size={34} />
        <input
          className="field flex-1 !py-1.5"
          placeholder={bucketName({ ...b, name: null }, lk)}
          defaultValue={b.name ?? ''}
          maxLength={12}
          onBlur={(e) => update({ name: e.target.value.trim() || null })}
          aria-label="大类名称"
        />
        <button type="button" onClick={remove} className="press p-1 text-faint" aria-label="删除大类">
          <IconTrash size={18} />
        </button>
      </div>
      <div className="space-y-2 text-[13px]">
        <div className="flex items-center justify-between">
          <span className="text-mute">谁花的</span>
          {memberChips(b.spenderId, (id) => update({ spenderId: id }))}
        </div>
        <div className="flex items-center justify-between">
          <span className="text-mute">谁的钱/卡</span>
          {memberChips(b.payerId, (id) => update({ payerId: id, statementDay: id === b.spenderId ? null : (b.statementDay ?? 1) }))}
        </div>
        {isCardBucket(b) && (
          <div className="flex items-center justify-between">
            <span className="text-mute">信用卡账单日</span>
            <select
              className="field !w-auto !py-1"
              value={b.statementDay ?? ''}
              onChange={(e) => update({ statementDay: e.target.value ? Number(e.target.value) : null })}
            >
              <option value="">不设</option>
              {Array.from({ length: 31 }, (_, i) => (
                <option key={i + 1} value={i + 1}>
                  每月 {i + 1} 号{i + 1 > 28 ? '（小月按月底）' : ''}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>
    </div>
  )
}

// ———————————————————— 分类 ————————————————————

export function CategoriesPage() {
  const lk = useLookup()
  const [editing, setEditing] = useState<Category | 'new' | null>(null)
  if (!lk) return null
  const list = lk.categories
  const move = async (i: number, d: -1 | 1) => {
    const a = list[i]
    const b = list[i + d]
    if (!a || !b) return
    await db.transaction('rw', db.categories, async () => {
      await db.categories.update(a.id, touched({ sort: b.sort }))
      await db.categories.update(b.id, touched({ sort: a.sort }))
    })
  }
  return (
    <div className="pb-8">
      <PageHeader
        title="分类"
        back="/me"
        right={
          <button type="button" className="press" onClick={() => setEditing('new')} aria-label="加分类">
            <IconPlus size={22} />
          </button>
        }
      />
      <div className="card overflow-hidden">
        {list.map((c, i) => (
          <div key={c.id} className={cx('row-dash flex items-center gap-2.5 px-3 py-2', c.hidden === 1 && 'opacity-45')}>
            <button type="button" onClick={() => setEditing(c)} className="flex flex-1 items-center gap-2.5 text-left">
              <CategoryBadge category={c} size={30} />
              <span className="text-[15px]">{c.name}</span>
            </button>
            <button type="button" className="press p-1 text-mute disabled:opacity-20" disabled={i === 0} onClick={() => move(i, -1)} aria-label="上移">
              <IconArrowUp size={17} />
            </button>
            <button type="button" className="press p-1 text-mute disabled:opacity-20" disabled={i === list.length - 1} onClick={() => move(i, 1)} aria-label="下移">
              <IconArrowDown size={17} />
            </button>
            <button
              type="button"
              className="press p-1 text-mute"
              onClick={() => db.categories.update(c.id, touched({ hidden: c.hidden ? (0 as const) : (1 as const) }))}
              aria-label={c.hidden ? '显示' : '隐藏'}
            >
              {c.hidden ? <IconEyeOff size={17} /> : <IconEye size={17} />}
            </button>
          </div>
        ))}
      </div>
      <p className="mt-2 px-1 text-[12px] text-mute">隐藏的分类不会出现在记一笔里，以前的账不受影响。</p>
      {editing && <CategorySheet category={editing === 'new' ? null : editing} count={list.length} onClose={() => setEditing(null)} />}
    </div>
  )
}

function CategorySheet({ category, count, onClose }: { category: Category | null; count: number; onClose: () => void }) {
  const [name, setName] = useState(category?.name ?? '')
  const [icon, setIcon] = useState(category?.icon ?? 'dots')
  const [color, setColor] = useState(category?.color ?? CATEGORY_COLORS[count % CATEGORY_COLORS.length])
  const used = useLiveQuery(() => (category ? db.expenses.where('categoryId').equals(category.id).filter(alive).count() : 0), [category?.id])
  const save = async () => {
    const n = name.trim()
    if (!n) {
      showToast('起个名字')
      return
    }
    if (category) await db.categories.update(category.id, touched({ name: n, icon, color }))
    else await db.categories.add({ ...syncFields(), id: newId(), name: n, icon, color, sort: count, hidden: 0 })
    onClose()
  }
  const remove = async () => {
    if (!category) return
    if (used) {
      showToast(`有 ${used} 笔账用了这个分类，可以先隐藏它`)
      return
    }
    if (window.confirm(`删除「${category.name}」？`)) {
      await db.categories.update(category.id, touched({ deleted: 1 as const }))
      onClose()
    }
  }
  return (
    <Sheet open onClose={onClose} title={category ? '编辑分类' : '加分类'}>
      <div className="mb-3 flex items-center gap-3">
        <CategoryBadge category={{ ...(category ?? ({} as Category)), icon, color }} size={44} />
        <input className="field flex-1" value={name} maxLength={8} onChange={(e) => setName(e.target.value)} placeholder="分类名称" />
      </div>
      <div className="mb-2 grid grid-cols-9 gap-1.5">
        {Object.entries(CATEGORY_ICONS).map(([key, Icon]) => (
          <button
            type="button"
            key={key}
            onClick={() => setIcon(key)}
            className={cx('flex aspect-square items-center justify-center rounded-lg border-[1.5px]', key === icon ? 'border-ink bg-white' : 'border-transparent')}
            aria-label={key}
          >
            <Icon size={20} stroke={1.8} />
          </button>
        ))}
      </div>
      <div className="mb-4 flex flex-wrap gap-2">
        {CATEGORY_COLORS.map((c) => (
          <button
            type="button"
            key={c}
            onClick={() => setColor(c)}
            className={cx('h-7 w-7 rounded-full border-[1.5px] border-ink', c === color && 'outline-2 outline-offset-2 outline-ink')}
            style={{ background: c }}
            aria-label={c}
          />
        ))}
      </div>
      <button type="button" onClick={save} className="press w-full rounded-2xl border-[1.5px] border-ink bg-honey py-3 text-[16px] font-semibold">
        保存
      </button>
      {category && (
        <button type="button" onClick={remove} className="press mt-1 w-full py-2 text-[14px] text-bad">
          删除分类
        </button>
      )}
    </Sheet>
  )
}

// ———————————————————— 币种与汇率 ————————————————————

export function CurrencyPage() {
  const prefs = usePrefs()
  const rates = useLatestRates()
  const pending = useLiveQuery(() => db.expenses.where('fxStatus').equals('pending').filter(alive).count(), [])
  const [busy, setBusy] = useState(false)
  const chips = (value: CurrencyCode, onPick: (c: CurrencyCode) => void) => (
    <div className="flex flex-wrap gap-1.5 px-4 pb-3">
      {CURRENCY_LIST.map((c) => (
        <button type="button" key={c} onClick={() => onPick(c)} className={cx('chip press', value === c && 'chip-on')}>
          {CURRENCIES[c].symbol} {CURRENCIES[c].name}
        </button>
      ))}
    </div>
  )
  const refresh = async () => {
    setBusy(true)
    try {
      await refreshLatestRates()
      const fixed = await resolvePendingExpenses()
      showToast(fixed ? `汇率更新了，${fixed} 笔账重新换算` : '汇率已是最新')
    } catch {
      showToast('网络不太好，稍后再试')
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="pb-8">
      <PageHeader title="币种与汇率" back="/me" />
      <Group title="记一笔默认用">
        <div className="pt-3" />
        {chips(prefs.defaultCurrency, (c) => setPref('defaultCurrency', c))}
      </Group>
      <Group title="总额显示成">
        <div className="pt-3" />
        {chips(prefs.displayCurrency, (c) => setPref('displayCurrency', c))}
      </Group>
      <Group title="最新汇率">
        {FOREIGN_CURRENCIES.map((c) => (
          <div key={c} className="row-dash flex items-center justify-between px-4 py-2.5 text-[14px]">
            <span className="num !font-medium">{rates[c] ? rateText(c, rates[c].rate) : `${CURRENCIES[c].name}：还没取到`}</span>
            <span className="text-[12px] text-mute">{rates[c]?.date}</span>
          </div>
        ))}
        <button type="button" disabled={busy} onClick={refresh} className="row-dash flex w-full items-center justify-center gap-1.5 px-4 py-2.5 text-[14px] disabled:opacity-50">
          <IconRefresh size={16} className={busy ? 'animate-spin' : ''} />
          {busy ? '正在更新…' : '立即更新'}
        </button>
      </Group>
      <p className="mt-2 px-2 text-[12px] leading-relaxed text-mute">
        汇率来自欧洲央行参考汇率，工作日更新。每笔外币账按消费日期的汇率换算成美元，存下来之后不会再变。
        {prefs.fxRefreshedAt && ` 上次更新：${dayjs(prefs.fxRefreshedAt).format('M/D HH:mm')}。`}
        {!!pending && ` 有 ${pending} 笔账是离线时记的，汇率待更新。`}
      </p>
    </div>
  )
}
