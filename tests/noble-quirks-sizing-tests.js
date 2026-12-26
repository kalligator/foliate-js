// Synthetic scrolled sizing fixtures in WebKit. A quirks-mode percentage
// container can repeatedly grow to match an expanding iframe viewport.
import '../paginator.js'
const wait = ms => new Promise(resolve => setTimeout(resolve, ms))
const frame = () => new Promise(requestAnimationFrame)
let passed=0, failed=0
const test=async(label,fn)=>{
    try{await fn();passed++;console.log('QUIRKS_SIZE_PASS '+label)}
    catch(e){failed++;console.error('QUIRKS_SIZE_FAIL '+label+': '+e.message)}
}
const assert=(ok,message)=>{if(!ok)throw new Error(message)}
const image='<img id="image" alt="fixture" src="data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' width=\'1200\' height=\'1600\'%3E%3Crect width=\'1200\' height=\'1600\' fill=\'blue\'/%3E%3C/svg%3E">'
const cases=[
    ['percent-max','img{max-width:100%;max-height:100%}'],
    ['width-height-percent','img{width:100%;height:100%;max-width:100%;max-height:100%}'],
    ['nested-percent','div{height:100%;width:100%}img{max-width:100%;max-height:100%;height:100%}'],
    ['partial-percent','img{max-width:60%;max-height:60%}'],
]
const read=(doc,vertical)=>{
    const f=doc.defaultView.frameElement.getBoundingClientRect(),i=doc.getElementById('image').getBoundingClientRect()
    return [f.width,f.height,i.width,i.height,vertical?f.width:f.height].map(Math.round)
}
const samples=async(doc,vertical)=>{
    await wait(100)
    const result=[]
    for(let i=0;i<4;i++){result.push(read(doc,vertical));await frame();await frame()}
    assert(result.every(row=>row.every((value,j)=>Math.abs(value-result[0][j])<=1)), 'frame not stable '+JSON.stringify(result))
    return result.at(-1)
}
const fixture=async(quirks,vertical,css,fn,{long=false,inline=false}={})=>{
    const mode=vertical?'vertical-rl':'horizontal-tb'
    const side=vertical?'width':'height'
    const prefix=long?'<p>'+ 'A lamp shines by the sea. '.repeat(400)+'</p>':'<p>First</p>'
    const suffix=long?'<p>'+ 'A second page follows. '.repeat(400)+'</p>':''
    const html=(quirks?'':'<!doctype html>')+`<html style="writing-mode:${mode}"><head><style>${css}</style></head><body${inline?` style="${side}:auto!important"`:''}>${prefix}<div>${image}</div>${suffix}<p id="after">AFTER IMAGE SENTINEL</p></body></html>`
    const src=URL.createObjectURL(new Blob([html],{type:'text/html'}))
    const r=document.createElement('foliate-paginator')
    r.style.cssText='display:block;width:700px;height:500px'
    r.setAttribute('flow','scrolled');r.setAttribute('margin','24px')
    document.body.append(r)
    try{
        r.open({sections:[{load:()=>src}]}); await r.goTo({index:0})
        const doc=r.getContents()[0]?.doc
        assert(doc.compatMode===(quirks?'BackCompat':'CSS1Compat'),'wrong compat mode')
        await fn(r,doc,side)
    }finally{r.destroy();r.remove();URL.revokeObjectURL(src)}
}
const fits=(doc,vertical)=>{
    const f=doc.defaultView.frameElement.getBoundingClientRect(),end=doc.getElementById('after').getBoundingClientRect()
    assert(vertical?end.left>=-1&&end.right<=f.width+1:end.top>=-1&&end.bottom<=f.height+1,
        'after-image sentinel outside iframe: '+JSON.stringify({rect:end.toJSON(),frame:f.toJSON()}))
}
for(const quirks of [true,false])for(const vertical of [false,true])for(const [name,css] of cases){
    await test(`${quirks?'quirks':'standards'} ${vertical?'vertical':'horizontal'} ${name}`,async()=>{
        await fixture(quirks,vertical,css,async(r,doc)=>{
            const before=await samples(doc,vertical);fits(doc,vertical)
            assert(before[2]>0&&before[3]>0,'zero image size')
            r.style.width='560px';r.style.height='360px'
            const after=await samples(doc,vertical);fits(doc,vertical)
            assert(after[4]<before[4]&&after[2]>0&&after[3]>0,'frame did not shrink or image collapsed')
            assert((vertical?after[2]:after[3])<=(vertical?512:312)+1,'image exceeded resized block cap')
        })
    })
}
for(const vertical of [false,true]) await test(`quirks ${vertical?'vertical':'horizontal'} long content and flow toggle`,async()=>{
    await fixture(true,vertical,cases[2][1],async(r,doc,side)=>{
        let relocation
        r.addEventListener('relocate',e=>{relocation=e.detail})
        const first=await samples(doc,vertical);fits(doc,vertical)
        assert(first[4]>(vertical?700:500),'long fixture failed to exceed viewport')
        await r.scrollToAnchor(1); await frame(); await frame()
        assert(relocation?.range?.toString()?.includes('AFTER IMAGE SENTINEL'),'end text is not reachable in scrolled mode')
        r.setAttribute('flow','paginated');await wait(150)
        assert(doc.body.style.getPropertyValue(side)==='auto'&&doc.body.style.getPropertyPriority(side)==='important','author inline size not restored')
        await r.scrollToAnchor(0); await frame()
        assert(r.pages>2,'long paginated content lost')
        r.setAttribute('flow','scrolled');await wait(150)
        const again=await samples(doc,vertical);fits(doc,vertical)
        assert(again[4]>0&&doc.body.style.getPropertyValue(side)==='max-content','intrinsic sizing not reapplied')
        await r.scrollToAnchor(1);await frame();await frame()
        assert(relocation?.range?.toString()?.includes('AFTER IMAGE SENTINEL'),'end text not reachable after flow switch')
    },{long:true,inline:true})
})
console.log(`QUIRKS_SIZE_COMPLETE ${passed}/${passed+failed}`)
