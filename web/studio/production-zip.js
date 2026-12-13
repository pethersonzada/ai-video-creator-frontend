// Store-mode ZIP (no recompression of MP4), no third-party library or full-file copies.
const table=Uint32Array.from({length:256},(_,i)=>{let c=i;for(let j=0;j<8;j++)c=c&1?0xedb88320^(c>>>1):c>>>1;return c>>>0;});
async function crc32(blob,signal){
 let crc=0xffffffff;const reader=blob.stream().getReader();
 try{while(true){signal?.throwIfAborted();const {value,done}=await reader.read();if(done)break;for(const byte of value)crc=table[(crc^byte)&255]^(crc>>>8);}}
 finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
 return (crc^0xffffffff)>>>0;
}
const header=n=>{const bytes=new Uint8Array(n),v=new DataView(bytes.buffer);return {bytes,u16:(o,x)=>v.setUint16(o,x,true),u32:(o,x)=>v.setUint32(o,x,true)};};
export const MAX_SESSION_MEDIA=192*1024*1024;
export async function makeSeriesZip(files,signal,writer=null,maxBytes=MAX_SESSION_MEDIA+1024*1024){
 if(!Array.isArray(files)||!files.length||files.length>20)throw Error('Arquivos inválidos.');
 let total=0,offset=0,centralSize=0;const local=[],central=[],names=new Set();
 for(const {name,blob} of files){
  if(typeof name!=='string'||!(/^[a-z0-9][a-z0-9_.-]{0,95}$/i.test(name))||names.has(name)||!(blob instanceof Blob))throw Error('Nome ou arquivo inválido.');
  names.add(name);total+=blob.size;if(total>maxBytes)throw Error('Limite local do ZIP excedido.');
  const n=new TextEncoder().encode(name),crc=await crc32(blob,signal);
  const l=header(30);l.u32(0,0x04034b50);l.u16(4,20);l.u16(6,0x800);l.u16(12,33);l.u32(14,crc);l.u32(18,blob.size);l.u32(22,blob.size);l.u16(26,n.length);
  if(writer){await writer.write(l.bytes);await writer.write(n);const reader=blob.stream().getReader();try{while(true){signal?.throwIfAborted();const {value,done}=await reader.read();if(done)break;await writer.write(value);}}finally{await reader.cancel().catch(()=>{});reader.releaseLock();}}
  else local.push(l.bytes,n,blob);
  const c=header(46);c.u32(0,0x02014b50);c.u16(4,20);c.u16(6,20);c.u16(8,0x800);c.u16(14,33);c.u32(16,crc);c.u32(20,blob.size);c.u32(24,blob.size);c.u16(28,n.length);c.u32(42,offset);
  central.push(c.bytes,n);centralSize+=46+n.length;offset+=30+n.length+blob.size;
 }
 signal?.throwIfAborted();
 const end=header(22);end.u32(0,0x06054b50);end.u16(8,files.length);end.u16(10,files.length);end.u32(12,centralSize);end.u32(16,offset);
 if(writer){for(const part of central)await writer.write(part);await writer.write(end.bytes);return;}
 return new Blob([...local,...central,end.bytes],{type:'application/zip'});
}
