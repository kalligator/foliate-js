import '../view.js'
import { EPUB } from '../epub.js'
let pass=0,fail=0
const check=(v,label,detail)=>{if(v){pass++;console.log('SECTION_CSP_PASS '+label)}else{fail++;console.error('SECTION_CSP_FAIL '+label+': '+JSON.stringify(detail))}}
const wait=ms=>new Promise(r=>setTimeout(r,ms))
const body='<p id="sample" style="font-weight: bold">Original reading text</p><p id="event" onclick="this.setAttribute(\'data-fired\',\'yes\')">Event marker</p><a id="link" href="b.xhtml">Next section</a><img id="image" src="image.svg" alt="Packed image"/>'
const head='<title>Fixture</title><link rel="stylesheet" href="style.css"/><script>document.documentElement.setAttribute("data-inline","yes")</script><script src="marker.js"></script>'
const xhtml='<html xmlns="http://www.w3.org/1999/xhtml"><head>'+head+'</head><body>'+body+'</body></html>'
const headless='<html xmlns="http://www.w3.org/1999/xhtml"><body>'+head+body+'</body></html>'
const malformed='<!doctype html><html><head>'+head.replace('<link rel="stylesheet" href="style.css"/>','<link rel="stylesheet" href="style.css">')+'</head><body>'+body.replace('/>','>')+'<p>HTML fallback</body></html>'
const svg='<svg xmlns="http://www.w3.org/2000/svg" width="300" height="200"><script>document.documentElement.setAttribute("data-inline","yes")</script><rect id="event" width="20" height="30" fill="green" onclick="this.setAttribute(\'data-fired\',\'yes\')"/><text id="sample" x="30" y="50">Original reading text</text></svg>'
const build=async(type)=>{
    const files={
        'META-INF/container.xml':'<container xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="package.opf" media-type="application/oebps-package+xml"/></rootfiles></container>',
        'package.opf':`<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="id"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="id">synthetic-csp</dc:identifier><dc:title>Section CSP</dc:title><dc:language>en</dc:language></metadata><manifest><item id="a" href="a.${type==='svg'?'svg':'xhtml'}" media-type="${type==='svg'?'image/svg+xml':'application/xhtml+xml'}"/><item id="b" href="b.xhtml" media-type="application/xhtml+xml"/><item id="css" href="style.css" media-type="text/css"/><item id="img" href="image.svg" media-type="image/svg+xml"/><item id="js" href="marker.js" media-type="text/javascript"/></manifest><spine><itemref idref="a"/><itemref idref="b"/></spine></package>`,
        'a.xhtml':type==='fallback'?malformed:type==='headless'?headless:xhtml, 'a.svg':svg,
        'b.xhtml':'<html xmlns="http://www.w3.org/1999/xhtml"><head><title>Next</title></head><body><p>Second section</p></body></html>',
        'style.css':'#sample {color: rgb(12, 34, 56)}',
        'image.svg':'<svg xmlns="http://www.w3.org/2000/svg" width="40" height="30"><rect width="40" height="30" fill="blue"/></svg>',
        'marker.js':'document.documentElement.setAttribute("data-packed","yes")'
    }
    return new EPUB({loadText:path=>files[path],loadBlob:path=>new Blob([files[path]]),getSize:path=>files[path]?.length??0}).init()
}
for(const type of ['xhtml','fallback','headless','svg']){
    const b=await build(type)
    const v=document.body.appendChild(document.createElement('foliate-view'))
    v.style.cssText='display:block;width:700px;height:500px'
    try {
        await v.open(b);await v.goTo(0);await wait(180)
        const doc=v.renderer.getContents()[0]?.doc
        const src=doc.querySelector('#event')
        src.dispatchEvent(new doc.defaultView.MouseEvent('click',{bubbles:true}))
        await wait(60)
        const inline=doc.documentElement.hasAttribute('data-inline')
        const event=src.hasAttribute('data-fired')
        check(!inline,type+' inline script blocked',inline)
        check(!event,type+' inline event blocked',event)
        const p=doc.querySelector('#sample')
        const range=doc.createRange();range.setStart(p.firstChild,0);range.setEnd(p.firstChild,p.firstChild.length)
        const cfi=v.getCFI(0,range)
        const sourceDoc=await b.sections[0].createDocument()
        const sourceText=sourceDoc.querySelector('#sample').firstChild
        const sourceRange=sourceDoc.createRange()
        sourceRange.setStart(sourceText,0);sourceRange.setEnd(sourceText,sourceText.length)
        const sourceCFI=v.getCFI(0,sourceRange)
        check(v.resolveCFI(sourceCFI).anchor(doc).toString()==='Original reading text',type+' source/search CFI resolves',sourceCFI)
        check(v.resolveCFI(cfi).anchor(doc).toString()==='Original reading text',type+' CFI and text preserved',cfi)
        if(type!=='svg'){
            check(!doc.documentElement.hasAttribute('data-packed'),type+' packed script blocked',doc.documentElement.hasAttribute('data-packed'))
            const style=doc.defaultView.getComputedStyle(p)
            check(style.color==='rgb(12, 34, 56)'&&style.fontWeight==='700',type+' CSS and inline style retained',{color:style.color,weight:style.fontWeight})
            check(doc.querySelector('#image').naturalWidth===40,type+' packed SVG image loads',doc.querySelector('#image').naturalWidth)
            doc.querySelector('#link').click();await wait(180)
            check(v.renderer.getContents()[0]?.index===1,type+' reader link handling',v.renderer.getContents()[0]?.index)
        }
    }finally{v.close();v.remove();b.destroy()}
}
console.log('SECTION_CSP_COMPLETE '+pass+' '+fail)
