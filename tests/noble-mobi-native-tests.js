import {makeBook} from '../view.js'
import {MOBI} from '../mobi.js'
const te=new TextEncoder()
const txt='<html><body><p>Synthetic text Ελληνικά.</p><mbp:pagebreak/><p>Second chapter.</p></body></html>'
const encoded=te.encode(txt)
const palmDOC=raw=>{const a=[];for(let i=0;i<raw.length;i+=8){const chunk=raw.slice(i,i+8);a.push(chunk.length,...chunk)}return Uint8Array.from(a)}
const fixture=(records,compression=1,encoding=65001)=>{
 const h=new Uint8Array(280),m=new DataView(h.buffer);m.setUint16(0,compression);m.setUint16(8,records.length);m.setUint16(10,4096);h.set(te.encode('MOBI'),16);m.setUint32(20,264);m.setUint32(24,2);m.setUint32(28,encoding);m.setUint32(32,42);m.setUint32(36,6);m.setUint32(84,266);m.setUint32(88,7);h.set(te.encode('Fixture'),266);m.setUint32(108,records.length+1);m.setUint32(244,0xffffffff)
 const payload=[h,...records];const pdb=new Uint8Array(78+payload.length*8+2),v=new DataView(pdb.buffer)
 pdb.set(te.encode('BOOKMOBI'),60);v.setUint16(76,payload.length)
 let offset=pdb.length;for(let i=0;i<payload.length;i++){v.setUint32(78+i*8,offset);offset+=payload[i].length}
 return new File([pdb,...payload],'fixture.mobi')
}
for(const [compression,record] of [[1,encoded],[2,palmDOC(encoded)]]){
 const book=await makeBook(fixture([record],compression))
 try {const d=await book.sections[0].createDocument();console.assert(book.type==='mobi'&&d.body.textContent.includes('Ελληνικά')&&book.sections.length===2,'native MOBI format and content '+compression)}finally{book.destroy?.()}
}
const expectReject=async(fn,label)=>{let ok=false;try{await fn()}catch(e){ok=true}console.assert(ok,label)}
await expectReject(()=>new MOBI({unzlib:()=>{},maxRecordBytes:16}).open(fixture([encoded])),'finite text record ceiling')
await expectReject(()=>new MOBI({unzlib:()=>{},maxTextBytes:encoded.length+4}).open(fixture([encoded,encoded])),'finite aggregate ceiling')
await expectReject(()=>makeBook(fixture([Uint8Array.of(0x80)],2)),'truncated compressed native book rejected')
await expectReject(()=>new MOBI({unzlib:()=>{},maxRecordBytes:Infinity}).open(fixture([encoded])),'infinite limits not accepted')
const broken=await fixture([encoded]).arrayBuffer();new DataView(broken).setUint32(86,1)
await expectReject(()=>makeBook(new File([broken],'bad.mobi')),'bad PDB offset rejected')
