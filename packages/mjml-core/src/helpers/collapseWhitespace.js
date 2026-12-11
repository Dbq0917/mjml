/**
 * Fast, email-safe whitespace collapse.
 *
 * htmlnano's collapseWhitespace parses the whole document (tens of
 * milliseconds on large campaigns) even though MJML output has a very
 * regular shape: meaningful text lives directly in elements such as
 * mj-text divs and never relies on significant inter-tag whitespace.
 *
 * Whitespace inside <style>, <script>, conditional comments and
 * htmlmin:ignore regions is preserved verbatim; whitespace between tags
 * is removed and runs of whitespace elsewhere are collapsed to one space.
 */

const CONDITIONAL_OPEN = '<!--[if'
const CONDITIONAL_CLOSE = '<![endif]-->'
const ELEMENT_REGEX =
  /<(style|script|pre|textarea)\b[^>]*>[\s\S]*?<\/\1\s*>|<!--\s*htmlmin:ignore\s*-->[\s\S]*?<!--\s*htmlmin:ignore\s*-->/g
const TOKEN_PREFIX = 'MJMLPROTECTEDCHUNK'
const TOKEN_REGEX = new RegExp(`${TOKEN_PREFIX}(\\d+)TOKEN`, 'g')

// Collect [start, end] ranges that must keep their whitespace verbatim.
// MSO conditional comments are paired with a depth counter so nesting is
// handled; element/ignore blocks are matched separately.
function collectProtectedRanges(html) {
  const ranges = []

  let depth = 0
  let rangeStart = -1
  let cursor = 0
  while (cursor < html.length) {
    if (depth === 0) {
      const openIndex = html.indexOf(CONDITIONAL_OPEN, cursor)
      if (openIndex === -1) break
      rangeStart = openIndex
      depth = 1
      cursor = openIndex + CONDITIONAL_OPEN.length
    } else {
      const nextOpen = html.indexOf(CONDITIONAL_OPEN, cursor)
      const nextClose = html.indexOf(CONDITIONAL_CLOSE, cursor)
      if (nextClose === -1) break
      if (nextOpen !== -1 && nextOpen < nextClose) {
        depth += 1
        cursor = nextOpen + CONDITIONAL_OPEN.length
      } else {
        depth -= 1
        cursor = nextClose + CONDITIONAL_CLOSE.length
        if (depth === 0) {
          ranges.push([rangeStart, cursor])
        }
      }
    }
  }

  let match
  ELEMENT_REGEX.lastIndex = 0
  match = ELEMENT_REGEX.exec(html)
  while (match !== null) {
    ranges.push([match.index, ELEMENT_REGEX.lastIndex])
    match = ELEMENT_REGEX.exec(html)
  }

  ranges.sort((a, b) => a[0] - b[0])
  return ranges
}

export default function collapseWhitespace(html) {
  const protectedChunks = []
  const ranges = collectProtectedRanges(html)
  let withoutProtected = ''
  let cursor = 0
  ranges.forEach(([start, end]) => {
    if (start < cursor) return // nested range already covered
    withoutProtected += html.slice(cursor, start)
    protectedChunks.push(html.slice(start, end))
    withoutProtected += `${TOKEN_PREFIX}${protectedChunks.length - 1}TOKEN`
    cursor = end
  })
  withoutProtected += html.slice(cursor)

  const collapsed = withoutProtected
    .replace(/\s+/g, ' ')
    .replace(/>\s+</g, '><')
    .replace(/\s+(\/?>)/g, '$1')

  return collapsed.replace(
    TOKEN_REGEX,
    (match, index) => protectedChunks[Number(index)],
  )
}
