import {Paginator} from '../paginator.js'
import '../view.js'
import {EPUB} from '../epub.js'
const delay=ms=>new Promise(r=>setTimeout(r,ms));const hex=bytes=>Array.from(bytes,x=>x.toString(16).padStart(2,'0')).join('')
// Actually force the non-WebCrypto branch for IDPF key creation, then restore.
const desc=Object.getOwnPropertyDescriptor(globalThis,'crypto')
try {
 Object.defineProperty(globalThis,'crypto',{value:{},configurable:true})
 for (const [id,expected] of [['abc','a9993e364706816aba3e25717850c26c9cd0d89d'],['abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq','84983e441c3bd26ebaae4aa1f95129e5e54670f1'],['Ελληνικά 日本語','bc4fbd7c2963be129420648a0eeace850183a2c1']]) {
  const original=Uint8Array.from({length:64},(_,i)=>i),key=Uint8Array.from(expected.match(/../g),x=>parseInt(x,16)),obfuscated=original.map((x,i)=>x^key[i%key.length])
  const files={
   'META-INF/container.xml':'<container xmlns="urn:oasis:names:tc:opendocument:xmlns:container" version="1.0"><rootfiles><rootfile full-path="EPUB/book.opf" media-type="application/oebps-package+xml"/></rootfiles></container>',
   'META-INF/encryption.xml':'<encryption xmlns="urn:oasis:names:tc:opendocument:xmlns:container" xmlns:enc="http://www.w3.org/2001/04/xmlenc#"><enc:EncryptedData><enc:EncryptionMethod Algorithm="http://www.idpf.org/2008/embedding"/><enc:CipherData><enc:CipherReference URI="EPUB/font.bin"/></enc:CipherData></enc:EncryptedData></encryption>',
   'EPUB/book.opf':`<package xmlns="http://www.idpf.org/2007/opf" unique-identifier="id" version="3.0"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>Fixture</dc:title><dc:identifier id="id">${id}</dc:identifier><dc:language>en</dc:language></metadata><manifest><item id="nav" href="nav.xhtml" properties="nav" media-type="application/xhtml+xml"/><item id="ch" href="ch.xhtml" media-type="application/xhtml+xml"/><item id="font" href="font.bin" media-type="font/otf"/></manifest><spine><itemref idref="ch"/></spine></package>`,
   'EPUB/nav.xhtml':'<html xmlns="http://www.w3.org/1999/xhtml"><body><nav xmlns:epub="http://www.idpf.org/2007/ops" epub:type="toc"><ol><li><a href="ch.xhtml">Fixture</a></li></ol></nav></body></html>',
   'EPUB/ch.xhtml':'<html xmlns="http://www.w3.org/1999/xhtml"><head><style>@font-face { font-family: Fixture; src: url(font.bin); }</style></head><body><p>Fixture</p></body></html>'}
  let book,ok=false
  try{book=await new EPUB({loadText:path=>files[path],loadBlob:path=>new Blob([path==='EPUB/font.bin'?obfuscated:files[path]]),getSize:path=>path==='EPUB/font.bin'?64:files[path]?.length ?? 0}).init();const url=await book.sections[0].load();const xml=await(await fetch(url)).text();const css=new DOMParser().parseFromString(xml,'application/xhtml+xml').querySelector('style').textContent;const blob=css.match(/blob:[^"')\s]+/)[0];const decoded=new Uint8Array(await(await fetch(blob)).arrayBuffer());ok=hex(decoded)===hex(original)}catch(e){console.log('IDPF error',e.message)}finally{book?.sections[0]?.unload()}
  console.assert(ok,'actual IDPF SHA1 font decode '+id)
 }
}finally{if(desc)Object.defineProperty(globalThis,'crypto',desc);else delete globalThis.crypto}
// Touchable selection: do not prevent normal selection gestures or queue a snap.
const p=new Paginator();document.body.append(p);const text=document.createElement('span');text.textContent='Selected text fixture';p.append(text);const range=document.createRange();range.selectNodeContents(text);const selection=document.getSelection();selection.removeAllRanges();selection.addRange(range)
let scroll=0,snap=0;p.scrollBy=()=>scroll++;p.snap=()=>snap++
const touch=(type,x)=>{const e=new Event(type,{bubbles:true,cancelable:true});Object.defineProperties(e,{changedTouches:{value:[{screenX:x,screenY:50}]},touches:{value:type==='touchend'?[]:[{screenX:x,screenY:50}]}});text.dispatchEvent(e);return e}
try{touch('touchstart',100);console.assert(!touch('touchmove',50).defaultPrevented,'active selection retains native gesture');touch('touchend',50);await delay(60);console.assert(!scroll&&!snap,'selection does not scroll or snap')}finally{selection.removeAllRanges();p.remove()}
// Media overlay: verify matching clip, exact href, missing ID and section filters with silent mock.
const doc=new DOMParser().parseFromString('<html><body><p id="a">A</p><p id="b">B</p></body></html>','text/html');const view=document.createElement('foliate-view');document.body.append(view);const media=new EventTarget();let selected;media.stop=()=>{};media.start=async(index,filter=()=>true)=>{selected=['ch.xhtml#a','ch.xhtml#b'].find(text=>filter({text}));return selected};const resolveHref=href=>({index:0,anchor:d=>href.includes('#')?d.getElementById(href.split('#')[1]):0});
try{await view.open({metadata:{language:'en'},dir:'ltr',sections:[{mediaOverlay:true,load:()=>null,resolveHref:href=>'ch.xhtml'+href,createDocument:async()=>doc}],media:{activeClass:'active'},getMediaOverlay:()=>media,resolveHref});view.renderer.getContents=()=>[{doc,index:0}];view.renderer.destroy=()=>{};const selectedHref=await view.startMediaOverlay('#b');console.assert(selectedHref==='ch.xhtml#b'&&selected==='ch.xhtml#b','start media overlay from second cue');const missing=await view.startMediaOverlay('#missing');console.assert(missing===null,'missing target does not fall back to start')}finally{view.close();view.remove()}
