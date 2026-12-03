/**
 * Helvetica in pdf-lib is WinAnsi (Windows-1252). One unencodable character
 * throws from widthOfTextAtSize or drawText and aborts the whole PDF.
 * Digifi already treats a check mark the same as the letter X.
 */

const CHECK_TO_X = new Set(['\u2713', '\u2714', '\u221A', '\u2705', '\u2611'])
const CROSS_TO_DASH = new Set(['\u2715', '\u2716', '\u2717', '\u2718', '\u2612'])

/** Code points pdf-lib's WinAnsi encoding accepts. */
const WIN_ANSI = new Set<number>()

function addRange(from: number, to: number): void {
  for (let code = from; code <= to; code += 1) WIN_ANSI.add(code)
}

addRange(0x20, 0x7e)
addRange(0xa0, 0xff)
for (const code of [
  0x20ac, 0x201a, 0x0192, 0x201e, 0x2026, 0x2020, 0x2021, 0x02c6, 0x2030, 0x0160, 0x2039, 0x0152,
  0x017d, 0x2018, 0x2019, 0x201c, 0x201d, 0x2022, 0x2013, 0x2014, 0x02dc, 0x2122, 0x0161, 0x203a,
  0x0153, 0x017e, 0x0178,
]) {
  WIN_ANSI.add(code)
}

export function toWinAnsiText(value: string): string {
  let out = ''
  for (const char of value) {
    if (char === '\n' || char === '\r' || char === '\t') {
      out += ' '
      continue
    }
    if (CHECK_TO_X.has(char)) {
      out += 'X'
      continue
    }
    if (CROSS_TO_DASH.has(char)) {
      out += '-'
      continue
    }
    const code = char.codePointAt(0) ?? 0
    out += WIN_ANSI.has(code) ? char : '?'
  }
  return out
}
