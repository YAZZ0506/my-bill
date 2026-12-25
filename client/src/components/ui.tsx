import { CURRENCY_LIST, formatMoney, type FormatOptions } from '@shared/currency'
import type { Category, CurrencyCode, Member, PaymentMethod } from '@shared/types'
import { IconArrowsExchange, IconChevronLeft } from '@tabler/icons-react'
import { type ReactNode, useLayoutEffect, useRef } from 'react'
import { useLocation } from 'wouter'
import { rateOf, useLatestRates } from '@/lib/fx'
import { categoryIcon, methodIcon } from '@/lib/icons'
import { setPref, usePrefs } from '@/lib/prefs'
import { AVATARS, Mascot } from './Mascot'

export function cx(...parts: (string | false | null | undefined)[]): string {
  return parts.filter(Boolean).join(' ')
}

/** 返回上一页；直接打开的页面没有历史时回到 fallback */
export function useBack(fallback = '/') {
  const [, navigate] = useLocation()
  return () => {
    if (window.history.state?.mw) window.history.back()
    else navigate(fallback, { replace: true })
  }
}

/** 应用内跳转时在 history.state 里做个记号，返回时才知道能不能 back */
export function useGo() {
  const [, navigate] = useLocation()
  return (to: string, replace = false) => navigate(to, { replace, state: { mw: 1 } })
}

export function PageHeader({ title, back, right }: { title: ReactNode; back?: string; right?: ReactNode }) {
  const goBack = useBack(back)
  return (
    <div className="safe-top sticky top-0 z-20 -mx-4 mb-3 flex items-center justify-between bg-cream px-4 pb-2 short:mb-2 short:pb-1.5">
      <div className="w-16">
        {back !== undefined && (
          <button type="button" onClick={goBack} className="press -ml-1 flex items-center text-[15px]" aria-label="返回">
            <IconChevronLeft size={22} stroke={2} />
          </button>
        )}
      </div>
      <h1 className="text-[17px] font-semibold short:leading-6">{title}</h1>
      <div className="flex w-16 justify-end">{right}</div>
    </div>
  )
}

