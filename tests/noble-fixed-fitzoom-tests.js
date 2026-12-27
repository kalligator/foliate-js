import '../fixed-layout.js'
const wait = ms => new Promise(resolve => setTimeout(resolve, ms))
const almost = (a,b) => Math.abs(a-b) < 1
const urls = [0,1].map(n=>URL.createObjectURL(new Blob([`<html><head><meta name="viewport" content="width=600,height=800"></head><body><p>Original fixed fit fixture ${n}</p></body></html>`],{type:'text/html'})))
const host=document.createElement('div');host.style.cssText='width:1000px;height:720px';document.body.append(host)
const f=document.createElement('foliate-fxl');f.style.cssText='width:100%;height:100%';host.append(f);f.setAttribute('max-column-count','1')
const geometry=()=>{const el=f.getContents()[0]?.doc?.defaultView.frameElement.parentElement,b=el?.getBoundingClientRect();return {w:b?.width,h:b?.height,hostW:f.clientWidth,hostH:f.clientHeight,scrollW:f.scrollWidth,scrollH:f.scrollHeight}}
try {
    f.open({dir:'ltr',rendition:{layout:'pre-paginated',spread:'none'},sections:urls.map(url=>({load:()=>url}))});await f.goTo({index:0});await wait(250)
    const fit=geometry();console.assert(almost(fit.h,fit.hostH),'default page is fitted')
    f.setAttribute('fit-zoom','1.5');await wait(120);const zoom=geometry();console.assert(almost(zoom.h,zoom.hostH*1.5),'fit multiplier increases content size');console.assert(zoom.scrollH>zoom.hostH,'enlarged fixed page can scroll')
    await f.goTo({index:1});await wait(180);console.assert(almost(geometry().h,geometry().hostH*1.5),'fit multiplier retained on page transition')
    host.style.height='600px';await wait(250);console.assert(almost(geometry().h,geometry().hostH*1.5),'fit multiplier retained on resize')
    f.setAttribute('zoom','1');await wait(120);const numeric=geometry();console.assert(almost(numeric.h,800),'explicit numeric scale is unchanged')
    f.setAttribute('fit-zoom','3');await wait(120);console.assert(almost(geometry().h,numeric.h),'numeric zoom ignores fit multiplier')
    f.setAttribute('zoom','fit-width');await wait(120);console.assert(almost(geometry().w,geometry().hostW*3),'fit-width uses relative multiplier')
    f.removeAttribute('fit-zoom');await wait(120);console.assert(almost(geometry().w,geometry().hostW),'remove multiplier restores fit-width')
    f.setAttribute('fit-zoom','invalid');await wait(120);console.assert(almost(geometry().w,geometry().hostW),'invalid multiplier falls back to one')
    f.setAttribute('zoom','fit-page');f.setAttribute('fit-zoom','99');await wait(120);console.assert(almost(geometry().h,geometry().hostH*4),'fit multiplier upper bound')
    f.setAttribute('fit-zoom','-10');await wait(120);console.assert(almost(geometry().h,geometry().hostH*.2),'fit multiplier lower bound')
} finally { f.destroy?.();host.remove();urls.forEach(URL.revokeObjectURL) }
