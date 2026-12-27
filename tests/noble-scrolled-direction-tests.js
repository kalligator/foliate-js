import '../paginator.js'

const wait = ms => new Promise(resolve => setTimeout(resolve, ms))
let cases = 0, passed = 0
const check = (condition, label, detail) => {
    cases++
    if (condition) { passed++; console.log(`SCROLLED_DIRECTION_PASS ${label}`) }
    else console.error(`SCROLLED_DIRECTION_FAIL ${label} ${JSON.stringify(detail)}`)
}
const fixture = mode => URL.createObjectURL(new Blob([
    `<!doctype html><html style="writing-mode:${mode}"><body>` +
    Array.from({ length: 35 }, (_, i) => `<p id="p${i}">MARKER_${String(i).padStart(2, '0')} ${'A lamp shines by the sea. '.repeat(15)}</p>`).join('') + '</body></html>',
], { type: 'text/html' }))
const modes = ['horizontal-tb', 'vertical-rl', 'vertical-lr']
const urls = modes.map(fixture)
const r = document.createElement('foliate-paginator')
r.style.cssText = 'display:block;width:700px;height:500px'
r.setAttribute('flow', 'scrolled')
r.setAttribute('margin', '24px')
r.setAttribute('animation-duration', '0')
document.body.append(r)
let relocation
r.addEventListener('relocate', e => relocation = e.detail)
const snapshot = () => {
    const doc = r.getContents()[0].doc
    const viewport = r.getBoundingClientRect()
    const frame = doc.defaultView.frameElement.getBoundingClientRect()
    const visible = [...doc.querySelectorAll('p')].filter(p => {
        const q = p.getBoundingClientRect()
        return q.right + frame.x > viewport.left && q.left + frame.x < viewport.right
            && q.bottom + frame.y > viewport.top && q.top + frame.y < viewport.bottom
    }).map(p => Number(p.id.slice(1)))
    const range = [...(relocation?.range?.toString()?.matchAll(/MARKER_(\d+)/g) ?? [])].map(m => +m[1])
    return { start: r.start, dir: r.getAttribute('dir'), visible, range }
}
const marker = (snap, number) => snap.visible.includes(number) && snap.range.includes(number)
try {
    r.open({ dir: 'rtl', sections: urls.map(url => ({ load: () => url })) })
    for (const [index, mode] of modes.entries()) {
        await r.goTo({ index, anchor: () => 0 }); await wait(180)
        const initial = snapshot()
        const expectedDir = mode === 'vertical-rl' ? 'rtl' : 'ltr'
        check(marker(initial, 0) && initial.start === 0 && initial.dir === expectedDir, `${mode} start`, initial)
        await r.next(); await wait(80)
        const next = snapshot()
        check(next.start > initial.start && next.visible[0] > initial.visible[0] && next.range[0] > initial.range[0], `${mode} next`, next)
        await r.prev(); await wait(80)
        check(marker(snapshot(), 0) && r.start === 0, `${mode} previous`, snapshot())
        await r.scrollToAnchor(r.getContents()[0].doc.querySelector('#p18')); await wait(80)
        check(marker(snapshot(), 18), `${mode} element anchor`, snapshot())
        await r.scrollToAnchor(1); await wait(80)
        check(marker(snapshot(), 34), `${mode} end`, snapshot())
        await r.scrollToAnchor(0); await wait(80)
        check(marker(snapshot(), 0), `${mode} rewind`, snapshot())
        r.style.width = '560px'; r.style.height = '420px'; await wait(160)
        await r.scrollToAnchor(1); await wait(80)
        check(marker(snapshot(), 34) && snapshot().dir === expectedDir, `${mode} resize direction`, snapshot())
        r.setAttribute('flow', 'paginated'); await wait(160)
        r.setAttribute('flow', 'scrolled'); await wait(160)
        await r.scrollToAnchor(0); await wait(80)
        check(marker(snapshot(), 0) && snapshot().dir === expectedDir, `${mode} flow roundtrip`, snapshot())
        r.style.width = '700px'; r.style.height = '500px'; await wait(160)
    }
} catch (error) { check(false, 'exception', String(error.stack ?? error)) }
finally { r.destroy(); r.remove(); urls.forEach(URL.revokeObjectURL) }
console.log(`SCROLLED_DIRECTION_COMPLETE ${passed}/${cases}`)