export function Segmented<T extends string | number>({
  value,
  options,
  onChange,
  className,
}: {
  value: T
  options: { value: T; label: ReactNode }[]
  onChange: (v: T) => void
  className?: string
}) {
  return (
    <div className={cx('inline-flex rounded-full border-[1.5px] border-ink bg-white p-0.5 text-[13px]', className)}>
      {options.map((o) => (
        <button
          type="button"
          key={String(o.value)}
          onClick={() => onChange(o.value)}
          className={cx('rounded-full px-4 py-1 transition-colors', o.value === value && 'bg-ink text-cream')}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

/** 一排可以左右滑的小标签。打开时先滑到选中的那个，不会藏在屏幕外面看不到 */
export function ChipStrip({ children, className }: { children: ReactNode; className?: string }) {
  const box = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const on = box.current?.querySelector<HTMLElement>('.chip-on')
    if (box.current && on) box.current.scrollLeft = on.offsetLeft - (box.current.clientWidth - on.offsetWidth) / 2
  }, [])
  return (
    <div ref={box} className={cx('relative -mx-4 flex gap-1.5 overflow-x-auto px-4 pb-0.5 [scrollbar-width:none]', className)}>
      {children}
    </div>
  )
}

export function CategoryBadge({ category, size = 32, ring }: { category?: Category; size?: number; ring?: boolean }) {
  const Icon = categoryIcon(category?.icon ?? 'dots')
  return (
    <span
      className={cx('flex shrink-0 items-center justify-center rounded-full border-[1.5px] border-ink text-ink', ring && 'outline-2 outline-offset-2 outline-ink')}
      style={{ width: size, height: size, background: category?.color ?? '#E3D8CC' }}
    >
      <Icon size={Math.round(size * 0.55)} stroke={1.8} />
    </span>
  )
}

/** 支付方式的小图标（圆角方块，和分类的圆形区分开） */
export function MethodBadge({ method, size = 18 }: { method?: PaymentMethod; size?: number }) {
  const Icon = methodIcon(method?.icon)
  return (
    <span
      className="inline-flex shrink-0 items-center justify-center rounded-[5px] border border-ink align-middle text-ink"
      style={{ width: size, height: size, background: method?.color ?? '#F3EDE6' }}
    >
      <Icon size={Math.round(size * 0.68)} stroke={1.8} />
    </span>
  )
}

/** 成员的颜色（由选的形象决定） */
export function memberColors(m: Member | undefined): { color: string; tint: string; deep: string } {
  const a = AVATARS[m?.avatar ?? 'cat-orange']
  return { color: a.color, tint: a.tint, deep: a.deep }
}

/** 两人共同的平台，用这个颜色 */
export const SHARED_COLORS = { color: '#A9D4B2', tint: '#DDEFE0' }

/** 两个人的头像叠在一起，表示「共同」 */
export function PairFace({ members, size }: { members: Member[]; size: number }) {
  return (
    <span className="flex shrink-0 items-center">
      {members.slice(0, 2).map((m, i) => (
        <Mascot key={m.id} avatar={m.avatar} size={size} className={i ? '-ml-1.5' : undefined} />
      ))}
    </span>
  )
}

/** 刷别人的卡时，头像叼着那张卡（卡的颜色是支付方式的颜色） */
export function cardFor(spenderId: string, method: PaymentMethod | undefined): string | undefined {
  return method?.ownerId && method.ownerId !== spenderId ? method.color : undefined
}

/** 带正负号的金额：+$320、-$45.60 */
export function signedMoney(minor: number, currency: CurrencyCode, opts?: FormatOptions): string {
  return `${minor > 0 ? '+' : ''}${formatMoney(minor, currency, opts)}`
}

export const toneOf = (delta: number): 'good' | 'bad' | 'mute' => (delta > 0 ? 'good' : delta < 0 ? 'bad' : 'mute')

/** 金额已是显示币种的最小单位，只格式化，不再换算。 */
export function useMoney() {
  const { displayCurrency } = usePrefs()
  const rates = useLatestRates()
  return {
    currency: displayCurrency,
    rates,
    rate: rateOf(rates, displayCurrency),
    fmt: (amount: number, opts?: FormatOptions) => formatMoney(amount, displayCurrency, opts),
  }
}

/** 点一下切换显示币种 */
export function DisplayCurrencyToggle({ className }: { className?: string }) {
  const { displayCurrency } = usePrefs()
  const next = CURRENCY_LIST[(CURRENCY_LIST.indexOf(displayCurrency) + 1) % CURRENCY_LIST.length]
  return (
    <button
      type="button"
      onClick={() => setPref('displayCurrency', next as CurrencyCode)}
      className={cx('chip press !px-2 !py-0 !text-[11px]', className)}
      aria-label="切换显示币种"
    >
      {displayCurrency}
      <IconArrowsExchange size={12} stroke={2} />
    </button>
  )
}

export function Empty({ avatar, title, children }: { avatar: Parameters<typeof Mascot>[0]['avatar']; title: string; children?: ReactNode }) {
  return (
    <div className="flex flex-col items-center px-6 py-10 text-center">
      <Mascot avatar={avatar} size={72} mood="sleep" className="anim-bob" />
      <div className="mt-3 text-[15px]">{title}</div>
      {children && <div className="mt-1 text-[13px] text-mute">{children}</div>}
    </div>
  )
}

export function ToneText({ tone, children }: { tone: 'good' | 'bad' | 'mute'; children: ReactNode }) {
  return <span className={tone === 'good' ? 'text-good' : tone === 'bad' ? 'text-bad' : 'text-mute'}>{children}</span>
}
