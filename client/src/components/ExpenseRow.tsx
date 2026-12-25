import { formatMoney } from '@shared/currency'
import type { CurrencyCode } from '@shared/types'
import { IconClockExclamation, IconPhoto, IconRepeat } from '@tabler/icons-react'
import type { ReactNode } from 'react'
import { db, touched } from '@/db/db'
import type { Lookup } from '@/db/hooks'
import type { DisplayExpense } from '@/lib/stats'
import { Mascot } from './Mascot'
import { SwipeRow } from './SwipeRow'
import { showToast } from './Toast'
import { CategoryBadge, MethodBadge, cardFor, cx, useGo } from './ui'

interface Props {
  e: DisplayExpense
  lk: Lookup
  currency: CurrencyCode
  photos?: number
  showDate?: boolean
  /** 搜索时用：把对上的字标出来。这时第二行放不下就换行，不截断，不然看不到对上的是哪里 */
  mark?: (text: string) => ReactNode
}

/** 明细里的一行：分类、支付方式和备注、谁花的、金额 */
export function ExpenseRow({ e, lk, currency, photos = 0, showDate, mark }: Props) {
  const go = useGo()
  const cat = lk.category(e.categoryId)
  const method = lk.method(e.methodId)
  const spender = lk.member(e.spenderId)
  // 和显示币种一样的不用再折算；存的是美元金额，折回去反而会差几分钱
  const converted = e.currency !== currency
  const show = mark ?? ((text: string) => text)
  const remove = async () => {
    await db.expenses.update(e.id, touched({ deleted: 1 as const }))
    showToast('已删除', { label: '撤销', run: () => void db.expenses.update(e.id, touched({ deleted: 0 as const })) })
  }
  return (
    <SwipeRow onOpen={() => go(`/expense/${e.id}`)} onDelete={remove}>
      <div className="flex items-center gap-2.5 px-3 py-2.5">
        <CategoryBadge category={cat} />
        <div className="min-w-0 flex-1">
          <div className="text-[14px]">
            {show(cat?.name ?? '未分类')}
            {showDate && <span className="ml-1.5 text-[12px] text-mute">{e.date.slice(5).replace('-', '/')}</span>}
          </div>
          {/* {' '} 是给换行时用的：排成一行（flex）时不起作用，间距靠 gap */}
          <div className={cx('text-[12px] text-mute', mark ? 'break-words' : 'flex min-w-0 items-center gap-1')}>
            <MethodBadge method={method} size={15} />{' '}
            <span className="max-w-[8em] shrink-0 truncate">{show(method?.name ?? '未选支付方式')}</span>{' '}
            {e.note && <span className={mark ? undefined : 'truncate'}>· {show(e.note)}</span>}{' '}
            {e.subscriptionId && <IconRepeat size={13} className="inline shrink-0" aria-label="每月订阅" />}{' '}
            {photos > 0 && (
              <span className="inline-flex shrink-0 items-center gap-0.5">
                <IconPhoto size={13} />
                {photos}
              </span>
            )}{' '}
            {e.fxStatus === 'pending' && <IconClockExclamation size={13} className="inline shrink-0 text-bad" aria-label="汇率待更新" />}
          </div>
        </div>
        {spender && <Mascot avatar={spender.avatar} size={26} card={cardFor(e.spenderId, method)} title={`${spender.name}花的`} className="shrink-0" />}
        <div className="min-w-[66px] text-right">
          <div className="num text-[15px]">{formatMoney(e.amount, e.currency)}</div>
          {converted && <div className="num text-[11px] !font-normal text-mute">≈ {formatMoney(e.displayAmount, currency)}</div>}
        </div>
      </div>
    </SwipeRow>
  )
}
