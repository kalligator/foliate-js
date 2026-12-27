import '../view.js'
import {makePDF} from '../pdf.js'
const wait=ms=>new Promise(r=>setTimeout(r,ms))
let pass=0,fail=0
const check=(v,label,detail)=>{if(v){pass++;console.log('PDF_SEARCH_PASS '+label)}else{fail++;console.error('PDF_SEARCH_FAIL '+label+': '+JSON.stringify(detail))}}
const streams=[
 'BT /F1 24 Tf 50 700 Td (Blue lamp beside the sea) Tj 0 -45 Td (SECOND LINE green valley) Tj ET\n',
 'BT /F1 24 Tf 50 700 Td (Another lamp beside the hill) Tj 0 -45 Td (ALPHABET orange lantern) Tj ET\n',
 'q 0.1 0.5 0.6 rg 50 50 500 690 re f Q\n',
 'BT /F1 24 Tf 50 700 Td (The LAMP glows) Tj 0 -45 Td (Final quiet page) Tj ET\n',
]
const objs=['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Kids [3 0 R 5 0 R 7 0 R 9 0 R] /Count 4 >>']
for(const [i,s] of streams.entries()){
 objs.push('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 11 0 R >> >> /Contents '+(4+i*2)+' 0 R >>')
 objs.push('<< /Length '+s.length+' >>\nstream\n'+s+'endstream')
}
objs.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>')
let data='%PDF-1.4\n';const offsets=[]
for(const [i,obj] of objs.entries()){offsets.push(data.length);data+=`${i+1} 0 obj\n${obj}\nendobj\n`}
const x=data.length;data+='xref\n0 '+(objs.length+1)+'\n0000000000 65535 f \n'+offsets.map(o=>String(o).padStart(10,'0')+' 00000 n \n').join('')+'trailer\n<< /Size '+(objs.length+1)+' /Root 1 0 R >>\nstartxref\n'+x+'\n%%EOF\n'
const pdf=await makePDF(new File([data],'search-fixture.pdf',{type:'application/pdf'}))
const view=document.body.appendChild(document.createElement('foliate-view'))
view.style.cssText='display:block;width:1000px;height:720px'
await view.open(pdf);await view.goTo(0);await wait(300)
const search=async opts=>{
 const rows=[];try{for await(const r of view.search(opts))rows.push(r)}catch(e){rows.push({error:String(e)})}
 console.log('PDF_SEARCH_RESULT '+JSON.stringify({opts,rows}))
 return rows
}
const all=await search({query:'lamp',matchCase:false})
const matches=all.flatMap(x=>x?.subitems??[])
check(all.filter(x=>x?.subitems).map(x=>x.label).join(',')==='1,2,4','untitled PDF results include absolute page numbers')
check([...document.querySelectorAll('.hiddenCanvasElement')].every(c=>getComputedStyle(c).display==='none'),'search measurement canvases remain hidden')
check(matches.length===3,'whole PDF case-insensitive matches',matches)
check(all.filter(x=>x?.progress).length===4&&all.at(-1)==='done','progress including textless page and completion',all)
const exact=await search({query:'lamp',matchCase:true})
check(exact.flatMap(x=>x?.subitems??[]).length===2,'case sensitive exact two',exact)
const current=await search({query:'SECOND LINE',index:0})
const result=current.find(x=>x?.cfi)
check(!!result,'current page search',current)
const empty=await search({query:'lamp',index:2})
check(empty.length===1&&empty[0]==='done','textless (non-OCR) page handled',empty)
const none=await search({query:'ZZZ not present'})
check(none.flatMap(x=>x?.subitems??[]).length===0&&none.at(-1)==='done','absent query',none)
for(const i of [0,1,2]){
 const r=matches[i]
 if(!r){for(const what of ['result CFI','nonempty selection','zoomed CFI'])check(false,what+' absent '+i);continue}
 try {
  const resolved=view.resolveCFI(r.cfi)
  await view.goTo(r.cfi);await wait(350)
  const c=view.renderer.getContents().find(x=>x.index===resolved.index)
  const range=resolved.anchor(c.doc)
  check(resolved.index===[0,1,3][i]&&range.toString().toLowerCase()==='lamp','result CFI matches visible PDF text '+i,{index:resolved.index,text:range.toString()})
  check(range.getBoundingClientRect().width>0,'nonempty visible selection '+i,range.getBoundingClientRect().width)
  view.renderer.setAttribute('zoom','1.25')
  await wait(400)
  const after=view.renderer.getContents().find(x=>x.index===resolved.index)
  const zoomed=resolved.anchor(after.doc)
  check(zoomed.toString().toLowerCase()==='lamp' && zoomed.getBoundingClientRect().width>0,'CFI survives PDF zoom '+i)
  view.renderer.setAttribute('zoom','fit-page')
  await wait(300)
 } catch(e){check(false,'result navigation '+i,e.stack);check(false,'result range '+i,e.stack);check(false,'result zoom '+i,e.stack)}
}
view.close();view.remove()
console.log('PDF_SEARCH_COMPLETE '+pass+' '+fail)
