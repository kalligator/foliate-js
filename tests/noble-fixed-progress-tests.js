import '../view.js'
import { SectionProgress } from '../progress.js'
const wait = ms => new Promise(resolve => setTimeout(resolve, ms))
let pass=0,fail=0
const check=(v,label,detail)=>{if(v){pass++;console.log('FIXED_PROGRESS_PASS '+label)}else{fail++;console.error('FIXED_PROGRESS_FAIL '+label+': '+JSON.stringify(detail))}}
const almost=(a,b)=>Math.abs(a-b)<1e-9
const sizes=[100,8300,0,500,1300,2200,40]
const urls=sizes.map((_,i)=>URL.createObjectURL(new Blob(['<!doctype html><meta name="viewport" content="width=500,height=700"><p>Page '+(i+1)+'</p>'],{type:'text/html'})))
const sections=urls.map((url,i)=>({id:i,size:sizes[i],linear:i===2?'no':undefined,load:()=>url}))
const create=async(spread, dir, hooks=true)=>{
    const view=document.body.appendChild(document.createElement('foliate-view'))
    view.style.cssText='display:block;width:1000px;height:720px'
    const book={metadata:{language:'en'},dir,rendition:{layout:'pre-paginated',spread},sections}
    if(hooks) Object.assign(book,{splitTOCHref:href=>[href,null],getTOCFragment:doc=>doc.documentElement})
    await view.open(book)
    return view
}
for(const [spread,dir,hooks] of [['none','ltr',true],['both','ltr',true],['both','rtl',true],['none','ltr',false]]){
    const v=await create(spread,dir,hooks)
    const name=spread+'/'+dir+'/'+hooks
    try{
        const r=v.renderer
        const ticks=v.getSectionFractions()
        check(ticks.length===8 && ticks.every((x,i)=>almost(x,i/7)),name+' equal ticks',ticks)
        for(const [frac,index] of [[0,0],[1/7,0],[2/7,1],[3/7,2],[4/7,3],[5/7,4],[6/7,5],[1,6],[0.9,6]]){
            try{
                await v.goToFraction(frac);await wait(30)
                const p=v.lastLocation
                check(r.index===index && r.getContents().some(c=>c.index===index),name+' fraction '+frac,{index:r.index,want:index})
                check(almost(p?.fraction,(index+1)/7)&&p?.location?.current===index&&p?.location?.total===7,name+' reported '+index,p)
            }catch(e){check(false,name+' navigation '+frac,e.message);check(false,name+' reported '+index,e.message)}
        }
        try{
            await v.goTo({fraction:4/7});await wait(40)
            check(r.index===3,name+' resolveNavigation',r.index)
            await v.goTo(4);await wait(40)
            check(almost(v.lastLocation.fraction,5/7),name+' direct page progress',v.lastLocation.fraction)
            await v.next();await wait(40)
            check(r.index>4 && almost(v.lastLocation.fraction,(r.index+1)/7),name+' next spread',r.index)
            await v.goTo(6);await wait(40)
            check(r.index===6 && almost(v.lastLocation.fraction,1),name+' final page',r.index)
        }catch(e){check(false,name+' direct page progress',e.message)}
    }finally{v.close();v.remove()}
}
const reflow=new SectionProgress([{size:100},{size:300},{size:200}],1500,1600)
check(almost(reflow.sectionFractions[1],1/6)&&almost(reflow.sectionFractions[2],4/6),'reflow byte ticks intact',reflow.sectionFractions)
check(reflow.getSection(.5)[0]===1&&almost(reflow.getProgress(1,.5).fraction,250/600),'reflow navigation intact',reflow.getProgress(1,.5))
urls.forEach(URL.revokeObjectURL)
console.log('FIXED_PROGRESS_COMPLETE '+pass+' '+fail)
