import { getFeed } from '../opds.js'

const atom='http://www.w3.org/2005/Atom',profile='application/atom+xml;profile=opds-catalog',acq='http://opds-spec.org/acquisition',cover='http://opds-spec.org/image',group='http://opds-spec.org/group'
const entry=(title,body='')=>`<entry><title>${title}</title>${body}</entry>`
const link=(rel,type='',href='/target',title='')=>`<link rel="${rel}" type="${type}" href="${href}" title="${title}"/>`
const feed=(entries,kind='navigation')=>getFeed(new DOMParser().parseFromString(`<feed xmlns="${atom}" xmlns:dc="http://purl.org/dc/elements/1.1/"><title>Fixture</title>${link('self',`${profile};type=feed;kind=${kind}`,'/feed')}${entries.join('')}</feed>`,'application/xml'))
const author='<author><name>Test Author</name></author>',published='<published>2026-01-01T00:00:00Z</published>'
const titles=(a=[])=>a.map(x=>x.metadata?.title??x.title).join(',')
let count=0
const assert=(condition,message)=>{if(!condition)throw Error(message);count++;console.log('OPDS_CASE',message)}
const test=()=>{
 let f=feed([entry('Acquisition catalog metadata only')],'acquisition');assert(titles(f.publications)==='Acquisition catalog metadata only','acquisition feed fallback')
 f=feed([entry('Physical',author+published)]);assert(titles(f.publications)==='Physical','Calibre-web no link or cover')
 f=feed([entry('Cover',link(cover,'image/jpeg'))]);assert(titles(f.publications)==='Cover','cover evidence alone')
 f=feed([entry('Bibliographic','<dc:identifier>urn:synthetic</dc:identifier>')]);assert(titles(f.publications)==='Bibliographic','bibliographic metadata')
 f=feed([entry('Entry link',link('alternate',`${profile};type=entry`))]);assert(titles(f.publications)==='Entry link','Atom alternate entry')
 f=feed([entry('Nav',link('subsection',profile,'/catalog')+link(cover,'image/png','/icon'))],'acquisition');assert(titles(f.navigation)==='Nav'&&f.navigation[0].href==='/catalog','explicit navigation over image/feed kind')
 f=feed([entry('Digital',link(acq,'application/epub+zip')),entry('Nav',link('subsection',profile)),entry('Physical',author+published)]);assert(titles(f.publications)==='Digital,Physical'&&titles(f.navigation)==='Nav','root mixed collections')
 const groupLink=link(group,profile,'/group','Mixed collection')
 f=feed([entry('Group physical',groupLink+author+published),entry('Group nav',groupLink+link('subsection',profile,'/nav'))]);assert(f.groups.length===1&&titles(f.groups[0].publications)==='Group physical'&&titles(f.groups[0].navigation)==='Group nav'&&f.groups[0].metadata.title==='Mixed collection','named mixed group split')
 f=feed([entry('Nav untyped',link('alternate','application/atom+xml','/feed2'))]);assert(titles(f.navigation)==='Nav untyped'&&f.navigation[0].href==='/feed2','legacy navigation fallback')
 f=feed([entry('Digital with browse link',link(acq,'application/epub+zip')+link('subsection',profile))]);assert(titles(f.publications)==='Digital with browse link','acquisition precedence')
 f=feed([entry('Author category',author+link('subsection',profile))]);assert(titles(f.navigation)==='Author category','author category remains navigation')
 f=feed([]);assert(f.navigation.length===0&&!f.publications,'empty feed compatibility')
 f=feed([entry('Legacy cover',link('x-stanza-cover-image','image/jpeg'))]);assert(titles(f.publications)==='Legacy cover','legacy cover relation')
 f=feed([entry('Preview',link('preview','application/epub+zip'))]);assert(titles(f.publications)==='Preview','preview relation unchanged')
}
try{test();console.log('OPDS_PUBLICATIONS_COMPLETE',count,0)}catch(e){console.error(e.message,e.stack);console.log('OPDS_PUBLICATIONS_COMPLETE',count,1)}
