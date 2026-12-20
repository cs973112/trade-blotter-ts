/**
 * Exact comparison of decimal text, without turning either value into a JavaScript number.
 * Handles an optional leading minus. Used to sort quantities, nets, prices and average costs.
 */
export function compareDecimalText(left: string, right: string): number {
  const a = split(left)
  const b = split(right)
  if (a.negative !== b.negative) return a.zero && b.zero ? 0 : a.negative ? -1 : 1
  const magnitude = compareMagnitude(a, b)
  return a.negative ? -magnitude : magnitude
}

interface Parts {
  readonly negative: boolean
  readonly integer: string
  readonly fraction: string
  readonly zero: boolean
}

function split(text: string): Parts {
  const negative = text.startsWith('-')
  const raw = negative ? text.slice(1) : text
  const [integer = '0', fraction = ''] = raw.split('.')
  const digits = `${integer}${fraction}`.replace(/^0+/, '')
  return { negative, integer: integer.replace(/^0+(?=\d)/, '') || '0', fraction, zero: digits === '' }
}

function compareMagnitude(a: Parts, b: Parts): number {
  if (a.integer.length !== b.integer.length) return a.integer.length < b.integer.length ? -1 : 1
  if (a.integer !== b.integer) return a.integer < b.integer ? -1 : 1
  const length = Math.max(a.fraction.length, b.fraction.length)
  const left = a.fraction.padEnd(length, '0')
  const right = b.fraction.padEnd(length, '0')
  return left === right ? 0 : left < right ? -1 : 1
}
