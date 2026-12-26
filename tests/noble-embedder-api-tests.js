import {makeBook} from '../view.js'
import {EPUB} from '../epub.js'
import * as CFI from '../epubcfi.js'
const encoder=new TextEncoder()
const crc=b=>{let c=-1;for(const x of b){c^=x;for(let i=0;i<8;i++)c=(c>>>1)^((c&1)?0xedb88320:0)}return(c^-1)>>>0}
const header=(len, fields)=>{const a=new Uint8Array(len),v=new DataView(a.buffer);for(const [offset,n,size] of fields)size===2?v.setUint16(offset,n,true):v.setUint32(offset,n,true);return a}
const zip=(name,entries)=>{
    const files=[],central=[];let offset=0,centralSize=0
    for(const [path,value] of Object.entries(entries)){
        const n=encoder.encode(path),b=typeof value==='string'?encoder.encode(value):value,c=crc(b)
        const h=header(30,[[0,0x04034b50,4],[4,20,2],[14,c,4],[18,b.length,4],[22,b.length,4],[26,n.length,2]])
        const d=header(46,[[0,0x02014b50,4],[4,20,2],[6,20,2],[16,c,4],[20,b.length,4],[24,b.length,4],[28,n.length,2],[42,offset,4]])
        files.push(h,n,b);central.push(d,n);offset+=h.length+n.length+b.length;centralSize+=d.length+n.length
    }
    const end=header(22,[[0,0x06054b50,4],[8,central.length/2,2],[10,central.length/2,2],[12,centralSize,4],[16,offset,4]])
    return new File([...files,...central,end],name)
}
const files={
 'mimetype':'application/epub+zip',
 'META-INF/container.xml':'<container xmlns="urn:oasis:names:tc:opendocument:xmlns:container" version="1.0"><rootfiles><rootfile full-path="book.opf" media-type="application/oebps-package+xml"/></rootfiles></container>',
 'book.opf':'<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="id"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="id">synthetic</dc:identifier><dc:title>Fixture</dc:title><dc:language>en</dc:language></metadata><manifest><item id="a" href="a.xhtml" media-type="application/xhtml+xml"/></manifest><spine><itemref idref="a"/></spine></package>',
 'a.xhtml':'<html xmlns="http://www.w3.org/1999/xhtml"><body><p>First<span data-injected="1">injected</span>second</p></body></html>'}
