import '../paginator.js'

const wait = ms => new Promise(resolve => setTimeout(resolve, ms))
let pass = 0, fail = 0
const check = (ok, label, detail) => {
    if (ok) { pass++; console.log('ADAPTIVE_COLUMN_PASS ' + label) }
    else { fail++; console.error('ADAPTIVE_COLUMN_FAIL ' + label + ' ' + JSON.stringify(detail)) }
}
const body = Array.from({ length: 60 }, (_, i) =>
    '<p>Paragraph ' + i + '. ' + 'A clear page keeps the lines readable. '.repeat(20) + '</p>').join('')
const source = URL.createObjectURL(new Blob(['<!doctype html><html><body>' + body + '</body></html>'], { type: 'text/html' }))
const r = document.createElement('foliate-paginator')
r.style.cssText = 'display:block;width:2190px;height:1100px'
r.setAttribute('gap', '6%')
r.setAttribute('max-inline-size', '760px')
r.setAttribute('max-column-count', '3')
document.body.append(r)
try {
    r.open({ dir: 'ltr', sections: [{ load: () => source }] })
    await r.goTo({ index: 0 })
    const test = async (label, { width, height, max, inline, gap, count }) => {
        if (width != null) r.style.width = width + 'px'
        if (height != null) r.style.height = height + 'px'
        if (max != null) r.setAttribute('max-column-count', String(max))
        if (inline != null) r.setAttribute('max-inline-size', inline + 'px')
        if (gap != null) r.setAttribute('gap', gap + '%')
        await wait(180)
        const doc = r.getContents()[0]?.doc
        const style = doc?.defaultView.getComputedStyle(doc.documentElement)
        const detail = { count: r.heads?.length, size: r.size, width: style?.columnWidth,
            gap: style?.columnGap, max: r.getAttribute('max-column-count'), inline: r.getAttribute('max-inline-size') }
        check(detail.count === count && parseFloat(detail.width) > 0 &&
            detail.count <= Number(detail.max) &&
            parseFloat(detail.width) <= parseFloat(detail.inline) + 1, label, detail)
    }
    await test('EliteMini width 760 gives 3', { count: 3 })
    await test('EliteMini width 900 uses 2 not 3', { inline: 900, count: 2 })
    await test('wide inline width uses 2', { inline: 1200, count: 2 })
    await test('large inline width uses 1', { inline: 2000, count: 1 })
    await test('max 4, narrower inline width gives 4', { max: 4, inline: 500, count: 4 })
    await test('max 4, increase inline gives 3', { inline: 760, count: 3 })
    await test('max 4, increase inline gives 2', { inline: 900, count: 2 })
    await test('max 4, increase inline gives 1', { inline: 2000, count: 1 })
    await test('max 4, narrow viewport drops to 1', { width: 800, height: 500, inline: 760, count: 1 })
    await test('no gap crosses width boundary', { gap: 0, count: 2 })
    await test('margin restored drops to 1 without resize', { gap: 6, count: 1 })
    await test('max 4, mid width uses 2', { width: 1560, height: 900, count: 2 })
    await test('max 4, expand width uses 3', { width: 1920, count: 3 })
    await test('explicit maximum 2 limits a wide viewport', { max: 2, count: 2 })
    await test('portrait keeps one column', { width: 500, height: 750, max: 4, count: 1 })
} finally { r.destroy(); r.remove(); URL.revokeObjectURL(source) }
console.log('ADAPTIVE_COLUMN_COMPLETE ' + pass + ' ' + fail)
