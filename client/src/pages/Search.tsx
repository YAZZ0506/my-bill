import { addDays, monthLabel } from '@shared/dates'
import { IconChevronLeft, IconSearch, IconX } from '@tabler/icons-react'
import { useMemo, useRef, useState } from 'react'
import { ExpenseRow } from '@/components/ExpenseRow'
import { Mascot } from '@/components/Mascot'
import { DisplayCurrencyToggle, Empty, cx, useBack, useMoney } from '@/components/ui'
import { useAllExpenses, useLookup, usePhotoCounts, useToday } from '@/db/hooks'
import { usePrefs } from '@/lib/prefs'
import { buildIndex, commonNotes, parseQuery, search, splitMarks } from '@/lib/search'
import { displayExpenses, groupList, sumExpenses } from '@/lib/stats'

/** 先列这么多笔，更早的点一下再列 */
const PAGE = 50

/** 搜以前的账。怎么算对上见 lib/search.ts */
export default function Search() {
  const lk = useLookup()
  const prefs = usePrefs()
  const { currency, rate, fmt } = useMoney()
  const today = useToday()
  const back = useBack('/')
  const all = useAllExpenses()
  const input = useRef<HTMLInputElement>(null)
  const [text, setText] = useState('')
  /** 真正拿去搜的词。拼音还没选好字的时候先不变，不然结果会跟着字母乱跳 */
  const [query, setQuery] = useState('')
  const [spender, setSpender] = useState<string | null>(null)
  const [shown, setShown] = useState(PAGE)

  const index = useMemo(() => all && lk && buildIndex(all, lk), [all, lk])
  const terms = useMemo(() => parseQuery(query, today, prefs.weekStart), [query, today, prefs.weekStart])
  const found = useMemo(() => (index && terms.length ? search(index, terms) : []), [index, terms])
  const list = useMemo(
    () => displayExpenses(found.filter((e) => !spender || e.spenderId === spender), currency, rate),
    [found, spender, currency, rate],
  )
  const notes = useMemo(() => (index ? commonNotes(index, addDays(today, -365)) : []), [index, today])
  const page = list.slice(0, shown)
  const photoCounts = usePhotoCounts(page.map((e) => e.id))

  if (!lk) return null
  const me = lk.member(prefs.me)
  const months = groupList(list, (e) => e.date.slice(0, 7))

  const run = (q: string) => {
    setQuery(q)
    setShown(PAGE)
    window.scrollTo(0, 0)
  }
  const fill = (q: string) => {
    setText(q)
    run(q)
  }
  const mark = (s: string) =>
    splitMarks(s, terms).map((p, i) =>
      p.hit ? (
        <mark key={i} className="rounded-[3px] bg-honey/45 text-text">
          {p.text}
        </mark>
      ) : (
        p.text
      ),
    )

  return (
    <div className="pb-8">
      <form
        role="search"
        onSubmit={(ev) => {
          ev.preventDefault()
          input.current?.blur()
        }}
        className="safe-top sticky top-0 z-20 -mx-4 mb-2 flex items-center gap-1.5 bg-cream px-4 pb-2 short:mb-1 short:pb-1.5"
      >
        <button type="button" onClick={back} className="press -ml-1 shrink-0" aria-label="返回">
          <IconChevronLeft size={22} stroke={2} />
        </button>
        <div className="relative flex-1">
          <IconSearch size={17} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-mute" />
          <input
            ref={input}
            type="search"
            className="field appearance-none !rounded-full !py-1.5 !pr-9 !pl-9 [&::-webkit-search-cancel-button]:hidden"
            placeholder="备注、分类、金额、日期"
            aria-label="搜账"
            autoFocus
            enterKeyHint="search"
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="off"
            spellCheck={false}
            maxLength={60}
            value={text}
            onChange={(ev) => {
              setText(ev.target.value)
              if (!(ev.nativeEvent as InputEvent).isComposing) run(ev.target.value)
            }}
            onCompositionEnd={(ev) => run(ev.currentTarget.value)}
          />
          {text && (
            <button
              type="button"
              aria-label="清空"
              className="absolute inset-y-0 right-0 px-3 text-mute"
              onClick={() => {
                fill('')
                setSpender(null)
                input.current?.focus()
              }}
            >
              <IconX size={16} />
            </button>
          )}
        </div>
      </form>

      {/* 手指一滑就收起键盘，不挡着结果 */}
      <div onTouchMove={() => input.current?.blur()}>
        {terms.length === 0 ? (
          <>
            {notes.length > 0 && (
              <>
                <div className="section-title">常记的</div>
                <div className="mb-4 flex flex-wrap gap-1.5">
                  {notes.map((note) => (
                    <button
                      type="button"
                      key={note}
                      className="chip press max-w-full"
                      onClick={() => {
                        fill(note)
                        input.current?.blur()
                      }}
                    >
                      <span className="truncate">{note}</span>
                    </button>
                  ))}
                </div>
              </>
            )}
            <p className="px-1 text-[12px] leading-relaxed text-mute">
              备注、分类、支付方式、谁花的、金额、日期都能搜。
              <br />
              几个词用空格隔开，比如「去年 衣服」「12/4 现金」。
            </p>
          </>
        ) : !index ? null : (
          <>
            {found.length > 0 && (
              <div className="mb-3 flex items-center justify-between gap-2">
                <div className="flex flex-wrap gap-1.5">
                  <button type="button" className={cx('chip press', !spender && 'chip-on')} onClick={() => setSpender(null)}>
                    全部
                  </button>
                  {lk.members.map((mb) => (
                    <button type="button" key={mb.id} className={cx('chip press !py-0.5', spender === mb.id && 'chip-on')} onClick={() => setSpender(spender === mb.id ? null : mb.id)}>
                      <Mascot avatar={mb.avatar} size={20} />
                      {mb.name}
                    </button>
                  ))}
                </div>
                <div className="shrink-0 text-right">
                  <div className="num text-[17px] leading-tight">{fmt(sumExpenses(list))}</div>
                  <div className="mt-0.5 flex items-center justify-end gap-1.5 text-[12px] text-mute">
                    {list.length} 笔
                    <DisplayCurrencyToggle />
                  </div>
                </div>
              </div>
            )}

            {list.length === 0 && (
              <Empty avatar={me?.avatar ?? 'cat-orange'} title={found.length ? `${lk.member(spender)?.name ?? ''}没有这样的账` : '没有找到'}>
                {found.length ? '点「全部」看两个人的' : '换个词，或者少写几个字试试'}
              </Empty>
            )}

            {[...groupList(page, (e) => e.date.slice(0, 7)).entries()].map(([month, rows]) => {
              const whole = months.get(month) ?? rows
              return (
                <section key={month} className="mb-3">
                  <div className="mx-1 mb-1.5 flex justify-between text-[12px] text-mute">
                    <span>
                      {monthLabel(month, today)} · {whole.length} 笔
                    </span>
                    <span className="num !font-medium">{fmt(sumExpenses(whole))}</span>
                  </div>
                  <div className="card overflow-hidden">
                    {rows.map((e) => (
                      <ExpenseRow key={e.id} e={e} lk={lk} currency={currency} photos={photoCounts.get(e.id)} showDate mark={mark} />
                    ))}
                  </div>
                </section>
              )
            })}
            {list.length > shown && (
              <button type="button" className="press mx-auto block px-4 py-2 text-[13px] text-mute" onClick={() => setShown((n) => n + PAGE)}>
                再看更早的（还有 {list.length - shown} 笔）
              </button>
            )}
          </>
        )}
      </div>
    </div>
  )
}