const counts={fromRange:0,toRange:0,fromElements:0}
const filter=n=>n.nodeType===1&&n.hasAttribute('data-injected')?NodeFilter.FILTER_REJECT:NodeFilter.FILTER_ACCEPT
const custom={...CFI,fromRange:r=>{counts.fromRange++;return CFI.fromRange(r,filter)},toRange:(d,p)=>{counts.toRange++;return CFI.toRange(d,p,filter)},fromElements:(...a)=>{counts.fromElements++;return CFI.fromElements(...a)}}
let book=await makeBook(zip('fixture.epub',files),{CFI:custom})
console.assert(book.type==='epub'&&book.CFI===custom&&counts.fromElements===1,'EPUB format and supplied CFI implementation')
const view=document.body.appendChild(document.createElement('foliate-view'));view.style.cssText='display:block;width:700px;height:500px'
try{
 await view.open(book);await view.goTo(0)
 const doc=view.renderer.getContents()[0].doc
 const r=doc.createRange();r.setStart(doc.querySelector('p').lastChild,1);r.setEnd(doc.querySelector('p').lastChild,6);const c=view.getCFI(0,r)
 const resolved=view.resolveCFI(c);console.assert(resolved.index===0&&resolved.anchor(doc).toString()==='econd','custom CFI round-trip '+JSON.stringify([c,resolved.index,resolved.anchor(doc).toString()]))
 console.assert(counts.fromRange>0&&counts.toRange>0,'pre-opened EPUB custom CFI retained by view')
}finally{view.close();view.remove()}
book=await makeBook(zip('fixture.epub',files));console.assert(book.type==='epub'&&book.CFI!==custom,'default CFI unaffected');book.destroy?.()
const cbz=await makeBook(zip('fixture.cbz',{'001.PNG':new Uint8Array([0])}));console.assert(cbz.type==='comic-book','CBZ dispatch type');cbz.destroy()
const fb2='<FictionBook xmlns="http://www.gribuser.ru/xml/fictionbook/2.0"><description><title-info><book-title>Fixture</book-title><lang>en</lang></title-info></description><body><section><p>Sample</p></section></body></FictionBook>'
const plain=await makeBook(new File([fb2],'fixture.fb2'));console.assert(plain.type==='fb2','FB2 dispatch type');plain.destroy?.()
const compressed=await makeBook(zip('fixture.fb2.zip',{'fixture.fb2':fb2}));console.assert(compressed.type==='fb2','FBZ dispatch type');compressed.destroy?.()
const pdfObjs=['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Kids [3 0 R] /Count 1 >>','<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 400] /Contents 4 0 R >>','<< /Length 0 >>\nstream\n\nendstream']
let pdf='%PDF-1.4\n';const offs=[0];for(const [i,obj] of pdfObjs.entries()){offs.push(pdf.length);pdf+=(i+1)+' 0 obj\n'+obj+'\nendobj\n'}
const off=pdf.length;pdf+='xref\n0 '+offs.length+'\n0000000000 65535 f \n'+offs.slice(1).map(n=>String(n).padStart(10,'0')+' 00000 n \n').join('')+'trailer\n<< /Size '+offs.length+' /Root 1 0 R >>\nstartxref\n'+off+'\n%%EOF\n'
const pdfBook=await makeBook(new File([pdf],'fixture.pdf',{type:'application/pdf'}));console.assert(pdfBook.type==='pdf'&&pdfBook.sections.length===1,'PDF dispatch type');pdfBook.destroy()
const delay=ms=>new Promise(r=>setTimeout(r,ms))
for(const fixed of [false,true]){
 for(const scrolled of fixed?[false]:[false,true]){
  const urls=[0,1,2].map(n=>URL.createObjectURL(new Blob(['<html><head><meta name="viewport" content="width=500,height=600"></head><body><p>Chapter '+n+'</p><p>'+('word '.repeat(400))+'</p></body></html>'],{type:'text/html'})))
  const v=document.body.appendChild(document.createElement('foliate-view'));v.style.cssText='display:block;width:700px;height:500px'
  let start=0,end=0
  v.addEventListener('reached-start',()=>start++);v.addEventListener('reached-end',()=>end++)
  try{
   await v.open({metadata:{language:'en'},rendition:fixed?{layout:'pre-paginated',spread:'none'}:{},sections:urls.map((url,i)=>({id:i,load:()=>url,linear:i===1&&!fixed?'no':'yes'}))})
   const r=v.renderer
   if(!fixed){r.setAttribute('animation-duration','0');if(scrolled)r.setAttribute('flow','scrolled')}
   await v.goTo(0);await delay(100);await r.prev();await delay(100)
   console.assert(start===1&&end===0,'true start '+fixed+' '+scrolled)
   await v.goTo(2);await delay(100)
   for(let i=0;i<40&&!end;i++){await r.next();await delay(30)}
   console.assert(end===1&&start===1,'true end '+fixed+' '+scrolled)
   await r.next();await delay(100);console.assert(end===2,'second boundary attempt emits once')
  }finally{v.close();v.remove();urls.forEach(URL.revokeObjectURL)}
 }
}

const failureView=document.body.appendChild(document.createElement('foliate-view'))
const failureURL=URL.createObjectURL(new Blob(['<html><body>Fixture</body></html>'],{type:'text/html'}))
let edges=0;failureView.addEventListener('reached-end',()=>edges++)
try {
 await failureView.open({rendition:{layout:'pre-paginated',spread:'none'},sections:[{load:()=>failureURL},{load:()=>{throw new Error('test missing next page')}}]})
 await failureView.goTo(0);await failureView.renderer.next()
 console.assert(edges===0&&failureView.renderer.index===0,'load failure is not a reached-end event')
} finally {failureView.close();failureView.remove();URL.revokeObjectURL(failureURL)}
