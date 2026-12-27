import '../paginator.js'

const wait = ms => new Promise(resolve => setTimeout(resolve, ms))
let pass = 0, fail = 0
const check = (v, name) => {
    if(v) { pass++; console.log(`NAMESPACE_IMAGE_PASS ${name}`) }
    else { fail++; console.error(`NAMESPACE_IMAGE_FAIL ${name}`) }
}
const img = 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="40" height="60"%3E%3Crect width="40" height="60" fill="navy"/%3E%3C/svg%3E'
const text = '<p>Original diagnostic reader text. '.concat('A lamp shines by the sea. '.repeat(60), '</p>')
const url = (html) => URL.createObjectURL(new Blob([`<html xmlns="http://www.w3.org/1999/xhtml"><head><title>Fixture</title></head><body>${html}</body></html>`], { type: 'application/xhtml+xml' }))
// A real XHTML image plus three generic XML tags which match the CSS selector.
const urls = [url(`<img id="valid" src='${img}'/><img xmlns="" id="badimg"/><svg xmlns="" id="badsvg"/><video xmlns="" id="badvideo"/>${text}`), url('<p id="next">ORIGINAL NEXT SECTION</p>')]
const r = document.createElement('foliate-paginator')
r.style.cssText = 'display:block;width:700px;height:500px'; r.setAttribute('animation-duration','0'); document.body.append(r)
const ready = async promise => {
    let timer
    try { return await Promise.race([promise.then(() => true), new Promise(resolve => timer = setTimeout(() => resolve(false), 3500))]) }
    finally { clearTimeout(timer) }
}
try {
    r.open({ sections: urls.map(src => ({ load: () => src })) })
    const opened = await ready(r.goTo({ index: 0 }))
    check(opened, 'malformed XHTML load resolves')
    if (opened) {
        await wait(180)
        const doc = r.getContents()[0].doc
        check(['badimg','badsvg','badvideo'].every(id => !doc.getElementById(id).style), 'fixture contains generic non-stylable XML elements')
        check(doc.getElementById('valid').style.getPropertyValue('max-height') !== '', 'valid image still sized')
        check(await ready(r.next()) && r.start > 0, 'page turn resolves')
        r.setAttribute('flow','scrolled'); await wait(180)
        check(await ready(r.scrollToAnchor(1)) && r.scrolled && r.start > 0, 'scroll mode reaches end')
        r.style.width = '560px'; r.style.height = '420px'; await wait(180)
        check(doc.getElementById('valid').style.getPropertyValue('max-height') !== '', 'valid image still sized after resize')
        check(await ready(r.goTo({ index: 1 })) && !!r.getContents()[0].doc.getElementById('next'), 'navigate next section')
        check(await ready(r.goTo({ index: 0 })) && !!r.getContents()[0].doc.getElementById('valid'), 'revisit malformed section')
    }
} catch(error) { console.error(String(error.stack ?? error)); check(false, 'exception') }
finally { r.destroy(); r.remove(); urls.forEach(URL.revokeObjectURL) }
console.log(`NAMESPACE_IMAGE_COMPLETE ${pass} ${fail}`)
