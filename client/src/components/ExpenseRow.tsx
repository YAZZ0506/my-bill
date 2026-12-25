import { formatMoney } from '@shared/currency'
import type { Expense } from '@shared/types'
import { IconClockExclamation, IconPhoto, IconRepeat } from '@tabler/icons-react'
import { db, touched } from '@/db/db'
import type { Lookup } from '@/db/hooks'
import { Mascot } from './Mascot'
import { SwipeRow } from './SwipeRow'
import { showToast } from './Toast'
import { CategoryBadge, MethodBadge, cardFor, useGo, useMoney } from './ui'

/** 明细里的一行：分类、支付方式和备注、谁花的、金额 */
export function ExpenseRow({ e, lk, photos = 0, showDate }: { e: Expense; lk: Lookup; photos?: number; showDate?: boolean }) {
  const go = useGo()
  const money = useMoney()
  const cat = lk.category(e.categoryId)
  const method = lk.method(e.methodId)
  const spender = lk.member(e.spenderId)
  // 和显示币种一样的不用再折算；存的是美元金额，折回去反而会差几分钱
  const converted = e.currency !== money.currency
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
            {cat?.name ?? '未分类'}
            {showDate && <span className="ml-1.5 text-[12px] text-mute">{e.date.slice(5).replace('-', '/')}</span>}
          </div>
          <div className="flex min-w-0 items-center gap-1 text-[12px] text-mute">
            <MethodBadge method={method} size={15} />
            <span className="max-w-[8em] shrink-0 truncate">{method?.name ?? '未选支付方式'}</span>
            {e.note && <span className="truncate">· {e.note}</span>}
            {e.subscriptionId && <IconRepeat size={13} className="shrink-0" aria-label="每月订阅" />}
            {photos > 0 && (
              <span className="flex shrink-0 items-center gap-0.5">
                <IconPhoto size={13} />
                {photos}
              </span>
            )}
            {e.fxStatus === 'pending' && <IconClockExclamation size={13} className="shrink-0 text-bad" aria-label="汇率待更新" />}
          </div>
        </div>
        {spender && <Mascot avatar={spender.avatar} size={26} card={cardFor(e.spenderId, method)} title={`${spender.name}花的`} className="shrink-0" />}
        <div className="min-w-[66px] text-right">
          <div className="num text-[15px]">{formatMoney(e.amount, e.currency)}</div>
          {converted && <div className="num text-[11px] !font-normal text-mute">≈ {money.fmt(e.amountUsd)}</div>}
        </div>
      </div>
    </SwipeRow>
  )
}
