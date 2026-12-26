// Original synthetic image fixtures: scrolled horizontal and vertical layout.
import '../paginator.js'
const wait = ms => new Promise(resolve => setTimeout(resolve, ms))
let cases = 0
let passed = 0
const check = (ok, label, rows) => {
    cases++
    if (ok) passed++
    console.assert(ok, label, rows)
    console.log('SCROLLED_IMAGE_RESULT ' + JSON.stringify({ label, ok, rows }))
}
for (const flow of ['scrolled', 'paginated']) for (const vertical of [false, true]) {
    const html = `<html style="writing-mode:${vertical ? 'vertical-rl' : 'horizontal-tb'}"><body><p>Fixture</p><img id="big" src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='1200' height='1600'%3E%3Crect width='1200' height='1600' fill='blue'/%3E%3C/svg%3E"><svg xmlns="http://www.w3.org/2000/svg" id="inline" width="1200" height="1600"><rect width="1200" height="1600" fill="gray"/></svg></body></html>`
    const url = URL.createObjectURL(new Blob([html], { type: 'text/html' }))
    const r = document.createElement('foliate-paginator')
    r.style.cssText = 'display:block;width:700px;height:500px'
    r.setAttribute('flow', flow)
    r.setAttribute('margin', '24px')
    document.body.append(r)
    try {
        r.open({ sections: [{ load: () => url }] })
        await r.goTo({ index: 0 }); await wait(250)
        const doc = r.getContents()[0].doc
        const prop = vertical ? 'maxWidth' : 'maxHeight'
        const read = () => ['big', 'inline'].map(id => {
            const el = doc.getElementById(id)
            const s = doc.defaultView.getComputedStyle(el)
            const dim = el.getBoundingClientRect()
            return { id, max: s[prop], inline: el.style[prop], w: dim.width, h: dim.height }
        })
        const ok = (rows, cap) => rows.every(v => Number.isFinite(parseFloat(v.max))
            && (vertical ? v.w : v.h) <= cap + 1 && parseFloat(v.max) > 0)
        const initial = read()
        const cap = vertical ? 652 : 452
        check(ok(initial, cap), `${flow}-${vertical ? 'vertical' : 'horizontal'}-initial`, initial)
        if (flow === 'scrolled') {
            if (vertical) r.style.width = '560px'
            else r.style.height = '360px'
            await wait(450)
            const resized = read(), resizedCap = Math.max(1, r.size - 48)
            check(ok(resized, resizedCap) && resized.every(v => Math.abs(parseFloat(v.max) - resizedCap) < 1)
                && parseFloat(resized[0].max) < parseFloat(initial[0].max),
            `${flow}-${vertical ? 'vertical' : 'horizontal'}-resize`, resized)
            // Even a very small viewport must not attempt a negative CSS size.
            if (vertical) r.style.width = '40px'
            else r.style.height = '40px'
            await wait(250)
            const tiny = read()
            check(tiny.every(v => parseFloat(v.max) === 1), `${flow}-${vertical ? 'vertical' : 'horizontal'}-tiny`, tiny)
        }
    } catch (e) { check(false, `${flow}-${vertical}-exception`, String(e)) }
    finally { r.destroy(); r.remove(); URL.revokeObjectURL(url) }
}
console.log(`SCROLLED_IMAGE_COMPLETE ${passed}/${cases}`)
