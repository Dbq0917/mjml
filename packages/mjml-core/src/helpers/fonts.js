import { forEach, map } from 'lodash'

// eslint-disable-next-line import/prefer-default-export
export function buildFontsTags(content, inlineStyle, fonts = {}) {
  const toImport = []
  const lowerContent = content.toLowerCase()

  forEach(fonts, (url, name) => {
    const lowerName = name.toLowerCase()
    const isUsed =
      lowerContent.includes(lowerName) ||
      inlineStyle.some((style) => style.toLowerCase().includes(lowerName))

    if (isUsed) {
      toImport.push(url)
    }
  })

  if (toImport.length > 0) {
    return `
      <!--[if !mso]><!-->
        ${map(
          toImport,
          (url) => `<link href="${url}" rel="stylesheet" type="text/css">`,
        ).join('\n')}
        <style type="text/css">
          ${map(toImport, (url) => `@import url(${url});`).join('\n')}
        </style>
      <!--<![endif]-->\n
    `
  }

  return ''
}
