import '../view.js'
const wait=ms=>new Promise(r=>setTimeout(r,ms))
let pass=0,fail=0
const check=(v,label,detail)=>{if(v){pass++;console.log('LAYOUT_STYLE_PASS '+label)}else{fail++;console.error('LAYOUT_STYLE_FAIL '+label+': '+JSON.stringify(detail))}}
const fixture=(size,weight,color)=>URL.createObjectURL(new Blob(['<!doctype html><meta charset="utf-8"><style>body {font: '+size+'px serif; font-weight:'+weight+';color:'+color+'} h1 {font-size: 2em; font-weight:900;color:green} p {font-size:1em}</style><h1>Chapter title</h1><p>'+('Page text is still ordinary. '.repeat(400))+'</p>'],{type:'text/html'}))
const urls=[fixture(18,400,'navy'),fixture(23,500,'purple')]
const view=document.body.appendChild(document.createElement('foliate-view'))
view.style.cssText='display:block;width:700px;height:500px'
try{
    await view.open({sections:urls.map((url,i)=>({id:i,size:1,load:()=>url}))})
    const r=view.renderer
    const style='body {font-family: sans-serif; font-size: 20px; line-height:1.55} h1 {font-size: 32px; font-weight:800}'
    r.setStyles(style)
    const snapshot=()=>{
        const doc=r.getContents()[0].doc
        return ['body','h1','p'].map(sel=>{
            const s=doc.defaultView.getComputedStyle(doc.querySelector(sel))
            return [s.fontFamily,s.fontSize,s.fontWeight,s.lineHeight,s.color]
        })
    }
    for (const section of [0,1,0]) {
        r.setAttribute('flow','paginated')
        await view.goTo(section);await wait(100)
        const expected=snapshot()
        check(expected[0][1]==='20px' && expected[1][1]==='32px' && expected[2][1]==='20px', 'initial '+section,expected)
        for(const flow of ['scrolled','paginated','scrolled','paginated']){
            r.setAttribute('flow',flow);await wait(130)
            const actual=snapshot()
            check(JSON.stringify(expected)===JSON.stringify(actual),'switch '+section+'/'+flow,actual)
        }
    }
}finally{view.close();view.remove();urls.forEach(URL.revokeObjectURL)}
console.log('LAYOUT_STYLE_COMPLETE '+pass+' '+fail)
