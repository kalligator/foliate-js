import '../view.js'
import { makeBook } from '../view.js'
let pass=0,fail=0
const check=(v,label,detail)=>{if(v){pass++;console.log('UNLISTED_IMAGE_PASS '+label)}else{fail++;console.error('UNLISTED_IMAGE_FAIL '+label+': '+JSON.stringify(detail))}}
const wait=ms=>new Promise(r=>setTimeout(r,ms))
const canvas=document.createElement('canvas');canvas.width=40;canvas.height=24
canvas.getContext('2d').fillRect(0,0,40,24)
const png=await new Promise(r=>canvas.toBlob(r,'image/png'))
const jpg=await new Promise(r=>canvas.toBlob(r,'image/jpeg'))
const bytes64=(s,type)=>new Blob([Uint8Array.from(atob(s),x=>x.charCodeAt(0))],{type})
// Original solid-color 40x24 images generated for this regression.
const gif=bytes64('R0lGODdhKAAYAIEAADNmmQAAAAAAAAAAACwAAAAAKAAYAEAINAABCBxIsKDBgwgTKlzIsKHDhxAjSpxIsaLFixgzatzIsaPHjyBDihxJsqTJkyhTqlzpMCAAOw==','image/gif')
const webp=bytes64('UklGRkQAAABXRUJQVlA4IDgAAAAwAwCdASooABgAPm02l0ikIyIhJWgAgA2JZwB2AABjV8LwAP7uCmf/3BmfV2OH/+Lc/brl8AAAAA==','image/webp')
const files={
    'mimetype':'application/epub+zip',
    'META-INF/container.xml':'<container xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OPS/package.opf" media-type="application/oebps-package+xml"/></rootfiles></container>',
    'OPS/package.opf':'<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="id"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="id">synthetic-unlisted</dc:identifier><dc:title>Unlisted image test</dc:title><dc:language>en</dc:language></metadata><manifest><item id="a" href="chapter.xhtml" media-type="application/xhtml+xml"/><item id="b" href="second.xhtml" media-type="application/xhtml+xml"/><item id="known" href="known.png" media-type="image/png"/></manifest><spine><itemref idref="a"/><itemref idref="b"/></spine></package>',
    'OPS/chapter.xhtml':'<html xmlns="http://www.w3.org/1999/xhtml"><head><style>#bg{width:50px;height:30px;background-image:url(missing.png)}</style></head><body><img id="known" src="known.png"/><img id="missing" src="missing.png"/><img id="gif" src="unlisted.gif"/><img id="webp" src="unlisted.webp"/><img id="sibling" src="../Images/sibling.jpg"/><img id="space" src="space%20name.png"/><img id="srcset" src="known.png" srcset="missing.png 1x"/><div id="bg"/><img id="fake" src="fake.png"/><img id="wrongtype" src="wrong.jpg"/><img id="duplicate" src="duplicate.png"/><img id="svg" src="unlisted.svg"/><img id="escape" src="../../root.png"/><img id="spaceescape" src=" ../../root.png"/><object id="object" data="missing.png"/><img id="encoded" src="%2e%2e/Images/sibling.jpg"/><img id="notthere" src="notthere.png"/><p>Reading text</p></body></html>',
    'OPS/second.xhtml':'<html xmlns="http://www.w3.org/1999/xhtml"><head><title>Second</title></head><body><img id="missing" src="missing.png"/><p>Second text</p></body></html>',
    'OPS/known.png':png,'OPS/missing.png':png,'OPS/unlisted.gif':gif,'OPS/unlisted.webp':webp,'Images/sibling.jpg':jpg,'OPS/space name.png':png,'root.png':png,
    'OPS/fake.png':'not an image','OPS/wrong.jpg':png,'OPS/duplicate.png':png,'OPS/unlisted.svg':'<svg xmlns="http://www.w3.org/2000/svg" width="40" height="24"/>'
}
// Original stored ZIP fixture, generated without a new runtime dependency.
const header=(size,values)=>{
    const bytes=new Uint8Array(size),dv=new DataView(bytes.buffer)
    for(const [offset,value,bits] of values)
        if(bits===32)dv.setUint32(offset,value,true);else dv.setUint16(offset,value,true)
    return bytes
}
const crc32=bytes=>{
    let c=~0
    for(const byte of bytes){
        c^=byte
        for(let i=0;i<8;i++)c=(c>>>1)^(-(c&1)&0xedb88320)
    }
    return (~c)>>>0
}
const encoder=new TextEncoder(),locals=[],centrals=[]
let offset=0,centralSize=0
const zipEntries=[...Object.entries(files),['OPS/duplicate.png',png]]
for(const [name,value] of zipEntries){
    const filename=encoder.encode(name)
    const bytes=typeof value==='string'?encoder.encode(value):new Uint8Array(await value.arrayBuffer())
    const crc=crc32(bytes),n=filename.length,len=bytes.length
    const l=header(30,[[0,0x04034b50,32],[4,20,16],[14,crc,32],[18,len,32],[22,len,32],[26,n,16]])
    const c=header(46,[[0,0x02014b50,32],[4,20,16],[6,20,16],[16,crc,32],[20,len,32],[24,len,32],[28,n,16],[42,offset,32]])
    locals.push(l,filename,bytes);centrals.push(c,filename)
    offset+=l.length+n+len;centralSize+=c.length+n
}
const count=zipEntries.length
const end=header(22,[[0,0x06054b50,32],[8,count,16],[10,count,16],[12,centralSize,32],[16,offset,32]])
const file=new File([...locals,...centrals,end],'unlisted-image-fixture.epub',{type:'application/epub+zip'})
const b=await makeBook(file)
const v=document.body.appendChild(document.createElement('foliate-view'))
v.style.cssText='display:block;width:700px;height:500px'
try{
    await v.open(b);await v.goTo(0);await wait(250)
    const doc=v.renderer.getContents()[0].doc
    const get=id=>doc.querySelector('#'+id)
    const loaded=(id)=>get(id).naturalWidth===40 && get(id).getAttribute('src').startsWith('blob:')
    for(const id of ['known','missing','gif','webp','sibling','space'])
        check(loaded(id),'archive image '+id,{src:get(id).getAttribute('src'),width:get(id).naturalWidth})
    check(get('srcset').getAttribute('srcset').startsWith('blob:') && get('srcset').naturalWidth===40,'srcset image',get('srcset').getAttribute('srcset'))
    check(doc.defaultView.getComputedStyle(get('bg')).backgroundImage.includes('blob:'),'CSS background',doc.defaultView.getComputedStyle(get('bg')).backgroundImage)
    for(const id of ['fake','wrongtype','duplicate','svg','escape','spaceescape','encoded','notthere'])
        check(!get(id).getAttribute('src').startsWith('blob:') && !get(id).naturalWidth,'rejected '+id,{src:get(id).getAttribute('src'),width:get(id).naturalWidth})
    check(!get('object').getAttribute('data').startsWith('blob:'),'object is outside image fallback',get('object').getAttribute('data'))
    await v.goTo(1);await wait(180)
    const second=v.renderer.getContents()[0].doc.querySelector('#missing')
    check(second.naturalWidth===40&&second.getAttribute('src').startsWith('blob:'),'second chapter shared image',second.getAttribute('src'))
    await v.goTo(0);await wait(180)
    check(v.renderer.getContents()[0].doc.querySelector('#missing').naturalWidth===40,'return to first chapter',v.renderer.getContents()[0].doc.querySelector('#missing').naturalWidth)
}finally{v.close();v.remove();b.destroy()}
// A directory loader has the same exact user-selected file map, represented
// by in-memory FileEntry fixtures rather than touching any filesystem.
const dir={isDirectory:true,isFile:false,fullPath:'/synthetic',createReader:()=>({
    readEntries:cb=>cb(zipEntries.map(([name,value])=>({
        isFile:true,fullPath:'/synthetic/'+name,
        file:cb=>cb(new File([value],name.split('/').at(-1)))
    })))
})}
const directoryBook=await makeBook(dir)
const w=document.body.appendChild(document.createElement('foliate-view'))
w.style.cssText='display:block;width:700px;height:500px'
try{
    await w.open(directoryBook);await w.goTo(0);await wait(250)
    const doc=w.renderer.getContents()[0].doc
    check(doc.querySelector('#missing').naturalWidth===40,'directory image fallback',doc.querySelector('#missing').getAttribute('src'))
    check(!doc.querySelector('#duplicate').naturalWidth,'directory duplicate rejected',doc.querySelector('#duplicate').getAttribute('src'))
    check(!doc.querySelector('#escape').naturalWidth,'directory root escape rejected',doc.querySelector('#escape').getAttribute('src'))
}finally{w.close();w.remove();directoryBook.destroy()}
console.log('UNLISTED_IMAGE_COMPLETE '+pass+' '+fail)
