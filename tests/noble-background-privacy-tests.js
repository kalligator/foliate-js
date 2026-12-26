// Test the actual host margin paint and the chapter CSP on an isolated local
// test origin. No real network destination or user book is used.
const roots = new WeakMap()
const attach = Element.prototype.attachShadow
Element.prototype.attachShadow = function(options) {
    const root = attach.call(this, options)
    roots.set(this, root)
    return root
}
const wait = ms => new Promise(resolve => setTimeout(resolve, ms))
const frame = () => new Promise(requestAnimationFrame)
const assert = (ok, message) => { if (!ok) throw new Error(message) }
const test = async (label, fn) => {
    try { await fn(); console.log('BG_PRIVACY_PASS ' + label) }
    catch (e) { console.error('BG_PRIVACY_FAIL ' + label + ': ' + e.message) }
}
const local = ['127.0.0.1', 'localhost', '[::1]'].includes(location.hostname)
const run = async (css, fn, img = "'none'") => {
    const reader = document.createElement('foliate-paginator')
    reader.style.cssText = 'display:block;width:700px;height:500px'
    document.body.append(reader)
    const source = URL.createObjectURL(new Blob([
        '<!doctype html><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; img-src '+img+'"><style>'+css+'</style><p>Background fixture</p>',
    ],{type:'text/html'}))
    try {
        reader.open({sections:[{load:()=>source}]})
        await reader.goTo({index:0}); await frame(); await frame()
        const doc=reader.getContents()[0]?.doc
        const margin=roots.get(reader).getElementById('background')
        assert(doc?.body && margin,'fixture did not open')
        await fn({reader,doc,margin})
    } finally { reader.destroy();reader.remove();URL.revokeObjectURL(source) }
}
const check = (margin, color) => {
    const style=getComputedStyle(margin)
    assert(style.backgroundColor===color,'unexpected margin color '+style.backgroundColor)
    assert(style.backgroundImage==='none','chapter image escaped into host: '+style.backgroundImage)
}
try {
    await import('../paginator.js')
    await test('opaque body color takes precedence over root', async () => {
        await run('html{background:#461923}body{background:#d4c098}',async ({margin})=>check(margin,'rgb(212, 192, 152)'))
    })
    await test('transparent body inherits root margin color',async()=>{
        for(const transparent of ['transparent','rgba(255,0,0,0)','color(srgb 1 0 0 / 0)']){
            await run('html{background:#461923}body{background:'+transparent+'}',async({margin})=>check(margin,'rgb(70, 25, 35)'))
        }
    })
    await test('transparent root and body leave host margin transparent',async()=>{
        await run('html,body{background:transparent}',async({margin})=>check(margin,'rgba(0, 0, 0, 0)'))
    })
    // Only perform a URL canary test from a loopback test server.
    if(local) for(const root of ['body','html']) await test(root+' image stays behind chapter CSP across refresh',async()=>{
        const canary=location.origin+'/canary-'+root+'-privacy.png'
        await run(root+'{background-color:#d4c098;background-image:url('+canary+')}',async({reader,doc,margin})=>{
            const element=root==='body'?doc.body:doc.documentElement
            assert(doc.defaultView.getComputedStyle(element).backgroundImage.includes(canary),'fixture URL missing')
            check(margin,'rgb(212, 192, 152)')
            reader.style.width='740px';await frame()
            reader.setAttribute('flow','scrolled');await frame()
            reader.setStyles('p{color:red}');await frame()
            reader.setAttribute('flow','paginated');await frame()
            await wait(200)
            check(margin,'rgb(212, 192, 152)')
            assert(performance.getEntriesByName(canary).length===0,'host resource timing reports blocked chapter URL')
        })
    })
    await test('inline packed background and gradient remain in chapter only',async()=>{
        const image='data:image/svg+xml,%3Csvg%20xmlns=%22http://www.w3.org/2000/svg%22%20width=%221%22%20height=%221%22%3E%3Crect%20width=%221%22%20height=%221%22%20fill=%22red%22/%3E%3C/svg%3E'
        await run('html{background:#461923}body{background:linear-gradient(red,blue),transparent url("'+image+'")}',async({doc,margin})=>{
            const style=doc.defaultView.getComputedStyle(doc.body)
            assert(style.backgroundImage.includes('linear-gradient')&&style.backgroundImage.includes('data:image/svg+xml'),'author images lost from chapter')
            check(margin,'rgb(70, 25, 35)')
        },"data:")
    })
} finally { Element.prototype.attachShadow=attach }
console.log('BG_PRIVACY_COMPLETE')
