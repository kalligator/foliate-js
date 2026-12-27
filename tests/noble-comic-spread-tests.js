import {makeComicBook} from '../comic-book.js'
import '../fixed-layout.js'
const image=async(w,h,type)=>{
 const c=document.createElement('canvas');c.width=w;c.height=h
 const x=c.getContext('2d');x.fillStyle='#199c85';x.fillRect(0,0,w,h)
 return new Promise(r=>c.toBlob(r,type))
}
const blobs=new Map([['001.PNG',await image(120,60,'image/png')],['002.jpg',await image(60,120,'image/jpeg')],['003.JPEG',await image(120,60,'image/jpeg')],['004.gif',new Blob([new Uint8Array([71,73,70,56,57,97,120,0,60,0])])],['005.webp',await image(120,60,'image/webp')],['006.png',new Blob([new Uint8Array([1,2])])],['007.webp',new Blob([new Uint8Array([82,73,70,70])])],['008.jpg',new Blob([new Uint8Array([0xff,0xd8,0xff,0xc0,0x00,0x00])])],['009.png',null],['010.png',await image(120,60,'image/png')]])
let loads=0,active=0,maximum=0
const loader={entries:[...blobs.keys()].map(filename=>({filename})),getSize:n=>n==='010.png'?64*1024*1024:blobs.get(n)?.size??1,loadBlob:async n=>{loads++;active++;maximum=Math.max(maximum,active);await new Promise(r=>setTimeout(r,5));active--;if(n==='009.png')throw Error('missing fixture');return blobs.get(n)}}
const standard=makeComicBook(loader,{name:'fixture.cbz'})
console.assert(standard.sections.every(section=>section.generatedComicPage===true),'internal generated comic marker on each archive image')
console.assert(standard.sections.length===10&&loads===0,'default comic API is synchronous, does not scan images')
const smart=await makeComicBook(loader,{name:'fixture.cbz'},true)
console.assert(smart.sections[0].pageSpread==='center','uppercase PNG detected')
console.assert(!smart.sections[1].pageSpread&&smart.sections[2].pageSpread==='center','JPEG portrait versus landscape')
console.assert(smart.sections[3].pageSpread==='center','GIF dimensions')
if(blobs.get('005.webp')?.type==='image/webp')console.assert(smart.sections[4].pageSpread==='center','actual WebP dimensions')
console.assert(smart.sections.slice(5).every(x=>!x.pageSpread),'malformed, missing and oversized images fall back')
console.assert(maximum===1&&loads===9,'smart spread inspection is sequential and skips oversized pages')
const r=document.body.appendChild(document.createElement('foliate-fxl'));r.style.cssText='display:flex;width:950px;height:720px'
const wait=ms=>new Promise(r=>setTimeout(r,ms))
const event=()=>new Promise(resolve=>r.addEventListener('relocate',resolve,{once:true}))
try {
 smart.sections=smart.sections.slice(0,3)
 r.open(smart);await r.goTo({index:0})
 console.assert(r.index===0&&r.getRenderDetails().centerWidth>0,'landscape first page centers without phantom spread')
 await wait(100);console.assert(r.getContents()[0]?.doc.defaultView.frameElement.style.opacity==='1','generated comic fully revealed after first paint')
 await r.goTo({index:1})
 console.assert(r.index===1,'portrait following landscape remains navigable')
 let settled=event();r.setAttribute('spread','none');await settled
 console.assert(r.index===1&&r.getContents().length===1,'spread attribute preserves section')
 settled=event();r.setAttribute('spread','both');await settled
 console.assert(r.index===1,'restoring spread preserves section')
 settled=event();r.setAttribute('odd-pages','verso');await settled
 console.assert(r.index===1,'odd-page setting preserves section')
}finally{r.destroy();r.remove();smart.destroy();standard.destroy()}
