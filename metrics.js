const path = require('path')
const zlib = require('zlib')
const mjmlModule = require(path.join(__dirname, 'packages/mjml/lib/index'))
const mjml2html = mjmlModule.default || mjmlModule

function card(i) {
  return `
    <mj-section padding="8px 12px">
      <mj-column width="33.333333333333336%" padding-right="4px" padding-bottom="0px">
        <mj-image width="160px" src="https://example.com/p/${i}.jpg" alt="Product ${i}" />
      </mj-column>
      <mj-column width="66.66666666666666%" padding-left="4px" padding-bottom="0px">
        <mj-text font-size="15px" line-height="1.4" color="#212121" padding-bottom="4px">
          Product ${i} descriptive marketing title
        </mj-text>
        <mj-text font-size="13px" line-height="1.3" color="#757575" padding-bottom="4px">
          Best seller, limited stock, free shipping.
        </mj-text>
        <mj-text font-size="16px" line-height="1.2" color="#d32f2f" font-weight="700">
          $${(i * 1.7).toFixed(2)}
        </mj-text>
      </mj-column>
    </mj-section>`
}

function build(count) {
  const cards = Array.from({ length: count }, (_, i) => card(i + 1)).join('')
  return `
    <mjml>
      <mj-head>
        <mj-title>Weekly product report</mj-title>
        <mj-preview>Your digest with ${count} items</mj-preview>
      </mj-head>
      <mj-body background-color="#f4f4f4">
        <mj-section background-color="#1a73e8" padding="24px">
          <mj-column>
            <mj-text align="center" color="#ffffff" font-size="24px" font-weight="700">
              Weekly Product Report
            </mj-text>
          </mj-column>
        </mj-section>
        ${cards}
        <mj-section padding="24px 12px">
          <mj-column>
            <mj-text align="center" font-size="12px" color="#9e9e9e" line-height="1.5">
              Acme Commerce Inc., 1600 Amphitheatre Parkway, Mountain View, CA
            </mj-text>
            <mj-text align="center" font-size="12px" color="#9e9e9e" line-height="1.5">
              <a href="https://example.com/unsubscribe">Unsubscribe</a>
            </mj-text>
          </mj-column>
        </mj-section>
      </mj-body>
    </mjml>`
}

function analyze(html) {
  const styles = [...html.matchAll(/style="([^"]+)"/g)].map((m) => m[1])
  const counts = new Map()
  styles.forEach((s) => counts.set(s, (counts.get(s) || 0) + 1))
  let repeated = 0
  counts.forEach((c) => {
    if (c > 1) repeated += c
  })
  return {
    bytes: Buffer.byteLength(html),
    gzip: zlib.gzipSync(html, { level: 9 }).length,
    styleAttributes: styles.length,
    uniqueStyleStrings: counts.size,
    repeatedStyleOccurrences: repeated,
    msoConditionalOpeners: (html.match(/<!--\[if[^\]]*\]>/g) || []).length,
  }
}

async function medianMs(xml, runs = 30, options = { optimize: true }) {
  for (let i = 0; i < 12; i += 1) {
    // eslint-disable-next-line no-await-in-loop
    await mjml2html(xml, options)
  }
  const times = []
  for (let i = 0; i < runs; i += 1) {
    const start = process.hrtime.bigint()
    // eslint-disable-next-line no-await-in-loop
    await mjml2html(xml, options)
    times.push(Number(process.hrtime.bigint() - start) / 1e6)
  }
  times.sort((a, b) => a - b)
  return {
    median: times[Math.floor(times.length / 2)],
    p90: times[Math.floor(times.length * 0.9)],
  }
}

;(async () => {
  const pretty40 = await mjml2html(build(40), { minify: false })
  const optimized40 = await mjml2html(build(40), { optimize: true })
  const pretty200 = await mjml2html(build(200), { minify: false })
  const optimized200 = await mjml2html(build(200), { optimize: true })
  const timing = await medianMs(build(200))
  const prettyTiming = await medianMs(build(200), 30, { minify: false })
  const stats40 = analyze(optimized40.html)

  const report = {
    '40-card pretty bytes': analyze(pretty40.html).bytes,
    '40-card optimized bytes': stats40.bytes,
    '40-card under 102KB': stats40.bytes <= 102 * 1024,
    '40-card repeated inline occurrences': stats40.repeatedStyleOccurrences,
    'repeated <= 30': stats40.repeatedStyleOccurrences <= 30,
    '40-card MSO openers pretty': analyze(pretty40.html).msoConditionalOpeners,
    '40-card MSO openers optimized': stats40.msoConditionalOpeners,
    '200-card pretty bytes': analyze(pretty200.html).bytes,
    '200-card optimized bytes': analyze(optimized200.html).bytes,
    '200-card gzip bytes': analyze(optimized200.html).gzip,
    '200-card median ms': Number(timing.median.toFixed(1)),
    '200-card p90 ms': Number(timing.p90.toFixed(1)),
    '200-card median <= 60ms': timing.median <= 60,
    '200-card pretty median ms (reference)': Number(
      prettyTiming.median.toFixed(1),
    ),
  }
  console.log(JSON.stringify(report, null, 2))
})()
