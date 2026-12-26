import '../fixed-layout.js'
import '../view.js'
import { TTS } from '../tts.js'
import { textWalker } from '../text-walker.js'
import { makePDF } from '../pdf.js'
const wait = ms => new Promise(resolve => setTimeout(resolve,ms))
for (const lang of ['', 'not_a_valid_tag']) {
 const doc=new DOMParser().parseFromString(`<html xmlns="http://www.w3.org/1999/xhtml"${lang?` lang="${lang}"`:''}><body><p>Language neutral reading.</p></body></html>`,'application/xhtml+xml')
 let ok=false;try {ok=new TTS(doc,textWalker,()=>{},'word').start().includes('Language')}catch(e){console.log('Language exception',e.message)}
 console.assert(ok,'TTS accepts missing or invalid document language '+lang)
}
const urls=[0,1,2].map(n=>URL.createObjectURL(new Blob([`<html><head><meta name="viewport" content="width=600,height=800"></head><body><p>Fixed fixture ${n}</p></body></html>`],{type:'text/html'})))
const host=document.createElement('div');host.style.cssText='width:1000px;height:720px;transform-origin:top left';document.body.append(host)
const f=document.createElement('foliate-fxl');f.style.cssText='width:1000px;height:720px';host.append(f)
try {
 f.open({dir:'ltr',rendition:{layout:'pre-paginated',spread:'both'},sections:urls.map(url=>({load:()=>url}))});await f.goTo({index:1});await wait(100)
 f.setAttribute('zoom','fit-page');await wait(100)
 const shown=()=>f.getContents().filter(x=>x.doc?.body?.textContent?.includes('Fixed fixture')&&x.doc.defaultView.frameElement.parentElement.style.display!=='none')
 console.assert(shown().length===2,'double spread initially has two visible pages');const before=shown()[0]?.doc?.defaultView.frameElement.parentElement.style.width
 host.style.transform='scale(1.5)';f.setAttribute('zoom','fit-width');f.setAttribute('zoom','fit-page');await wait(120)
 const after=shown()[0]?.doc?.defaultView.frameElement.parentElement.style.width;console.assert(before===after,'scaled ancestor does not alter fit-page width')
 host.style.transform='none';f.setAttribute('max-column-count','1');await wait(120);console.assert(shown().length===1,'single column mode shows one fixed page');console.assert(shown()[0]?.index===1,'visible fixed section retains real index');await f.nextSection();console.assert(f.index===2&&shown()[0]?.index===2,'single column advances one page');await f.goTo({index:1});console.assert(f.index===1&&shown()[0]?.index===1,'same-spread navigation updates the visible page and current index');f.setAttribute('max-column-count','2');await wait(80);console.assert(shown().length===2,'return to two columns restores spread');await f.nextSection();console.assert(f.index===2&&shown().length===2,'narration advances each source page even in a two-page spread')
} finally {f.destroy();host.remove();urls.forEach(URL.revokeObjectURL)}
// Actual fixed-layout TTS when its renderer has no scrollToAnchor.
const v=document.createElement('foliate-view');v.style.cssText='width:480px;height:400px';document.body.append(v)
const fsrc=URL.createObjectURL(new Blob(['<html><head><meta name="viewport" content="width=600,height=800"></head><body><p>Actual fixed reading.</p></body></html>'],{type:'text/html'}))
try {await v.open({metadata:{language:'en'},rendition:{layout:'pre-paginated',spread:'none'},dir:'ltr',sections:[{load:()=>fsrc}]});await v.goTo(0);await v.initTTS();const ssml=v.tts.start();const mark=ssml.match(/<mark name="([^"]+)"/)?.[1];let ok=false;try{await v.tts.setMark(mark);ok=true}catch(e){console.log('fixed mark exception',e.message)}console.assert(ok,'fixed layout word mark does not throw without scrollToAnchor')} finally {v.close();v.remove();URL.revokeObjectURL(fsrc)}
// Render the actual PDF twice, checking duplicate text/annotation layer content.
const content='BT /F1 18 Tf 50 700 Td (Synthetic Foliate PDF) Tj ET\n'
const objs=['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Kids [3 0 R] /Count 1 >>','<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R /Annots [6 0 R] >>',`<< /Length ${content.length} >>\nstream\n${content}endstream`,'<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>','<< /Type /Annot /Subtype /Link /Rect [45 690 250 720] /A << /S /URI /URI (https://example.invalid/) >> >>']
let data='%PDF-1.4\n';const offsets=[];for(const [i,obj] of objs.entries()){offsets.push(data.length);data+=`${i+1} 0 obj\n${obj}\nendobj\n`}const x=data.length;data+=`xref\n0 ${objs.length+1}\n0000000000 65535 f \n${offsets.map(o=>String(o).padStart(10,'0')+' 00000 n \n').join('')}trailer\n<< /Size ${objs.length+1} /Root 1 0 R >>\nstartxref\n${x}\n%%EOF\n`
const pdf=await makePDF(new File([data],'native-fixture.pdf',{type:'application/pdf'}));const sec=await pdf.sections[0].load();const frame=document.createElement('iframe');document.body.append(frame);frame.src=sec.src;await new Promise(r=>frame.onload=r)
try {const doc=frame.contentDocument;await sec.onZoom({doc,scale:1});const count=()=>[doc.querySelectorAll('.textLayer span').length,doc.querySelectorAll('.endOfContent').length,doc.querySelectorAll('.annotationLayer a').length];const initial=count();console.assert(initial[0]>0&&initial[1]===1&&initial[2]>0,'actual PDF text and link annotation rendered');await sec.onZoom({doc,scale:1.3});const next=count();console.assert(initial.join()===next.join(),'PDF rerender does not duplicate text or annotations');await Promise.all([sec.onZoom({doc,scale:1.5}),sec.onZoom({doc,scale:1.2})]);console.assert(initial.join()===count().join(),'overlapping PDF zoom preserves layer cardinality')}finally{frame.remove()}
