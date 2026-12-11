const chai = require('chai')
const optimizeModule = require('../lib/helpers/optimizeInlineStyles')

const optimizeInlineStyles = optimizeModule.default || optimizeModule

const head = '<html><head><title>t</title></head><body>'
const foot = '</body></html>'

describe('optimizeInlineStyles', () => {
  it('hoists repeated inline styles into a single head stylesheet', () => {
    const input = `${head}<div style="color:red;font-size:13px;">a</div><div style="color:red;font-size:13px;">b</div>${foot}`
    const { html } = optimizeInlineStyles(input)
    chai.expect(html).to.contain('<style type="text/css">')
    chai.expect(html).to.match(/\.mj-d\d+\{color:red;font-size:13px;\}/)
    chai.expect((html.match(/style="[^"]+"/g) || []).length).to.equal(0)
    chai.expect((html.match(/class="mj-d\d+"/g) || []).length).to.equal(2)
  })

  it('keeps a single-occurrence style inline instead of emitting a rule', () => {
    const input = `${head}<div style="color:#aabbcc;">only</div>${foot}`
    const { html } = optimizeInlineStyles(input)
    chai.expect(html).to.contain('style="color:#aabbcc;"')
    chai.expect(html).to.not.contain('.mj-d')
  })

  it('converts supported declarations to presentational attributes', () => {
    const input = `${head}<td style="vertical-align:top;width:192px;text-align:left;">x</td>${foot}`
    const { html } = optimizeInlineStyles(input)
    chai.expect(html).to.contain('valign="top"')
    chai.expect(html).to.contain('width="192"')
    chai.expect(html).to.contain('align="left"')
  })

  it('does not turn height:auto into an invalid attribute', () => {
    const input = `${head}<img src="x.jpg" style="height:auto;width:100%;border:0;" />${foot}`
    const { html } = optimizeInlineStyles(input)
    chai.expect(html).to.not.contain('height="null"')
    chai.expect(html).to.contain('border="0"')
    chai.expect(html).to.contain('width="100%"')
  })

  it('keeps MSO conditional comments and retains their non-attribute styles inline', () => {
    const input =
      '<html><head><title>t</title></head><body>' +
      '<!--[if mso | IE]><table><tr><td style="line-height:0px;font-size:0px;mso-line-height-rule:exactly;">' +
      '<![endif]--><div>x</div><!--[if mso | IE]></td></tr></table><![endif]-->' +
      '</body></html>'
    const { html } = optimizeInlineStyles(input)
    // single-occurrence MSO style is kept inline, so no mso head block and
    // no extra conditional opener are introduced; the two openers are the
    // original wrapping conditional
    chai.expect((html.match(/<!--\[if[^\]]*\]>/g) || []).length).to.equal(2)
    chai
      .expect(html)
      .to.contain(
        'style="line-height:0px;font-size:0px;mso-line-height-rule:exactly;"',
      )
    // the body conditional marker is preserved untouched
    chai.expect(html).to.contain('<!--[if mso | IE]>')
  })

  it('hoists repeated MSO-only styles into an mso-gated head stylesheet', () => {
    const td =
      '<table><tr><td style="line-height:0px;font-size:0px;mso-line-height-rule:exactly;">'
    const input =
      '<html><head><title>t</title></head><body>' +
      `<!--[if mso | IE]>${td}<![endif]-->` +
      `<!--[if mso | IE]>${td}<![endif]-->` +
      '</body></html>'
    const { html } = optimizeInlineStyles(input)
    chai
      .expect(html)
      .to.match(
        /<!--\[if mso\]><style type="text\/css">\.mj-mso\d+\{line-height:0px;font-size:0px;mso-line-height-rule:exactly;\}<\/style><!\[endif\]-->/,
      )
    chai.expect((html.match(/class="mj-mso\d+"/g) || []).length).to.equal(2)
  })

  it('never produces duplicate attributes on a tag', () => {
    const input = `${head}<table style="width:600px;" width="600"><tr><td>x</td></tr></table>${foot}`
    const { html } = optimizeInlineStyles(input)
    const duplicate = html.match(
      /<[^>]*\s([a-zA-Z-]+)="[^"]*"[^>]*\s\1="[^"]*"[^>]*>/,
    )
    chai.expect(duplicate).to.equal(null)
    chai.expect((html.match(/width="600"/g) || []).length).to.equal(1)
  })

  it('returns the document untouched when there are no style attributes', () => {
    const input = '<html><head></head><body><div>plain</div></body></html>'
    const result = optimizeInlineStyles(input)
    chai.expect(result.html).to.equal(input)
    chai.expect(result.hoistedCount).to.equal(0)
  })
})
