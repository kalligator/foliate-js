import './view.js'
const results=[]
const assert=(condition,detail)=>{if(!condition)throw Error(detail)}
const test=async(name,fn)=>{try {await fn();results.push(true);console.log('PASS '+name)} catch(e){results.push(false);console.log('FAIL '+name+': '+e.message+' '+e.stack)}}
const bounded=p=>Promise.race([p,new Promise((_,reject)=>setTimeout(()=>reject(Error('timed out')),4000))])
const withBook=async(name,fn)=>{
 const v=document.createElement('foliate-view');
 v.style.cssText='display:block;width:700px;height:520px';document.body.append(v);
 try{await bounded(v.open('./'+name)); await fn(v)}finally{try{v.close()}catch{}v.remove()}
}
for (const version of ['2.0','3.0']) await test('#186 '+version,()=>withBook('legacy-mime-'+version+'.epub',async v=>{
 await bounded(v.goTo(0)); await bounded(v.goTo(1));
 const {doc,index}=v.renderer.getContents()[0];
 assert(index===1,'legacy section displayed');assert(doc.getElementById('legacy')?.textContent==='Legacy content','legacy XHTML parsed, not raw source');
 const str=(await v.book.sections[1].createDocument()).getElementById('legacy')?.textContent;
 assert(str==='Legacy content','search/createDocument parses legacy MIME');
 if(version==='2.0') assert(doc.defaultView.getComputedStyle(doc.getElementById('legacy')).color==='rgb(12, 34, 56)','encoded CSS loaded');
}))
await test('#184 legacy wrappers',()=>withBook('metadata.epub',async v=>{
 const m=v.book.metadata;assert(m.title==='Fixture title','title');assert(m.identifier==='urn:uuid:synthetic','id');assert(m.language==='el','language');assert(m.sortAs==='Legacy sort','legacy meta');assert(JSON.stringify(m.author).includes('Author name'),'author');await bounded(v.goTo(0))
}))
await test('EPUB3 metadata/refinements regression',()=>withBook('modern.epub',async v=>{
 const m=v.book.metadata;assert(m.title==='Main title','title refinement');assert(m.subtitle==='Subtitle','subtitle refinement');assert(m.sortAs==='Modern sort','sort refinement');assert(m.modified==='2026-01-01T00:00:00Z','modified')
}))
for(const fixture of ['paths.epub','opf-path.epub'])await test('#182 '+fixture,()=>withBook(fixture,async v=>{
 const b=v.book;assert(b.sections.slice(0,5).every(s=>s.size>0),'all intended ZIP entries have nonzero sizes');assert(b.sections[5].size===0,'encoded slash must not alias archive separator')
 await bounded(v.goTo(0));
 const expected=['Literal hash','Literal percent','Unicode space','Literal space escape'];
 for(let index=1;index<=4;index++){
  const toc=b.toc[index-1],dest=b.resolveHref(toc.href);assert(dest?.index===index,'TOC path '+toc.href);
  await bounded(v.goTo(toc.href));const c=v.renderer.getContents()[0];assert(c.index===index,'displayed index '+index);assert(dest.anchor(c.doc).textContent===expected[index-1],'fragment points to intended document contents');
 }
 await bounded(v.goTo(0));const doc=v.renderer.getContents()[0].doc;
 doc.getElementById('link').click();await new Promise(r=>setTimeout(r,250));assert(v.renderer.getContents()[0].index===1,'chapter link actual click');
 assert(b.sections[1].id!==b.sections[2].id,'canonical paths differ');
}))
console.log('RESULTS '+results.filter(Boolean).length+'/'+results.length);
