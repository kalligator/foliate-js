import { EPUB } from '../epub.js'

let pass = 0, fail = 0
const check = (v, label, detail) => {
    if(v) { pass++; console.log(`RESOURCE_URL_PASS ${label}`) }
    else { fail++; console.error(`RESOURCE_URL_FAIL ${label} ${JSON.stringify(detail)}`) }
}
const svg = color => `<svg xmlns="http://www.w3.org/2000/svg" width="40" height="24"><rect width="40" height="24" fill="${color}"/></svg>`
const dataURL = source => `data:image/svg+xml,${encodeURIComponent(source)}`
const custom = dataURL(svg('navy')), asyncCustom = dataURL(svg('orange'))
const chapter = '<html xmlns="http://www.w3.org/1999/xhtml"><head><title>Original fixture</title></head><body><img id="shared" src="shared.svg"/><img id="async" src="async.svg"/><img id="fallback" src="fallback.svg"/></body></html>'
const files = {
    'META-INF/container.xml': '<container xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="package.opf" media-type="application/oebps-package+xml"/></rootfiles></container>',
    'package.opf': '<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="id"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="id">synthetic-resource-url</dc:identifier><dc:title>Original URL hook fixture</dc:title><dc:language>en</dc:language></metadata><manifest><item id="a" href="a.xhtml" media-type="application/xhtml+xml"/><item id="b" href="b.xhtml" media-type="application/xhtml+xml"/><item id="shared" href="shared.svg" media-type="image/svg+xml"/><item id="async" href="async.svg" media-type="image/svg+xml"/><item id="fallback" href="fallback.svg" media-type="image/svg+xml"/></manifest><spine><itemref idref="a"/><itemref idref="b"/></spine></package>',
    'a.xhtml':chapter, 'b.xhtml':chapter,
    'shared.svg':svg('green'), 'async.svg':svg('green'), 'fallback.svg':svg('green'),
}
const make = () => new EPUB({loadText:path=>files[path],loadBlob:path=>new Blob([files[path]]),getSize:path=>files[path]?.length??0}).init()
const parse = async url => new DOMParser().parseFromString(await (await fetch(url)).text(),'application/xhtml+xml')
const srcs = doc => Object.fromEntries([...doc.querySelectorAll('img')].map(img=>[img.id,img.getAttribute('src')]))
const decode = url => new Promise(resolve => {
    const img = new Image();img.onload=()=>resolve([img.naturalWidth,img.naturalHeight]);img.onerror=()=>resolve(null);img.src=url
})
const origin = url => new Promise(resolve=>{
    const frame=document.createElement('iframe');frame.style.cssText='width:80px;height:60px';let timer
    const finish=value=>{clearTimeout(timer);frame.remove();resolve(value)}
    frame.onload=()=>{try{finish(frame.contentDocument?.documentElement?.localName??null)}catch{finish(null)}}
    frame.onerror=()=>finish('error');timer=setTimeout(()=>finish('timeout'),3000);frame.src=url;document.body.append(frame)
})
const canFetch=async url=>{try {return (await fetch(url,{cache:'no-store'})).ok}catch{return false}}
const revoked=[];const originalRevoke=URL.revokeObjectURL
URL.revokeObjectURL=function(url){revoked.push(url);return originalRevoke.call(this,url)}
let plain=await make(), book=await make()
try{
    const before=srcs(await parse(await plain.sections[0].load()))
    check(Object.values(before).every(url=>url.startsWith('blob:')), 'no listener preserves blob URLs', before)
    const plainSecond=srcs(await parse(await plain.sections[1].load()))
    await canFetch(before.fallback);await decode(before.fallback);await origin(before.fallback)
    plain.sections[0].unload();plain.sections[1].unload()
    await new Promise(resolve=>setTimeout(resolve,150))
    const plainOldBlob=await canFetch(before.fallback)
    const plainFresh=srcs(await parse(await plain.sections[0].load()))
    plain.sections[0].unload()
    // WebKit can retain previously loaded blobs in its memory cache after
    // revocation. Test actual revocation and an unconsumed fresh URL instead
    // of assuming two unrelated cached fetches have identical outcomes.
    check(plainSecond.fallback===before.fallback
        &&revoked.filter(url=>url===before.fallback).length===1
        &&plainFresh.fallback!==before.fallback
        &&revoked.filter(url=>url===plainFresh.fallback).length===1
        &&!await canFetch(plainFresh.fallback),
        'ordinary shared reference, exact revocation, and fresh URL invalidation',plainOldBlob)
    const count=new Map()
    book.transformTarget.addEventListener('data',({detail})=>{
        count.set(detail.name,(count.get(detail.name)??0)+1)
        if(detail.name==='shared.svg')detail.url=custom
        if(detail.name==='async.svg')detail.url=Promise.resolve(asyncCustom)
        if(detail.name==='fallback.svg'){detail.url=Promise.resolve(null);detail.data=Promise.resolve(svg('purple'))}
    })
    const a=srcs(await parse(await book.sections[0].load())), b=srcs(await parse(await book.sections[1].load()))
    check(a.shared===custom,'synchronous resource URL',a.shared)
    check(a.async===asyncCustom,'asynchronous resource URL',a.async)
    check(a.fallback.startsWith('blob:')&&(await (await fetch(a.fallback)).text()).includes('purple'),'null URL fallback retains data transformation',a.fallback)
    check(JSON.stringify(a)===JSON.stringify(b)&&['shared.svg','async.svg','fallback.svg'].every(name=>count.get(name)===1),'cache shares resources between sections',Object.fromEntries(count))
    const sizes=await Promise.all(Object.values(a).map(decode))
    check(sizes.every(size=>size?.[0]===40&&size?.[1]===24),'all images decode at original dimensions',sizes)
    check(await origin(a.shared)===null,'custom data SVG standalone document has opaque origin')
    check(await origin(a.fallback)==='svg','ordinary blob SVG standalone document remains app-origin')
    book.sections[0].unload()
    check(!revoked.includes(a.fallback)&&await canFetch(a.fallback),'unload first section retains shared blob')
    book.sections[1].unload()
    await new Promise(resolve=>setTimeout(resolve,150))
    const oldBlob=await canFetch(a.fallback), oldData=await canFetch(a.shared)
    check(revoked.filter(url=>url===a.fallback).length===1 && oldData,
        'last unload revokes generated blob once and preserves data URL',
        {oldBlob,plainOldBlob,oldData,revoked:revoked.includes(a.fallback)})
    console.log('RESOURCE_URL_REVOKE_OBSERVATION '+JSON.stringify({oldBlob,plainOldBlob,oldData}))
    const c=srcs(await parse(await book.sections[0].load()))
    check(c.shared===custom&&c.fallback!==a.fallback&&['shared.svg','async.svg','fallback.svg'].every(name=>count.get(name)===2),'reload regenerates resources and reapplies hook',Object.fromEntries(count))
    book.destroy()
    check(revoked.filter(url=>url===c.fallback).length===1
        &&!await canFetch(c.fallback)&&await canFetch(c.shared),
        'destroy invalidates fresh unconsumed blob and preserves data URL')
}catch(e){check(false,'exception',String(e.stack??e))}
finally{plain.destroy();book.destroy();URL.revokeObjectURL=originalRevoke}
console.log(`RESOURCE_URL_COMPLETE ${pass} ${fail}`)
