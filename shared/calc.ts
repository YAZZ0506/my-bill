// 记账键盘：支持「12.5+8-3」这样的加减算式。计算时先换成最小单位整数，避免小数误差。

export type KeypadKey = '0' | '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9' | '00' | '.' | '+' | '-' | 'back'

const MAX_INT_DIGITS = 9

const isOp = (c: string | undefined) => c === '+' || c === '-'

function lastSegment(expr: string): string {
  const idx = Math.max(expr.lastIndexOf('+'), expr.lastIndexOf('-'))
  return expr.slice(idx + 1)
}

/** 按一个键之后的新算式。digits 是当前币种的小数位数 */
export function pressKey(expr: string, key: KeypadKey, digits: number): string {
  if (key === 'back') return expr.slice(0, -1)

  const seg = lastSegment(expr)

  if (key === '+' || key === '-') {
    if (expr === '') return expr
    let base = expr
    if (base.endsWith('.')) base = base.slice(0, -1)
    if (isOp(base.at(-1))) base = base.slice(0, -1)
    if (base === '') return ''
    return base + key
  }

  if (key === '.') {
    if (digits === 0 || seg.includes('.')) return expr
    return expr + (seg === '' ? '0.' : '.')
  }

  // 数字键
  const [intPart, decPart] = seg.split('.')
  if (decPart !== undefined) {
    const room = digits - decPart.length
    if (room <= 0) return expr
    return expr + (key === '00' ? '00'.slice(0, Math.min(2, room)) : key)
  }
  if (seg === '0') {
    if (key === '0' || key === '00') return expr
    return expr.slice(0, -1) + key
  }
  if (seg === '' && key === '00') return expr + '0'
  if (intPart.length + key.length > MAX_INT_DIGITS) return expr
  return expr + key
}

/** 计算算式，返回最小单位整数；没有数字时返回 null */
export function evalExpr(expr: string, digits: number): number | null {
  const parts = expr.split(/([+-])/)
  let total = 0
  let sign = 1
  let seen = false
  for (const part of parts) {
    if (part === '+') sign = 1
    else if (part === '-') sign = -1
    else if (part !== '' && part !== '.') {
      const value = Math.round(Number.parseFloat(part) * 10 ** digits)
      if (Number.isFinite(value)) {
        total += sign * value
        seen = true
      }
    }
  }
  return seen ? total : null
}

/** 算式里有没有加减号（有的话界面上会额外显示结果） */
export function hasOperator(expr: string): boolean {
  return /[+-]/.test(expr.slice(1))
}
