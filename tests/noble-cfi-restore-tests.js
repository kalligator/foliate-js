import '../view.js'
const wait = ms => new Promise(resolve => setTimeout(resolve, ms))
const assert = (ok, message) => { if (!ok) throw new Error(message) }
let fail = 0, pass = 0
const test = async (label, fn) => {
    try { await fn(); pass++; console.log('CFI_RESTORE_PASS '+label) }
    catch (e) { fail++; console.error('CFI_RESTORE_FAIL '+label+': '+e.message) }
}
const body = Array.from({length: 100}, (_,i) => '<p>Paragraph '+i+'. '+('A bright lamp shines beside the calm sea. '.repeat(11))+'End '+i+'.</p>').join('')
const url = URL.createObjectURL(new Blob(['<!doctype html><meta charset="utf-8">'+body],{type:'text/html'}))
const styles = n => 'body {font: '+n+'px serif; line-height: 1.65} p {margin-block: 0.6em}'
const make = async (width, font, columns=1) => {
    const view = document.body.appendChild(document.createElement('foliate-view'))
    view.style.cssText = 'display:block;width:'+width+'px;height:500px'
    await view.open({sections:[{id:0,size:body.length,load:()=>url}]})
    view.renderer.setAttribute('max-column-count',String(columns))
    view.renderer.setStyles(styles(font))
    return view
}
const close = v => {v.close();v.remove()}
const visible = (v, cfi) => {
    const r = v.renderer, doc = r.getContents()[0].doc
    const target = v.resolveCFI(cfi).anchor(doc)
    const actual = v.lastLocation.range
    const point = target.cloneRange()
    point.collapse(true)
    const cmp = actual.comparePoint(point.startContainer,point.startOffset)
    const iframe = doc.defaultView.frameElement.getBoundingClientRect()
    const viewport = r.getBoundingClientRect()
    const rect = Array.from(target.getClientRects()).find(r => r.width > 0 && r.height > 0)
    const inViewport = !!rect
        && iframe.left + rect.right > viewport.left
        && iframe.left + rect.left < viewport.right
        && iframe.top + rect.bottom > viewport.top
        && iframe.top + rect.top < viewport.bottom
    return {cmp, inViewport, actual: actual.toString().slice(0,55), expected: target.toString().slice(0,55), page:r.page}
}
const verify = (v,cfi,label) => {
    const result = visible(v,cfi)
    console.log('CFI_LOCATION '+label+' '+JSON.stringify(result))
    assert(result.cmp===0 && result.inViewport,'saved start is outside visible range: '+JSON.stringify(result))
}
let saved
let orig = await make(700,20)
try {
    await orig.goTo(0); await wait(150)
    for(let i=0;i<8;i++) await orig.next()
    await wait(150)
    saved=orig.lastLocation.cfi
    verify(orig,saved,'original')
} finally {close(orig)}
for(const [width,font,columns] of [[700,20,1],[550,26,1],[850,16,2]]) {
    await test('restore '+width+'/'+font+'/'+columns,async()=>{
        const v=await make(width,font,columns)
        try {
            await v.goTo(saved); await wait(200); verify(v,saved,'goTo')
            v.renderer.setStyles(styles(font+5)); await wait(250); verify(v,saved,'restyle')
            v.style.width=(width-70)+'px'; await wait(250); verify(v,saved,'resize')
            await v.goTo(saved); await wait(150); verify(v,saved,'goTo again')
        } finally {close(v)}
    })
    await test('init '+width+'/'+font+'/'+columns,async()=>{
        const v=await make(width,font,columns)
        try { await v.init({lastLocation:saved}); await wait(200); verify(v,saved,'init') } finally {close(v)}
    })
}
URL.revokeObjectURL(url)
console.log('CFI_RESTORE_COMPLETE '+pass+' '+fail)
