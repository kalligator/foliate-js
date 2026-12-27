import { makePDF } from '../pdf.js'
let pass=0,fail=0
const check=(v,label,detail)=>{if(v){pass++;console.log('PDF_SPACING_PASS '+label)}else{fail++;console.error('PDF_SPACING_FAIL '+label+': '+JSON.stringify(detail))}}
const content='BT /F1 24 Tf 50 700 Td (The lamp shines beside the sea) Tj ET\n'
const objs=['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Kids [3 0 R] /Count 1 >>','<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>',`<< /Length ${content.length} >>\nstream\n${content}endstream`,'<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>']
let data='%PDF-1.4\n';const offsets=[]
for(const [i,obj] of objs.entries()){offsets.push(data.length);data+=`${i+1} 0 obj\n${obj}\nendobj\n`}
const x=data.length;data+=`xref\n0 ${objs.length+1}\n0000000000 65535 f \n${offsets.map(o=>String(o).padStart(10,'0')+' 00000 n \n').join('')}trailer\n<< /Size ${objs.length+1} /Root 1 0 R >>\nstartxref\n${x}\n%%EOF\n`
const pdf=await makePDF(new File([data],'spacing-fixture.pdf',{type:'application/pdf'}))
const sec=await pdf.sections[0].load()
const wait=ms=>new Promise(r=>setTimeout(r,ms))
const neutral=v=>v==='normal'||v==='0px'
const results=[]
const run=async(hostSpacing,iframeSpacing)=>{
    globalThis.pdfjsLib.TextLayer.cleanup()
    document.body.style.letterSpacing=hostSpacing
    document.body.style.wordSpacing=hostSpacing
    const frame=document.createElement('iframe')
    frame.style.cssText='width:640px;height:820px'
    const loaded=new Promise(r=>frame.onload=r)
    frame.src=sec.src;document.body.append(frame);await loaded
    try{
        const doc=frame.contentDocument
        doc.body.style.letterSpacing=iframeSpacing
        doc.body.style.wordSpacing=iframeSpacing
        const values=[]
        for(const scale of [1,1.3,0.8]){
            await sec.onZoom({doc,scale});await wait(30)
            const layer=doc.querySelector('.textLayer')
            const span=Array.from(layer.querySelectorAll('span')).find(s=>s.textContent.includes('lamp'))
            const range=doc.createRange();range.selectNodeContents(span)
            const computed=doc.defaultView.getComputedStyle(span)
            const canvas=Array.from(document.querySelectorAll('.hiddenCanvasElement')).at(-1)
            const measurement=canvas&&getComputedStyle(canvas)
            const width=range.getBoundingClientRect().width
            values.push({scale,width,span:[computed.letterSpacing,computed.wordSpacing],canvas:[measurement?.letterSpacing,measurement?.wordSpacing],text:range.toString()})
        }
        return values
    }finally{frame.remove();document.body.style.letterSpacing='';document.body.style.wordSpacing=''}
}
try{
    const control=await run('normal','normal')
    console.log('PDF_SPACING_CONTROL '+JSON.stringify(control))
    for(const [host,iframe] of [['5px','normal'],['normal','5px'],['5px','5px']]){
        const rows=await run(host,iframe)
        for(const [i,row] of rows.entries()){
            const key=host+'/'+iframe+'/'+row.scale
            check(row.span.every(neutral),key+' neutral span',row)
            check(row.canvas.every(neutral),key+' neutral measurement canvas',row)
            check(row.text===control[i].text && Math.abs(row.width-control[i].width)<1,key+' selection bounds match unspaced control',{width:row.width,control:control[i].width})
        }
        results.push(rows)
    }
}finally{globalThis.pdfjsLib.TextLayer.cleanup();await pdf.destroy()}
console.log('PDF_SPACING_COMPLETE '+pass+' '+fail)
