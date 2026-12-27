import { search, searchMatcher } from '../search.js'
import { textWalker } from '../text-walker.js'
let pass=0,fail=0
const check = (v, label, actual) => {
    if (v) {pass++; console.log('SEARCH_CONTEXT_PASS '+label)}
    else {fail++; console.error('SEARCH_CONTEXT_FAIL '+label+': '+JSON.stringify(actual))}
}
for (const opts of [{sensitivity:'variant'}, {sensitivity:'base'}]) {
    const [r] = search(['One ', 'bright', ' day'], 'bright',opts)
    check(r.excerpt.pre==='One ' && r.excerpt.post===' day', 'inline context '+opts.sensitivity,r.excerpt)
    const [long] = search(['A'.repeat(60),'B'.repeat(10),'needle','C'.repeat(20),'D'.repeat(50)],'needle',opts)
    check(long.excerpt.pre==='…'+'A'.repeat(40)+'B'.repeat(10) &&
        long.excerpt.post==='C'.repeat(20)+'D'.repeat(30)+'…','bounded context '+opts.sensitivity,long.excerpt)
    const [ws] = search(['one ', '\n ', 'needle','\t ',' two'],'needle',opts)
    check(ws.excerpt.pre==='one ' && ws.excerpt.post===' two','whitespace '+opts.sensitivity,ws.excerpt)
    const [exact] = search(['a'.repeat(50),'needle','b'.repeat(50)],'needle',opts)
    check(exact.excerpt.pre==='a'.repeat(50) && exact.excerpt.post==='b'.repeat(50),'exact context budget '+opts.sensitivity,exact.excerpt)
}
const doc=new DOMParser().parseFromString('<html xmlns="http://www.w3.org/1999/xhtml" lang="ja"><body><p>庭に<ruby>\n<rb>麦</rb>\n<rt>むぎ</rt>\n</ruby>が育つ。</p></body></html>','application/xhtml+xml')
for (const opts of [{},{matchCase:true,matchDiacritics:true}]) {
    const find=searchMatcher(textWalker,opts)
    const [result]=find(doc,'麦')
    check(result?.excerpt.pre.includes('庭に') && result?.excerpt.post.includes('が育つ。'),'ruby surrounding sentence',result?.excerpt)
    check(result?.range.toString()==='麦','ruby base range',result?.range.toString())
    const [annotation]=find(doc,'むぎ')
    check(annotation?.range.toString()==='むぎ','annotation remains searchable',annotation?.range.toString())
}
console.log('SEARCH_CONTEXT_COMPLETE '+pass+' '+fail)
