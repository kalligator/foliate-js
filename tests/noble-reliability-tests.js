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
        '<< /Type /Outlines /First 6 0 R /Last 10 0 R /Count 5 >>',
        '<< /Title (Missing) /Parent 5 0 R /Next 7 0 R /First 11 0 R /Last 11 0 R /Count 1 >>',
        '<< /Title (Missing named) /Parent 5 0 R /Prev 6 0 R /Next 8 0 R /Dest (NotPresent) >>',
        '<< /Title (Invalid reference) /Parent 5 0 R /Prev 7 0 R /Next 9 0 R /Dest [99 0 R /Fit] >>',
        '<< /Title (Numeric) /Parent 5 0 R /Prev 8 0 R /Next 10 0 R /Dest [0 /Fit] >>',
        '<< /Title (Valid) /Parent 5 0 R /Prev 9 0 R /Dest [3 0 R /Fit] >>',
        '<< /Title (Child) /Parent 6 0 R /Dest [3 0 R /Fit] >>',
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
        assert(book.toc.length===5&&book.toc.slice(0,3).every(x=>x.href===null),'null, absent named and invalid page outline rows are non-actionable')
        assert((await book.splitTOCHref('null'))===null,'null destination not guarded')
        assert((await book.resolveHref('null'))===null,'null link not guarded')
        assert((await book.resolveHref(JSON.stringify('NotPresent')))===null,'missing named destination not guarded')
        assert((await book.splitTOCHref(JSON.stringify([{num:99,gen:0},{name:'Fit'}])))===null,'invalid page reference not guarded')
        assert((await book.resolveHref(book.toc[3].href))?.index===0,'numeric destination did not resolve')
        assert((await book.resolveHref(book.toc[4].href))?.index===0,'valid page reference did not resolve')
        assert((await book.resolveHref(book.toc[0].subitems[0].href))?.index===0,'valid child of non-actionable parent retained')
        assert((await book.resolveHref('not JSON'))===null,'malformed destination link did not fail closed')
        const view=document.body.appendChild(document.createElement('foliate-view'))
        await view.open(book);view.remove()
    } finally {book.destroy()}
})
await test('uppercase comic extensions', async()=>{
    const {makeComicBook}=await import('../comic-book.js')
    const book=makeComicBook({entries:[{filename:'001.JPG'},{filename:'002.Png'},{filename:'note.txt'}],loadBlob:async()=>new Blob(),getSize:()=>3},{name:'case.cbz'})
    assert(book.sections.length===2 && book.sections[0].id==='001.JPG' && book.sections[1].id==='002.Png','case-sensitive comic names')
})
const spineBook = async (fixed = false) => {
    const { EPUB } = await import('../epub.js')
    const files = {
        'META-INF/container.xml': '<container xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="package.opf" media-type="application/oebps-package+xml"/></rootfiles></container>',
        'package.opf': `<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="id"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="id">urn:synthetic:spine</dc:identifier><dc:title>Spine test</dc:title><dc:language>en</dc:language>${fixed ? '<meta property="rendition:layout">pre-paginated</meta><meta property="rendition:spread">none</meta>' : ''}</metadata><manifest><item id="a" href="a.xhtml" media-type="application/xhtml+xml"/><item id="svg" href="picture.svg" media-type="image/svg+xml"/><item id="xml" href="bad.xml" media-type="application/x-dtbook+xml"/><item id="b" href="b.xhtml" media-type="application/xhtml+xml"/></manifest><spine><itemref idref="a"/><itemref idref="svg"/><itemref idref="xml"/><itemref idref="b"/></spine></package>`,
        'a.xhtml': '<html xmlns="http://www.w3.org/1999/xhtml"><head><meta name="viewport" content="width=500,height=700"/></head><body><p>First</p><img src="picture.svg" alt="same asset"/></body></html>',
        'picture.svg': '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100" viewBox="0 0 100 100"><a href="b.xhtml"><rect id="square" width="100" height="100" fill="green"/></a><text x="10" y="20">SVG text</text></svg>',
        'bad.xml': '<dtbook>Unsupported content</dtbook>',
        'b.xhtml': '<html xmlns="http://www.w3.org/1999/xhtml"><head><meta name="viewport" content="width=500,height=700"/></head><body><p>Last</p></body></html>',
    }
    return new EPUB({
        loadText: path => files[path],
        loadBlob: path => new Blob([files[path]]),
        getSize: path => files[path]?.length ?? 0,
    }).init()
}
await test('standalone reflow SVG and unsupported spine stay navigable', async () => {
    const book = await spineBook()
    const view = document.body.appendChild(document.createElement('foliate-view'))
    view.style.cssText = 'display:block;width:700px;height:500px'
    const bounded = p => Promise.race([p, wait(2000).then(() => { throw new Error('section navigation stalled') })])
    try {
        await view.open(book)
        await bounded(view.goTo(0))
        const image = view.renderer.getContents()[0].doc.querySelector('img')
        const imageDoc = new DOMParser().parseFromString(await (await fetch(image.src)).text(), 'image/svg+xml')
        assert(imageDoc.documentElement.localName === 'svg', 'image resource was incorrectly wrapped')
        await bounded(view.goTo(1))
        const contents = () => view.renderer.getContents()[0]
        const doc = contents().doc
        assert(contents().index === 1 && doc.body && doc.querySelector('#square').getBoundingClientRect().width > 0, 'standalone SVG missing')
        assert(doc.querySelector('a').getAttribute('href') === 'b.xhtml', 'SVG link changed')
        assert((await book.sections[1].createDocument()).querySelector('body svg #square'), 'search document structure differs')
        await bounded(view.goTo(2))
        assert(contents().index === 1 && contents().doc === doc, 'unsupported document replaced valid view')
        await bounded(view.renderer.nextSection())
        assert(contents().index === 3 && contents().doc.body.textContent.includes('Last'), 'could not proceed past unsupported spine item')
        await bounded(view.renderer.prevSection())
        assert(contents().index === 1 && contents().doc.querySelector('#square'), 'SVG reload failed')
        await bounded(view.goTo(0))
        assert(contents().doc.querySelector('img').getBoundingClientRect().width > 0, 'asset reload failed')
    } finally { view.close(); view.remove(); book.destroy() }
})
await test('fixed-layout standalone SVG retains its viewport root', async () => {
    const book = await spineBook(true)
    try {
        const url = await book.sections[1].load()
        const doc = new DOMParser().parseFromString(await (await fetch(url)).text(), 'image/svg+xml')
        assert(doc.documentElement.localName === 'svg' && doc.documentElement.getAttribute('viewBox') === '0 0 100 100', 'fixed layout SVG was changed')
        book.sections[1].unload()
    } finally { book.destroy() }
})
urls.forEach(URL.revokeObjectURL)
await import('./noble-navigation-race-tests.js')
await import('./noble-background-privacy-tests.js')
await import('./noble-quirks-sizing-tests.js')
console.log('RELIABILITY_COMPLETE')
await import('./noble-cfi-restore-tests.js')
await import('./noble-search-context-tests.js')
await import('./noble-fixed-progress-tests.js')
await import('./noble-layout-styles-tests.js')
await import('./noble-pdf-spacing-tests.js')
await import('./noble-section-csp-tests.js')
await import('./noble-unlisted-image-tests.js')
