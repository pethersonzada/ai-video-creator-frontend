import test from 'node:test';
import assert from 'node:assert/strict';
import {makeSeriesZip} from './production-zip.js';
test('store ZIP has correct CRC32, central directory and offsets',async()=>{
 const z=await makeSeriesZip([{name:'ep-1.mp4',blob:new Blob(['123456789'])},{name:'ep-1.srt',blob:new Blob(['abc'])}]);
 const b=new DataView(await z.arrayBuffer());assert.equal(b.getUint32(0,true),0x04034b50);
 assert.equal(b.getUint32(14,true),0xcbf43926);
 const e=b.byteLength-22;assert.equal(b.getUint32(e,true),0x06054b50);assert.equal(b.getUint16(e+10,true),2);
 const c=b.getUint32(e+16,true);assert.equal(b.getUint32(c,true),0x02014b50);
 const c2=c+46+b.getUint16(c+28,true);assert.equal(b.getUint32(c2+42,true),30+8+9);
});
test('ZIP rejects traversal, duplicates and cancelled requests',async()=>{
 const blob=new Blob(['a']);await assert.rejects(makeSeriesZip([{name:'../x',blob}]));
 await assert.rejects(makeSeriesZip([{name:'x',blob},{name:'x',blob}]));
 await assert.rejects(makeSeriesZip([{name:'x',blob}],AbortSignal.abort()));
});
