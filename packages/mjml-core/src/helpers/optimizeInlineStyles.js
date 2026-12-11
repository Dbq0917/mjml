/**
 * Inline-style optimizer for email HTML.
 *
 * Email clients have incompatible CSS handling:
 *  - Gmail keeps <style> blocks only when they live in <head>, rewrites class
 *    names, and ignores anything it does not understand. Body <style> blocks
 *    are removed.
 *  - Outlook desktop (Word engine) only reliably honours inline CSS and HTML
 *    presentational attributes; class based stylesheets are not dependable.
 *
 * This pass therefore never deletes styling information. It:
 *  1. rewrites declarations that have an equivalent HTML presentational
 *     attribute (width, align, valign, border, ...), which every client
 *     including Outlook Word understands;
 *  2. hoists every other repeated declaration string: those outside MSO
 *     conditionals go into a single <style> block in <head> for general
 *     clients, while those inside MSO conditionals go into an mso-gated
 *     <style> block that only Outlook parses;
 *  3. leaves a declaration string that occurs only once inline, avoiding a
 *     single-use stylesheet rule.
 *
 * MSO conditional comments are tokenised but never altered or removed.
 */

const TOKEN_REGEX =
  /(?<msoOpen><!--\[if[^\]]*\]>)|(?<msoClose><!\[endif\]-->)|(?<tag><(?<tagName>[a-zA-Z][\w-]*)(?<attrs>(?:\s[^>]*?)?)\s*\/?>)/g

const STYLE_REGEX = /\sstyle="([^"]*)"/

// Declarations that map cleanly onto an HTML presentational attribute.
// Each converter returns [attributeName, attributeValue] or null.
function lengthAttribute(value) {
  const match = /^([\d.]+)(px|%)?$/.exec(value.trim())
  if (!match) return null
  return match[1] + (match[2] === '%' ? '%' : '')
}

function pixelLengthAttribute(value) {
  if (!/^\d+(\.\d+)?px$/.test(value.trim())) return null
  return lengthAttribute(value)
}

const PRESENTATIONAL_ATTRIBUTES = {
  table: {
    width: (value) => ['width', lengthAttribute(value)],
  },
  td: {
    width: (value) => ['width', lengthAttribute(value)],
    'vertical-align': (value) => ['valign', value],
    'text-align': (value) => ['align', value],
  },
  th: {
    width: (value) => ['width', lengthAttribute(value)],
    'vertical-align': (value) => ['valign', value],
    'text-align': (value) => ['align', value],
  },
  img: {
    width: (value) => ['width', lengthAttribute(value)],
    // "auto"/percentage heights must stay CSS: only px maps to the attribute
    height: (value) => ['height', pixelLengthAttribute(value)],
    border: (value) =>
      /^(0|none|0px)$/.test(value.trim()) ? ['border', '0'] : null,
  },
  p: {
    'text-align': (value) => ['align', value],
  },
}

function serializeDeclarations(declarations) {
  return declarations.map(([prop, value]) => `${prop}:${value};`).join('')
}

function analyzeTag(tagName, attrs) {
  const styleMatch = STYLE_REGEX.exec(attrs)
  if (!styleMatch || !styleMatch[1]) return null

  const converters = PRESENTATIONAL_ATTRIBUTES[tagName] || {}
  const presentational = []
  const hoistable = []

  styleMatch[1].split(';').forEach((chunk) => {
    if (!chunk) return
    const colon = chunk.indexOf(':')
    if (colon === -1) return
    const property = chunk.slice(0, colon).trim()
    const value = chunk.slice(colon + 1).trim()

    const converter = converters[property]
    const converted = converter ? converter(value) : null

    if (converted) {
      presentational.push(converted)
      return
    }
    hoistable.push([property, value])
  })

  return {
    presentational,
    hoistableValue: serializeDeclarations(hoistable),
    styleValue: styleMatch[1],
  }
}

function findClassAttribute(attrs) {
  const marker = ' class="'
  const start = attrs.indexOf(marker)
  if (start === -1) return null
  const valueStart = start + marker.length
  const end = attrs.indexOf('"', valueStart)
  return end === -1 ? null : attrs.slice(valueStart, end)
}

const ATTRIBUTE_REMOVAL_REGEX = {
  width: /\swidth="[^"]*"/,
  height: /\sheight="[^"]*"/,
  align: /\salign="[^"]*"/,
  valign: /\svalign="[^"]*"/,
  border: /\sborder="[^"]*"/,
}

