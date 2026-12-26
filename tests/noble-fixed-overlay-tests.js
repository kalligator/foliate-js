import '../view.js'
import '../fixed-layout.js'
import { Overlayer } from '../overlayer.js'
const wait = ms => new Promise(resolve => setTimeout(resolve, ms))
const urls = [0,1,2,3,4].map(i => URL.createObjectURL(new Blob([
    '<html lang="en"><head><meta name="viewport" content="width=600,height=800"></head><body><p>Fixed annotation page ' + i + '</p></body></html>'
], {type:'text/html'})))
const fixture = {metadata:{language:'en'},dir:'ltr',rendition:{layout:'pre-paginated',spread:'both'},
    sections:urls.map((url,i)=>({id:i, size:1, load:()=>url, createDocument:async()=>new DOMParser().parseFromString('<html><body><p>Fixed annotation page '+i+'</p></body></html>','text/html')}))}
const view = document.body.appendChild(document.createElement('foliate-view'))
view.style.cssText='display:block;width:1000px;height:720px'
view.addEventListener('draw-annotation', e=>e.detail.draw(Overlayer.highlight))
try {
    await view.open(fixture)
    const r=view.renderer
    await view.goTo(1)
    await wait(100)
    const contents=r.getContents()
    console.assert(contents.length===2 && contents.every(x=>x.overlayer),'overlayers attach to both visible fixed pages')
    console.assert(r.getRenderDetails().leftWidth>0 && r.getRenderDetails().rightWidth>0,'geometry has both widths')
    const ann=contents.map(x=>{
        const range=x.doc.createRange();range.selectNodeContents(x.doc.querySelector('p'))
        return {value:view.getCFI(x.index,range)}
    })
    for(const a of ann) await view.addAnnotation(a)
    console.assert(contents.every(x=>x.overlayer.element.childElementCount===1),'fixed page annotations drawn')
    r.setAttribute('max-column-count','1');await wait(100)
    console.assert(r.getContents().length===1 && r.getContents({onlyVisible:false}).length===2,'visible and hidden pages distinguished')
    for(const a of ann) await view.deleteAnnotation(a)
    console.assert(r.getContents({onlyVisible:false}).every(x=>x.overlayer.element.childElementCount===0),'annotations removed on hidden and visible pages')
    r.setAttribute('max-column-count','2');await wait(100)
    console.assert(r.getContents().length===2,'two page view restored')
    fixture.rendition.spread='none';await r.respread()
    console.assert(r.index===1 && r.getContents().length===1 && r.getRenderDetails().centerWidth>0,'respread preserves section in center')
    fixture.rendition.spread='both';await r.respread()
    console.assert(r.index===1 && r.getContents().length===2,'respread back to spread preserves section')
    const old=fixture.sections[1].load;fixture.sections[1].load=()=>{throw new Error('test failed respread')}
    fixture.rendition.spread='none';await r.respread()
    console.assert(r.index===1 && r.getContents().length===2,'failed respread preserves displayed pages')
    fixture.sections[1].load=old
    fixture.rendition.spread='both'
    await r.goTo({index:2})
    await r.nextSection()
    console.assert(r.index===3,'narration goes to next real source page')
    // A slow prior spread must not replace a later visible navigation.
    const original=fixture.sections[0].load
    let release
    fixture.sections[0].load=()=>new Promise(resolve=>{release=()=>resolve(urls[0])})
    const slow=r.goTo({index:0})
    await wait(20)
    await r.goTo({index:4})
    release();await slow;await wait(60)
    console.assert(r.index===4 && r.getContents().some(x=>x.index===4)
        && !r.getContents().some(x=>x.index===0),'late source load cannot overwrite latest spread')
    fixture.sections[0].load=original
    fixture.dir='rtl';await r.respread()
    await r.goTo({index:1})
    console.assert(r.index===1 && r.getContents().map(x=>x.index).join(',')==='1,2',
        'RTL returns contents in reading order')

} finally {view.close();view.remove();urls.forEach(URL.revokeObjectURL)}
