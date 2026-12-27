import { search, searchMatcher } from '../search.js'
import { textWalker } from '../text-walker.js'
let pass=0, fail=0
const check=(condition,label,detail)=>{if(condition){pass++;console.log('TYPO_SEARCH_PASS '+label)}else{fail++;console.error('TYPO_SEARCH_FAIL '+label+' '+JSON.stringify(detail))}}
const doc=html=>new DOMParser().parseFromString(`<html xmlns="http://www.w3.org/1999/xhtml" lang="en"><body>${html}</body></html>`,'application/xhtml+xml')
const modes=[['default',{}],['exact',{matchCase:true,matchDiacritics:true}],['accent',{matchDiacritics:true}],['case',{matchCase:true}],['whole',{matchWholeWords:true}]]
for(const [mode,opts] of modes){
    const find=searchMatcher(textWalker,opts)
    const cases=[
        ['single typographic quote','<p>First Don’t wait.</p>',"Don’t", "Don't"],
        ['double typographic quotes','<p>First “Hello” there.</p>','“Hello”','"Hello"'],
        ['non-breaking spaces','<p>First Alpha&#160;<em>Beta</em>&#8239;Gamma.</p>','Alpha\u00a0Beta\u202fGamma','Alpha Beta Gamma'],
        ['en/em/nonbreaking hyphens','<p>First Alpha—Beta–Gamma‑Delta.</p>','Alpha—Beta–Gamma‑Delta','Alpha-Beta-Gamma-Delta'],
    ]
    for(const [label,body,want,query] of cases){
        try{const results=[...find(doc(body),query)];check(results.length===1&&results[0].range.toString()===want&&results[0].excerpt.match===want,`${mode} ${label}`,results.map(r=>r.excerpt.match))}
        catch(e){check(false,`${mode} ${label} exception`,String(e))}
    }
}
for(const [mode,opts] of modes.filter(([m])=>m!=='whole')){
    const find=searchMatcher(textWalker,opts)
    try{const results=[...find(doc('<p>Alpha <em> </em> Beta</p>'),'Alpha Beta')];check(results.length===1&&results[0].range.toString()==='Alpha   Beta',`${mode} collapsed source whitespace`,results.map(r=>r.excerpt.match))}catch(e){check(false,`${mode} whitespace exception`,String(e))}
    try{const results=[...find(doc('<p>Alpha Beta</p>'),'Alpha   Beta')];check(results.length===1&&results[0].range.toString()==='Alpha Beta',`${mode} collapsed query whitespace`,results.map(r=>r.excerpt.match))}catch(e){check(false,`${mode} query whitespace exception`,String(e))}
}
const exact=searchMatcher(textWalker,{matchCase:true,matchDiacritics:true});const accent=searchMatcher(textWalker,{matchDiacritics:true});
check([...exact(doc('<p>Don’t</p>'),"don't")].length===0,'case toggle retained')
check([...exact(doc('<p>Café</p>'),'Cafe')].length===0,'diacritic toggle retained')
check([...accent(doc('<p>Café</p>'),'café')][0]?.range.toString()==='Café','case-insensitive accent-aware toggle retained')
check([...exact(doc('<p>3−2</p>'),'3-2')].length===0,'mathematical minus not conflated with hyphen')
check([...exact(doc('<p>aʼb</p>'),"a'b")].length===0,'modifier letter apostrophe not conflated')
check([...searchMatcher(textWalker,{matchWholeWords:true})(doc('<p>foobar foo</p>'),'foo')].length===1,'whole word matching retained')
try{const results=[...accent(doc('<p>İx</p>'),'x')];check(results.length===1&&results[0].range.toString()==='x','case-fold expansion preserves original offsets',results.map(r=>r.excerpt.match))}catch(e){check(false,'case-fold expansion preserves original offsets',String(e))}
// Raw range endpoints must span the whole collapsed whitespace run, even across DOM nodes.
for (const sensitivity of ['base','variant']) {
    const [result]=search(['Alpha ', '  ', 'Beta'], 'Alpha ', {sensitivity,granularity:'grapheme'})
    check(result?.excerpt.match==='Alpha   ',`${sensitivity} trailing whitespace range`,result?.excerpt)
    const [reverse]=search(['He said "hello".'], '“hello”', {sensitivity,granularity:'grapheme'})
    check(reverse?.excerpt.match==='"hello"',`${sensitivity} smart query straight text`,reverse?.excerpt)
}
check([...search(['any text'],'',{sensitivity:'variant'})].length===0,'empty query returns no result')
check([...search([], 'x', {sensitivity:'base'})].length===0,'empty text returns no result')
check([...exact(doc('<p>🌈 Don’t</p>'),"Don't")][0]?.range.toString()==='Don’t','astral prefix source offsets')
const originalSegmenter=Intl.Segmenter
try {
    Intl.Segmenter=undefined
    const [fallback]=search(['İx'], 'x', {locales:'en',sensitivity:'accent'})
    check(fallback?.excerpt.match==='x','older embedder case expansion fallback',fallback?.excerpt)
    const [ws]=search(['a ', '  ', 'b'], 'a b', {sensitivity:'variant'})
    check(ws?.excerpt.match==='a   b','older embedder whitespace mapping',ws?.excerpt)
}finally{Intl.Segmenter=originalSegmenter}
console.log(`TYPO_SEARCH_COMPLETE ${pass} ${fail}`)
