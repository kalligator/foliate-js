import { EPUB } from '../epub.js'
const image=async (color,w,h)=>{
    const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h
    const ctx=canvas.getContext('2d');ctx.fillStyle=color;ctx.fillRect(0,0,w,h)
    return {blob:await new Promise(r=>canvas.toBlob(r)),url:canvas.toDataURL()}
}
const red=await image('#ff0000',24,12),blue=await image('#0000ff',48,24),green=await image('#00ff00',32,16)
const files={
    'META-INF/container.xml':'<container xmlns="urn:oasis:names:tc:opendocument:xmlns:container" version="1.0"><rootfiles><rootfile full-path="EPUB/book.opf" media-type="application/oebps-package+xml"/></rootfiles></container>',
    'EPUB/book.opf':'<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="id"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="id">synthetic-srcset</dc:identifier><dc:title>Fixture</dc:title><dc:language>en</dc:language></metadata><manifest><item id="ch" href="ch.xhtml" media-type="application/xhtml+xml"/><item id="red" href="red.png" media-type="image/png"/><item id="blue" href="blue.png" media-type="image/png"/><item id="green" href="green%2Cname.png" media-type="image/png"/><item id="percent" href="green%252Cname.png" media-type="image/png"/></manifest><spine><itemref idref="ch"/></spine></package>',
    'EPUB/ch.xhtml':`<html xmlns="http://www.w3.org/1999/xhtml"><body>
    <img id="density" src="blue.png" srcset="red.png 1x,blue.png 2x"/>
    <picture><source media="(min-width: 1px)" srcset="green%2Cname.png 1x"/><img id="picture" src="blue.png"/></picture>
    <img id="inline" src="blue.png" srcset="${green.url} 1x, red.png 2x"/>
    <img id="widths" src="blue.png" sizes="24px" srcset="red.png 24w, blue.png 48w"/>
    <img id="comma" src="blue.png" srcset="red.png, blue.png 2x"/>
    <img id="literal-comma" src="blue.png" srcset="green,name.png 1x"/>
    <img id="literal-percent" src="red.png" srcset="green%252Cname.png 1x"/>
    </body></html>`,
    'EPUB/red.png':red.blob,'EPUB/blue.png':blue.blob,'EPUB/green,name.png':green.blob,'EPUB/green%2Cname.png':blue.blob
}
const book=await new EPUB({loadText:path=>files[path],loadBlob:path=>files[path],getSize:path=>files[path]?.size ?? files[path]?.length ?? 0}).init()
const frame=document.createElement('iframe');frame.style.cssText='width:600px;height:400px';document.body.append(frame)
try{
    frame.src=await book.sections[0].load()
    await new Promise((resolve,reject)=>{frame.onload=resolve;setTimeout(()=>reject(Error('fixture load timed out')),3000)})
    const doc=frame.contentDocument
    const rgb=async id=>{const el=doc.getElementById(id);await el.decode();const c=document.createElement('canvas');c.width=c.height=1;const ctx=c.getContext('2d');ctx.drawImage(el,0,0,1,1);return Array.from(ctx.getImageData(0,0,1,1).data).slice(0,3).join(',')}
    const color=(id,expected)=>rgb(id).then(actual=>console.assert(expected.includes(actual),id+' rendered source color '+actual)).catch(e=>console.assert(false,id+' image failed: '+e.message))
    await color('density',['255,0,0','0,0,255'])
    await color('picture',['0,255,0'])
    await color('inline',['0,255,0','255,0,0'])
    await color('widths',['255,0,0','0,0,255'])
    await color('comma',['255,0,0','0,0,255'])
    await color('literal-comma',['0,255,0'])
    await color('literal-percent',['0,0,255'])
    console.assert(doc.getElementById('density').getAttribute('srcset').includes('blob:'),'density candidate rewritten')
    console.assert(doc.getElementById('inline').getAttribute('srcset').includes(green.url),'data URL comma preserved')
    console.assert(doc.querySelector('source').getAttribute('srcset').startsWith('blob:'),'picture source rewritten')
    console.assert(doc.getElementById('widths').getAttribute('srcset').includes('24w'),'width descriptor preserved')
}finally{frame.remove();book.destroy?.()}
