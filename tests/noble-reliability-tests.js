// Original synthetic fixtures; no real books, links or user data.
import '../view.js'
import '../fixed-layout.js'
import { makePDF } from '../pdf.js'
const wait = ms => new Promise(resolve => setTimeout(resolve, ms))
const assert = (ok, message) => { if (!ok) throw new Error(message) }
const test = async (label, fn) => {
    try { await fn(); console.log('RELIABILITY_PASS ' + label) }
    catch (e) { console.error('RELIABILITY_FAIL ' + label + ': ' + e.message) }
}
const chapter = (i, body = '') => URL.createObjectURL(new Blob([
    '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=500,height=700"><p>Section ' + i + '</p>' + body,
], { type: 'text/html' }))
const urls = [0,1,2].map(i => chapter(i, '<p>' + 'word '.repeat(5000) + '</p>'))
await test('paginated failure keeps position and retry', async () => {
    const view = document.body.appendChild(document.createElement('foliate-view'))
    view.style.cssText = 'display:block;width:950px;height:720px'
    let fail = true
    try {
        await view.open({ sections: urls.map((url,i) => ({ id:i,size:1,load:async () => {
            if (i===1 && fail) { fail=false; throw new Error('synthetic load failure') }
            return url
        } })) })
        const r=view.renderer
        await r.goTo({index:0,anchor:()=>1}); await wait(300)
        const page=r.page
        await r.next(); await wait(300)
        assert(r.getContents()[0]?.index===0 && r.page===page,'lost page or section on rejected turn')
        await r.next(); await wait(300)
        assert(r.getContents()[0]?.index===1,'retry did not enter failed chapter')
    } finally { view.close?.(); view.remove() }
})
await test('fixed-layout failure keeps place and retry', async () => {
    const r=document.body.appendChild(document.createElement('foliate-fxl'))
    r.style.cssText='display:flex;width:950px;height:720px'
    let fail=true
    const frames=[0,1,2].map(i=>chapter(i))
    try {
        r.open({rendition:{spread:'none',viewport:{width:500,height:700}},sections:frames.map((url,i)=>({load:async()=>{
            if(i===1 && fail){fail=false;throw new Error('synthetic spread failure')}
            return url
        }}))})
        await r.goTo({index:0}); await wait(200)
        try { await r.next() } catch {}
        assert(r.index===0,'index moved while old spread remained')
        await r.next(); await wait(200)
        assert(r.index===1 && r.getContents()[0].doc.body.textContent.includes('Section 1'),'retry did not restore intended spread')
    } finally { r.destroy();r.remove();frames.forEach(URL.revokeObjectURL) }
})
await test('missing landmark type and original external link query',async()=>{
    const view=document.body.appendChild(document.createElement('foliate-view'))
    view.style.cssText='display:block;width:950px;height:720px'
    const target='https://invalid.invalid/example?first=1&second=2#section'
    const url=chapter(1,'<a href="'+target.replaceAll('&','&amp;')+'">Link</a>')
    try {
        const sections=[{id:0,size:1,load:()=>urls[0]},{id:1,size:1,load:()=>url,resolveHref:()=>target.split('?')[0]}]
        await view.open({sections,landmarks:[{href:'bad'},{type:['bodymatter'],href:'good'}],resolveHref:()=>({index:1}),isExternal:x=>x.startsWith('https:')})
        await view.goToTextStart();await wait(250)
        assert(view.renderer.getContents()[0]?.index===1,'missing type prevented navigation')
        let emitted
        view.addEventListener('external-link',e=>{emitted=e.detail.href;e.preventDefault()},{once:true})
        view.renderer.getContents()[0].doc.querySelector('a').click()
        await wait(100)
        assert(emitted===target,'lost external-link query or href property')
    } finally {view.close?.();view.remove();URL.revokeObjectURL(url)}
})
const pdfFixture=()=>{
    const objects=[
        '<< /Type /Catalog /Pages 2 0 R /Outlines 5 0 R >>',
        '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
        '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 400] /Contents 4 0 R >>',
        '<< /Length 0 >>\nstream\n\nendstream',
        '<< /Type /Outlines /First 6 0 R /Last 7 0 R /Count 2 >>',
        '<< /Title (Missing) /Parent 5 0 R /Next 7 0 R >>',
        '<< /Title (Valid) /Parent 5 0 R /Prev 6 0 R /Dest [3 0 R /Fit] >>',
    ]
    let pdf='%PDF-1.4\n';const offsets=[0]
    for(const [i,obj] of objects.entries()){offsets.push(pdf.length);pdf+=(i+1)+' 0 obj\n'+obj+'\nendobj\n'}
    const xref=pdf.length
    pdf+='xref\n0 '+offsets.length+'\n0000000000 65535 f \n'+offsets.slice(1).map(x=>String(x).padStart(10,'0')+' 00000 n \n').join('')+'trailer\n<< /Size '+offsets.length+' /Root 1 0 R >>\nstartxref\n'+xref+'\n%%EOF\n'
    return new File([pdf],'fixture.pdf',{type:'application/pdf'})
}
await test('PDF outline with missing and valid destinations',async()=>{
    const book=await makePDF(pdfFixture())
    try {
        assert(book.toc.some(x=>x.href==='null'),'fixture lacks null outline')
        assert((await book.splitTOCHref('null'))===null,'null destination not guarded')
        assert((await book.resolveHref('null'))===null,'null link not guarded')
        const view=document.body.appendChild(document.createElement('foliate-view'))
        await view.open(book);view.remove()
    } finally {book.destroy()}
})
await test('uppercase comic extensions', async()=>{
    const {makeComicBook}=await import('../comic-book.js')
    const book=makeComicBook({entries:[{filename:'001.JPG'},{filename:'002.Png'},{filename:'note.txt'}],loadBlob:async()=>new Blob(),getSize:()=>3},{name:'case.cbz'})
    assert(book.sections.length===2 && book.sections[0].id==='001.JPG' && book.sections[1].id==='002.Png','case-sensitive comic names')
})
urls.forEach(URL.revokeObjectURL)
console.log('RELIABILITY_COMPLETE')
