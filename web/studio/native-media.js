import {native,vault} from './native.js';
const chunk=256*1024;
function encode(bytes){let binary='';for(let i=0;i<bytes.length;i+=8192)binary+=String.fromCharCode(...bytes.subarray(i,i+8192));return btoa(binary);}
export async function saveVideoToGallery(blob,name,progress,signal){
 if(!native||!vault)throw Error('Galeria nativa indisponível.');
 const safe=name.replace(/[^a-zA-Z0-9_.-]/g,'-').replace(/\.mp4$/i,'').slice(0,90).replace(/\./g,'-')||'video';
 const {id}=await vault.beginVideo({size:blob.size});
 try{for(let i=0;i<blob.size;i+=chunk){signal?.throwIfAborted();const bytes=new Uint8Array(await blob.slice(i,i+chunk).arrayBuffer());await vault.appendVideo({id,data:encode(bytes)});progress?.(Math.min(1,(i+bytes.length)/blob.size));}signal?.throwIfAborted();return await vault.finishVideo({id,name:safe+'.mp4'});}
 catch(e){await vault.cancelVideo({id}).catch(()=>{});throw e;}
}