export default function optimizeInlineStyles(html, options = {}) {
  const classPrefix = options.classPrefix || 'mj-d'
  const msoClassPrefix = options.msoClassPrefix || 'mj-mso'

  const records = []
  let msoDepth = 0
  TOKEN_REGEX.lastIndex = 0

  let match = TOKEN_REGEX.exec(html)
  while (match !== null) {
    const { msoOpen, msoClose, tag, tagName, attrs } = match.groups
    if (msoOpen) {
      msoDepth += 1
    } else if (msoClose) {
      msoDepth -= 1
    } else {
      const lowerTagName = tagName.toLowerCase()
      const analysis = analyzeTag(lowerTagName, attrs)
      if (analysis) {
        records.push({
          start: match.index,
          end: TOKEN_REGEX.lastIndex,
          token: tag,
          tagName: lowerTagName,
          attrs,
          msoDepth,
          ...analysis,
        })
      }
    }
    match = TOKEN_REGEX.exec(html)
  }

  if (records.length === 0) {
    return { html, headCss: '', msoHeadCss: '', hoistedCount: 0 }
  }

  const outsideCounts = new Map()
  const msoCounts = new Map()
  records.forEach((record) => {
    if (record.msoDepth > 0) {
      // Elements inside an MSO conditional are only rendered by Outlook, so
      // their shared declarations may move into an mso-gated stylesheet.
      if (record.hoistableValue) {
        msoCounts.set(
          record.hoistableValue,
          (msoCounts.get(record.hoistableValue) || 0) + 1,
        )
      }
      return
    }
    if (record.hoistableValue) {
      outsideCounts.set(
        record.hoistableValue,
        (outsideCounts.get(record.hoistableValue) || 0) + 1,
      )
    }
  })
  const toClassMap = (counts, prefix) => {
    const map = new Map()
    let index = 0
    counts.forEach((count, value) => {
      if (count > 1) {
        map.set(value, `${prefix}${index}`)
        index += 1
      }
    })
    return map
  }
  const classByStyle = toClassMap(outsideCounts, classPrefix)
  const msoClassByStyle = toClassMap(msoCounts, msoClassPrefix)

  const chunks = []
  let cursor = 0

  records.forEach((record) => {
    chunks.push(html.slice(cursor, record.start))
    let remainingAttrs = record.attrs

    // presentational attributes: drop any pre-existing attribute with the
    // same name first, then emit the converted value right after the tag
    const converted = record.presentational
    if (converted.length) {
      converted.forEach(([name, value]) => {
        if (value === null) return
        const removalRegex = ATTRIBUTE_REMOVAL_REGEX[name]
        if (removalRegex) {
          remainingAttrs = remainingAttrs.replace(removalRegex, '')
        }
      })
    }
    remainingAttrs = remainingAttrs
      .split(` style="${record.styleValue}"`)
      .join('')
    const presentationalMarkup = converted
      .filter(([, value]) => value !== null)
      .map(([name, value]) => ` ${name}="${value}"`)
      .join('')

    let styleOrClassMarkup = ''
    const classMap = record.msoDepth === 0 ? classByStyle : msoClassByStyle
    const className = record.hoistableValue
      ? classMap.get(record.hoistableValue)
      : null

    if (className) {
      const existingClass = findClassAttribute(remainingAttrs)
      if (existingClass !== null) {
        remainingAttrs = remainingAttrs.replace(
          /\sclass="[^"]*"/,
          ` class="${existingClass} ${className}"`,
        )
      } else {
        styleOrClassMarkup = ` class="${className}"`
      }
    }

    // A hoistable string that occurs only once gets no head class, so it
    // stays inline to avoid emitting a single-use stylesheet rule.
    const retainedInline =
      record.hoistableValue && !className ? record.hoistableValue : ''
    if (retainedInline) {
      styleOrClassMarkup += ` style="${retainedInline}"`
    }

    const selfClosing = record.token.endsWith('/>') ? '/>' : '>'
    chunks.push(
      `<${record.tagName}${presentationalMarkup}${styleOrClassMarkup}${remainingAttrs}${selfClosing}`,
    )
    cursor = record.end
  })

  chunks.push(html.slice(cursor))
  let output = chunks.join('')

  const toCss = (map) =>
    [...map.entries()].map(([value, cls]) => `.${cls}{${value}}`).join('')

  const headCss = toCss(classByStyle)
  const msoHeadCss = toCss(msoClassByStyle)

  if (headCss || msoHeadCss) {
    const styleBlock = headCss
      ? `<style type="text/css">${headCss}</style>`
      : ''
    const msoStyleBlock = msoHeadCss
      ? `<!--[if mso]><style type="text/css">${msoHeadCss}</style><![endif]-->`
      : ''
    const headStyles = `${styleBlock}${msoStyleBlock}`
    if (/<\/head>/i.test(output)) {
      output = output.replace(/<\/head>/i, `${headStyles}</head>`)
    } else {
      // no head element: prepend a head so Gmail still keeps the stylesheet
      output = `<head>${headStyles}</head>${output}`
    }
  }

  return {
    html: output,
    headCss,
    msoHeadCss,
    hoistedCount: classByStyle.size + msoClassByStyle.size,
  }
}
