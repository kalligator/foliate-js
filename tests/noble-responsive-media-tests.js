import '../view.js'
import { EPUB } from '../epub.js'
const wait=ms=>new Promise(r=>setTimeout(r,ms))
const body=Array.from({length:65},(_,i)=>'<p class="sample">Paragraph '+i+'. '+('A bright lamp shines beside the calm sea. '.repeat(15))+'</p>').join('')
const chapter='<html xmlns="http://www.w3.org/1999/xhtml"><head><style>.sample{padding-inline: 8px; max-width: 100%} @media (min-width:1000px){.sample{padding-inline:100px;max-width:60%}}</style></head><body>'+body+'</body></html>'
const files={
    'META-INF/container.xml':'<container xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="package.opf" media-type="application/oebps-package+xml"/></rootfiles></container>',
    'package.opf':'<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="id"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="id">synthetic-responsive</dc:identifier><dc:title>Responsive media test</dc:title><dc:language>en</dc:language></metadata><manifest><item id="a" href="a.xhtml" media-type="application/xhtml+xml"/></manifest><spine><itemref idref="a"/></spine></package>',
    'a.xhtml':chapter,
}
const b=await new EPUB({loadText:path=>files[path],loadBlob:path=>new Blob([files[path]]),getSize:path=>files[path]?.length??0}).init()
const v=document.body.appendChild(document.createElement('foliate-view'))
v.style.cssText='display:block;width:700px;height:500px'
try{
    await v.open(b);await v.goTo(0);await wait(250)
    const snapshot=label=>{
        const doc=v.renderer.getContents()[0]?.doc
        const rect=v.getBoundingClientRect()
        const win=doc.defaultView
        const computed=win.getComputedStyle(doc.querySelector('.sample'))
        const value={label,viewport:rect.width,iframe:win.innerWidth,root:doc.documentElement.getBoundingClientRect().width,padding:computed.paddingLeft,match:win.matchMedia('(min-width:1000px)').matches}
        console.log('RESPONSIVE_MEDIA '+JSON.stringify(value))
        return value
    }
    snapshot('narrow paginated long chapter')
    v.style.width='1100px';await wait(250);snapshot('wide paginated')
    v.style.width='600px';await wait(250);snapshot('narrow resized paginated')
    v.renderer.setAttribute('flow','scrolled');await wait(250);snapshot('narrow continuous')
    v.style.width='1100px';await wait(250);snapshot('wide continuous')
    v.renderer.setAttribute('flow','paginated');await wait(250);snapshot('wide paginated again')
}finally{v.close();v.remove();b.destroy()}
console.log('RESPONSIVE_MEDIA_COMPLETE')
