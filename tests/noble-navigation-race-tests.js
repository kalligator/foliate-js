import '../view.js'
const wait = ms => new Promise(resolve => setTimeout(resolve, ms))
const frame = () => new Promise(requestAnimationFrame)
const assert = (ok, message) => { if (!ok) throw new Error(message) }
const test = async (label, fn) => {
    try { await fn(); console.log('NAV_RACE_PASS ' + label) }
    catch (e) { console.error('NAV_RACE_FAIL ' + label + ': ' + e.message) }
}
const touch = (target, type, x) => {
    const event = new Event(type, { bubbles: true, cancelable: true })
    const point = { screenX: x, screenY: 50 }
    Object.defineProperties(event, {
        changedTouches: { value: [point] },
        touches: { value: type === 'touchend' ? [] : [point] },
    })
    target.dispatchEvent(event)
}
const html = body => URL.createObjectURL(new Blob([
    '<!doctype html><meta charset="utf-8"><body>' + body + '</body>',
], { type: 'text/html' }))
const words = '<p>' + 'A lamp shines by the sea. '.repeat(400) + '</p>'
const makeReader = async (extra = {}) => {
    const pages = [html('<a id="link" href="#end">Jump</a>' + words + '<p id="end">END ANCHOR</p>'),
        html('<p id="second">SECOND CHAPTER</p>' + words),
        html('<p>THIRD CHAPTER</p>')]
    const view = document.body.appendChild(document.createElement('foliate-view'))
    view.style.cssText = 'display:block;width:700px;height:500px'
    const sections = pages.map((url,i)=>({id:i,size:1,load:()=>url,resolveHref:x=>x}))
    if(extra.delayed) sections[1].load = async () => {await wait(100); return pages[1]}
    await view.open({sections,resolveHref:href=>href==='#end'
        ? {index:0,anchor:doc=>doc.getElementById('end')}
        : {index:1,anchor:doc=>doc.getElementById('second')}})
    const r = view.renderer
    r.setAttribute('max-column-count','1')
    await view.goTo(0); await frame(); await frame()
    return {view,r,doc:r.getContents()[0].doc,close:()=>{view.close();view.remove();pages.forEach(URL.revokeObjectURL)}}
}
await test('same-section focus and click preserve link destination', async () => {
    const {view,r,doc,close}=await makeReader()
    try {
        const link=doc.getElementById('link')
        link.focus(); link.click()
        await wait(180)
        assert(r.page>2,'focus frame scrolled back to the link, page '+r.page)
        assert(view.lastLocation?.range?.toString().includes('END ANCHOR'),'destination not visible')
    } finally { close() }
})
await test('ordinary keyboard focus scroll still works', async () => {
    const {r,doc,close}=await makeReader()
    try {
        const end=doc.getElementById('end')
        end.setAttribute('tabindex','0');end.focus()
        await wait(100)
        assert(r.page>2,'keyboard focus no longer brought target into view')
    } finally { close() }
})
await test('touch snap before delayed link does not start competing turn', async () => {
    const {view,r,doc,close}=await makeReader({delayed:true})
    try {
        await r.scrollToAnchor(1)
        const link=doc.getElementById('link')
        link.href='next.xhtml'
        // A gesture at the last page reaches the blank boundary. The link's
        // asynchronous load keeps the old document alive until after the RAF.
        let snaps=0; const snap=r.snap.bind(r)
        r.snap=(...args)=>{snaps++;return snap(...args)}
        touch(link,'touchstart',300);touch(link,'touchmove',0);touch(link,'touchend',0)
        link.click()
        await wait(400)
        assert(snaps===0,'stale snap ran '+snaps+' times')
        assert(r.getContents()[0].index===1,'wrong chapter')
    } finally { close() }
})
await test('cancelled link keeps keyboard focus and the existing location', async () => {
    const {view,r,doc,close}=await makeReader()
    try {
        view.addEventListener('link', e=>e.preventDefault(),{once:true})
        const source=doc.getElementById('link')
        source.focus();source.click()
        await wait(100)
        assert(doc.activeElement===source && r.page===1,'cancelled link moved or lost focus')
    } finally { close() }
})
await test('running animated snap cannot overwrite later navigation', async () => {
    const {view,r,close}=await makeReader()
    try {
        r.setAttribute('animated','')
        r.setAttribute('animation-duration','350')
        r.snap(2,0)
        await frame();await frame()
        await view.goTo('#end')
        await wait(450)
        assert(r.page>2 && view.lastLocation?.range?.toString().includes('END ANCHOR'),
            'ongoing snap overwrote destination, page '+r.page)
        assert(r.getContents()[0].index===0,'snap changed chapter')
    } finally { close() }
})
await test('old focus cannot move a delayed cross-section link', async () => {
    const {view,r,doc,close}=await makeReader({delayed:true})
    try {
        const link=doc.getElementById('link')
        link.href='next.xhtml';link.focus();link.click()
        await wait(400)
        assert(r.getContents()[0].index===1,'wrong chapter after old focus')
        assert(view.lastLocation?.range?.toString().includes('SECOND CHAPTER'),'target not visible')
    } finally { close() }
})
console.log('NAV_RACE_COMPLETE')
