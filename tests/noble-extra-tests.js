import '../view.js'
import '../paginator.js'
const delay = ms => new Promise(resolve => setTimeout(resolve, ms))
// Actual scroll-mode boundary turns previously pass an undefined section index
// into #goTo. A failed turn must not permanently lock navigation.
const urls = ['one','two'].map(text => URL.createObjectURL(new Blob([`<html><body>${text}</body></html>`],{type:'text/html'})))
const p = document.createElement('foliate-paginator'); p.style.cssText='width:480px;height:360px'; p.setAttribute('flow','scrolled'); document.body.append(p)
try {
 p.open({dir:'ltr', sections:urls.map(url=>({load:()=>url}))})
 await p.goTo({index:0}); await delay(50)
 let r=true; try { await p.prev() } catch { r=false }
 console.assert(r,'first section previous does not reject')
 await p.goTo({index:1}); console.assert(p.getContents()[0]?.index===1,'first boundary preserves navigation')
 r=true; try { await p.next() } catch {r=false}
 console.assert(r,'last section next does not reject')
 await p.goTo({index:0}); console.assert(p.getContents()[0]?.index===0,'last boundary preserves navigation')
} finally {p.destroy();p.remove();urls.forEach(URL.revokeObjectURL)}
// Exercise actual View's media-overlay listener with synthetic section documents.
const v=document.createElement('foliate-view'); document.body.append(v)
const emitter=new EventTarget(); const parse=()=>new DOMParser().parseFromString('<html><body><span id="target">fixture</span></body></html>','text/html')
try {
 await v.open({metadata:{language:'en'},dir:'ltr',sections:[{load:()=>null,mediaOverlay:true}],media:{activeClass:'active'},getMediaOverlay:()=>emitter,resolveHref:href=>({index:Number(href),anchor:doc=>doc.getElementById('target')})})
 const a={index:0,doc:parse()},b={index:1,doc:parse()};v.renderer.getContents=()=>[a,b];v.renderer.goTo=async()=>{}
 emitter.dispatchEvent(new CustomEvent('highlight',{detail:{text:'0'}}));await delay(60)
 console.assert(a.doc.getElementById('target').classList.contains('active'),'section zero is highlighted');console.assert(a.index===0&&b.index===1,'section indexes are not mutated')
 emitter.dispatchEvent(new CustomEvent('unhighlight'));await delay(10)
 emitter.dispatchEvent(new CustomEvent('highlight',{detail:{text:'1'}}));await delay(60)
 console.assert(b.doc.getElementById('target').classList.contains('active'),'second section is highlighted');console.assert(a.index===0&&b.index===1,'second highlight does not mutate indexes')
 emitter.dispatchEvent(new CustomEvent('unhighlight'));await delay(10)
 // A section that failed to load must not throw or mutate either index.
 emitter.dispatchEvent(new CustomEvent('highlight',{detail:{text:'2'}}));await delay(60)
 console.assert(a.index===0&&b.index===1,'missing document does not mutate indexes')
} finally {v.renderer.destroy=()=>{};v.close();v.remove()}

// Exercise the actual click path, not only resource rewriting. External test
// handlers cancel the event so this fixture can never launch a real URL.
const { EPUB } = await import('../epub.js')
const { svgLinksFiles } = await import('./epub-svg-links-tests.js')
const book = await new EPUB({loadText:path=>svgLinksFiles[path],loadBlob:path=>new Blob([svgLinksFiles[path]]),getSize:path=>svgLinksFiles[path]?.length ?? 0}).init()
const svgView=document.createElement('foliate-view'); svgView.style.cssText='width:480px;height:400px';document.body.append(svgView)
try {
 await svgView.open(book); await svgView.goTo(0); await delay(50)
 let external, internal
 svgView.addEventListener('external-link',e=>{external=e.detail.href;e.preventDefault()})
 svgView.addEventListener('link',e=>{internal=e.detail.href})
 let doc=svgView.renderer.getContents()[0]?.doc
 doc.addEventListener('click',e=>e.preventDefault(),{capture:true})
 const click=id=>doc.getElementById(id).dispatchEvent(new doc.defaultView.MouseEvent('click',{bubbles:true,cancelable:true}))
 click('external-target'); await delay(100)
 console.assert(external==='https://example.invalid/reference','SVG XLink external event preserves URL')
 click('both-target'); for(let i=0;i<30&&svgView.renderer.getContents()[0]?.index!==1;i++)await delay(30)
 console.assert(internal?.endsWith('two.xhtml#target'),'ordinary href wins over XLink')
 console.assert(svgView.renderer.getContents()[0]?.index===1,'SVG internal anchor navigates to second chapter')
} finally {svgView.close();svgView.remove()}
