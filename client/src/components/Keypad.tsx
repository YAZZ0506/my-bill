import type { KeypadKey } from '@shared/calc'
import { IconBackspace } from '@tabler/icons-react'
import { cx } from './ui'

const ROWS: (KeypadKey | 'done')[][] = [
  ['1', '2', '3', 'back'],
  ['4', '5', '6', '+'],
  ['7', '8', '9', '-'],
  ['.', '0', '00', 'done'],
]

interface Props {
  onKey: (k: KeypadKey) => void
  onDone: () => void
  doneLabel?: string
  noDecimal?: boolean
  busy?: boolean
}

export function Keypad({ onKey, onDone, doneLabel = '完成', noDecimal, busy }: Props) {
  return (
    <div className="num grid grid-cols-4 gap-1.5">
      {ROWS.flat().map((k) => {
        if (k === 'done') {
          return (
            <button
              type="button"
              key={k}
              disabled={busy}
              onClick={onDone}
              className="press h-12 rounded-xl border-[1.5px] border-ink bg-honey text-[15px] font-semibold text-ink disabled:opacity-60"
            >
              {busy ? '…' : doneLabel}
            </button>
          )
        }
        const disabled = k === '.' && noDecimal
        return (
          <button
            type="button"
            key={k}
            disabled={disabled}
            onClick={() => onKey(k)}
            className={cx(
              'press flex h-12 items-center justify-center rounded-xl border-[1.5px] bg-white text-[19px]',
              disabled ? 'border-dash text-faint' : 'border-ink text-text',
            )}
            aria-label={k === 'back' ? '退格' : k === '-' ? '减' : k === '+' ? '加' : k}
          >
            {k === 'back' ? <IconBackspace size={22} stroke={1.8} /> : k === '-' ? '−' : k}
          </button>
        )
      })}
    </div>
  )
}
