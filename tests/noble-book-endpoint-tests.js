import '../view.js'
let pass=0,fail=0
const check=(v,label,detail)=>{if(v){pass++;console.log('BOOK_BOUNDARY_PASS '+label)}else{fail++;console.error('BOOK_BOUNDARY_FAIL '+label+' '+JSON.stringify(detail))}}
const wait=ms=>new Promise(r=>setTimeout(r,ms))
const urls=Array.from({length:5},(_,i)=>URL.createObjectURL(new Blob([`<!doctype html><html><body><h1>Original section ${i}</h1>${'<p>Reading boundaries preserve complete visible pages. '.concat('A light shines beside a quiet sea. '.repeat(20),'</p>').repeat(30)}</body></html>`],{type:'text/html'})))
const v=document.body.appendChild(document.createElement('foliate-view'));v.style.cssText='display:block;width:700px;height:500px'
try{
 const sections=urls.map((url,i)=>({id:i,size:1,load:()=>url,linear:i===0||i===4?'no':'yes',unsupported:i===3}))
 await v.open({sections});const r=v.renderer;r.setAttribute('max-column-count','1');r.setAttribute('animation-duration','0')
 await v.goTo(2);await v.goToBookBoundary(false);await wait(100)
 check(r.getContents()[0]?.index===1&&r.atStart,'skip non-linear leading section')
 await v.goToBookBoundary(true);await wait(100)
 check(r.getContents()[0]?.index===2&&r.atEnd&&r.page===r.pages-2,'skip unsupported/non-linear trailing sections and reach final page')
 r.setAttribute('flow','scrolled');await wait(150);await v.goToBookBoundary(false);await wait(100)
 check(r.getContents()[0]?.index===1&&r.start<3,'scroll start')
 await v.goToBookBoundary(true);await wait(100)
 check(r.getContents()[0]?.index===2&&r.viewSize-r.end<3,'scroll end')
 const cfi=v.lastLocation?.cfi;await v.goToBookBoundary(true);await wait(100)
 check(v.lastLocation?.cfi===cfi,'repeated end remains stable')
}finally{v.close();v.remove();urls.forEach(URL.revokeObjectURL)}
console.log(`BOOK_BOUNDARY_COMPLETE ${pass} ${fail}`)
