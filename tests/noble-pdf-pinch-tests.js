import '../view.js'
import {makePDF} from '../pdf.js'
const wait=ms=>new Promise(r=>setTimeout(r,ms))
let pass=0,fail=0
const check=(v,label,detail)=>{if(v){pass++;console.log('PINCH_PASS '+label)}else{fail++;console.error('PINCH_FAIL '+label+': '+JSON.stringify(detail))}}
const content='BT /F1 14 Tf 50 700 Td (Small vector letters remain legible.) Tj ET\n'
const objs=['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Kids [3 0 R] /Count 1 >>','<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>',`<< /Length ${content.length} >>\nstream\n${content}endstream`,'<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>']
let data='%PDF-1.4\n';const offsets=[]
for(const [i,obj] of objs.entries()){offsets.push(data.length);data+=`${i+1} 0 obj\n${obj}\nendobj\n`}
const x=data.length;data+=`xref\n0 ${objs.length+1}\n0000000000 65535 f \n${offsets.map(o=>String(o).padStart(10,'0')+' 00000 n \n').join('')}trailer\n<< /Size ${objs.length+1} /Root 1 0 R >>\nstartxref\n${x}\n%%EOF\n`
const pdf=await makePDF(new File([data],'pinch.pdf',{type:'application/pdf'}))
let scale=1
Object.defineProperty(globalThis.visualViewport,'scale',{configurable:true,get:()=>scale})
const pinch=x=>{scale=x;globalThis.visualViewport.dispatchEvent(new Event('resize'))}
let calls=0
const load=pdf.sections[0].load
pdf.sections[0].load=async()=>{const result=await load();return {...result,onZoom:params=>{calls++;return result.onZoom(params)}}}
const view=document.body.appendChild(document.createElement('foliate-view'))
view.style.cssText='display:block;width:700px;height:680px'
await view.open(pdf);view.renderer.setAttribute('zoom','1');await view.goTo(0);await wait(700)
const doc=view.renderer.getContents()[0].doc
const m=()=>{
 const canvas=doc.querySelector('#canvas canvas'),span=doc.querySelector('.textLayer span')
 const r=doc.createRange();r.selectNodeContents(span)
 const f=canvas.getBoundingClientRect()
 return {width:canvas.width,height:canvas.height,cssW:f.width,cssH:f.height,range:r.getBoundingClientRect().width,text:r.toString()}
}
const near=(x,y,n=1.5)=>Math.abs(x-y)<=n
const a=m();console.log('PINCH_BASE '+JSON.stringify(a))
const compare=(b,boost,label)=>{
 check(near(b.width,a.width*boost,2)&&near(b.height,a.height*boost,2),label+' raster density',b)
 check(near(b.cssW,a.cssW)&&near(b.cssH,a.cssH)&&near(b.range,a.range)&&b.text===a.text,label+' geometry/text stable',b)
}
pinch(2);await wait(850);compare(m(),2,'pinch two')
const beforeBurst=calls;pinch(3);pinch(2.5);pinch(1.5);await wait(850);compare(m(),1.5,'rapid final scale');check(calls===beforeBurst+1,'rapid pinch burst triggers one raster request',calls-beforeBurst)
pinch(1);await wait(850);compare(m(),1,'return normal')
pinch(20);await wait(1000);let cap=m();check(cap.width*cap.height<=16777216&&cap.width<=8192&&cap.height<=8192&&cap.width>a.width,'extreme boost bounded',cap)
check(near(cap.cssW,a.cssW)&&near(cap.cssH,a.cssH)&&near(cap.range,a.range),'cap geometry stable',cap)
pinch(1);await wait(850);compare(m(),1,'normal after cap')
view.renderer.setAttribute('zoom','0.73');await wait(650)
const fraction=m();pinch(2);await wait(650);const boosted=m()
check(near(boosted.width,fraction.width*2,2)&&near(boosted.height,fraction.height*2,2),'fractional layout pinch density',boosted)
check(near(fraction.cssW,boosted.cssW)&&near(fraction.cssH,boosted.cssH)&&near(fraction.range,boosted.range)&&fraction.text===boosted.text,'fractional layout geometry remains stable',boosted)
pinch(1);await wait(850);view.renderer.setAttribute('zoom','8');await wait(1000)
const large=m();check(large.width*large.height<=16777216&&large.width<=8192&&large.height<=8192,'large native PDF base raster bounded',large)
check(large.cssW>large.width&&large.cssH>large.height&&large.range>fraction.range&&large.text===fraction.text,'large zoom retains logical layer and readable text while capping raster',large)
view.renderer.setAttribute('zoom','0.73');await wait(650);{const restored=m();check(near(restored.width,fraction.width,2)&&near(restored.height,fraction.height,2)&&near(restored.cssW,fraction.cssW)&&near(restored.range,fraction.range),'normal fractional zoom restored after base cap',restored)}
pinch(3);view.close();view.remove();const afterClose=calls
pinch(2);await wait(400);check(calls===afterClose,'queued pinch cancelled and listener disconnected on close',calls-afterClose)
console.log('PINCH_COMPLETE '+pass+' '+fail)
