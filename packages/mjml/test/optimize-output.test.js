const chai = require('chai')
const mjml = require('../lib')

function card(index) {
  return `
    <mj-section>
      <mj-column width="50%">
        <mj-image src="https://example.com/${index}.jpg" />
      </mj-column>
      <mj-column width="50%">
        <mj-text color="#212121">Product ${index}</mj-text>
      </mj-column>
    </mj-section>`
}

const cards = Array.from({ length: 12 }, (_, i) => card(i + 1)).join('')
const input = `
  <mjml>
    <mj-head>
      <mj-title>Report</mj-title>
      <mj-preview>digest</mj-preview>
    </mj-head>
    <mj-body>
      ${cards}
      <mj-section>
        <mj-column>
          <mj-text>
            <a href="https://example.com/unsubscribe">Unsubscribe</a>
          </mj-text>
        </mj-column>
      </mj-section>
    </mj-body>
  </mjml>
`

describe('optimize output', function () {
  this.timeout(10000)

  let prettyHtml
  let optimizedHtml

  before(async () => {
    prettyHtml = (await mjml(input, { minify: false })).html
    optimizedHtml = (await mjml(input, { optimize: true })).html
  })

  it('deduplicates repeated inline style strings', () => {
    const counts = new Map()
    ;[...optimizedHtml.matchAll(/style="([^"]+)"/g)].forEach((match) => {
      counts.set(match[1], (counts.get(match[1]) || 0) + 1)
    })
    let repeated = 0
    counts.forEach((count) => {
      if (count > 1) repeated += count
    })
    chai.expect(repeated).to.be.at.most(30)
  })

  it('places hoisted styles only in the head', () => {
    const head = optimizedHtml.slice(0, optimizedHtml.indexOf('</head>'))
    chai.expect(head).to.match(/<style type="text\/css">\.mj-d\d+/)
    const body = optimizedHtml.slice(optimizedHtml.indexOf('<body'))
    chai.expect(body).to.not.match(/<style/)
  })

  it('preserves every MSO conditional comment used by the pretty output', () => {
    const prettyOpeners = (prettyHtml.match(/<!--\[if[^\]]*\]>/g) || []).length
    const optimizedOpeners = (optimizedHtml.match(/<!--\[if[^\]]*\]>/g) || [])
      .length
    // the only additional opener permitted is the mso-gated head stylesheet
    chai.expect(optimizedOpeners - prettyOpeners).to.be.oneOf([0, 1])
    chai
      .expect((optimizedHtml.match(/<!\[endif\]-->/g) || []).length)
      .to.be.at.least(prettyHtml.match(/<!\[endif\]-->/g).length)
  })

  it('keeps the unsubscribe link and all text content', () => {
    chai.expect(optimizedHtml).to.contain('https://example.com/unsubscribe')
    chai.expect(optimizedHtml).to.contain('Product 12')
    chai.expect(optimizedHtml).to.contain('Unsubscribe')
  })

  it('is smaller than the pretty output', () => {
    chai
      .expect(Buffer.byteLength(optimizedHtml))
      .to.be.below(Buffer.byteLength(prettyHtml))
  })

  it('does not leak internal protection tokens or duplicate attributes', () => {
    chai.expect(optimizedHtml).to.not.contain('MJMLPROTECTED')
    const duplicate = optimizedHtml.match(
      /<[^>]*\s([a-zA-Z-]+)="[^"]*"[^>]*\s\1="[^"]*"[^>]*>/,
    )
    chai.expect(duplicate).to.equal(null)
  })
})
