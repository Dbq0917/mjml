const chai = require('chai')
const collapseModule = require('../lib/helpers/collapseWhitespace')

const collapseWhitespace = collapseModule.default || collapseModule

describe('collapseWhitespace', () => {
  it('collapses whitespace between tags while keeping text spaces', () => {
    const input = '<div>\n   <span>Hello</span>   <b> bold </b>\n</div>'
    const output = collapseWhitespace(input)
    // whitespace directly between two tags is removed; spaces inside text
    // nodes are preserved
    chai.expect(output).to.equal('<div><span>Hello</span><b> bold </b></div>')
  })

  it('preserves MSO conditional comments verbatim', () => {
    const input =
      '<!--[if mso | IE]><table>\n  <tr><td style="width:600px;">\n</td></tr></table><![endif]-->'
    chai.expect(collapseWhitespace(input)).to.equal(input)
  })

  it('preserves style and script contents', () => {
    const input =
      '<head><style>\n  .a { color: red; }\n</style></head><body><script>\n  var x = 1;\n</script></body>'
    chai
      .expect(collapseWhitespace(input))
      .to.contain('<style>\n  .a { color: red; }\n</style>')
    chai
      .expect(collapseWhitespace(input))
      .to.contain('<script>\n  var x = 1;\n</script>')
  })

  it('never leaves a protection placeholder in the output', () => {
    const input = [
      '<!--[if mso]><style>.a{}</style><![endif]-->',
      '<style>.b{}</style>',
      '<div>  text  </div>',
    ].join('\n')
    const output = collapseWhitespace(input)
    chai.expect(output).to.not.contain('MJMLPROTECTED')
    chai.expect(output).to.contain('.a{}')
    chai.expect(output).to.contain('.b{}')
  })
})
