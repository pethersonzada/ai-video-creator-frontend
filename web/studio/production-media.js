// Local durable media, accessible only through a validated account scope in this UI.
// OPFS is origin-private storage, not encrypted storage; OS/browser clearing can erase it.
export const MAX_DISK_MEDIA=512*1024*1024;
const safeId=s=>typeof s==='string'&&/^[a-z0-9-]{1,64}$/i.test(s);
export async function openMediaLibrary(accountId,storage=globalThis.navigator?.storage){
 if(!/^[a-f0-9-]{36}$/i.test(accountId??'')||!storage?.getDirectory)return null;
 const root=await storage.getDirectory(),owner=await root.getDirectoryHandle('avc-media-'+accountId,{create:true});
 async function folder(series){if(!safeId(series))throw Error('Identidade de série inválida.');return owner.getDirectoryHandle(series,{create:true});}
 function metaName(episode){if(!safeId(episode))throw Error('Identidade de episódio inválida.');return episode+'.json';}
 async function readMeta(dir,episode){try{const file=await (await dir.getFileHandle(metaName(episode))).getFile();if(file.size>1024*1024)return null;const m=JSON.parse(await file.text());return m?.name&&/^movie-[a-f0-9-]{36}\.mp4$/.test(m.name)?m:null;}catch{return null;}}
 async function writeFile(dir,name,data,signal){const h=await dir.getFileHandle(name,{create:true});const w=await h.createWritable();try{signal?.throwIfAborted();if(data instanceof Blob){const reader=data.stream().getReader();try{while(true){signal?.throwIfAborted();const {done,value}=await reader.read();if(done)break;await w.write(value);}}finally{await reader.cancel().catch(()=>{});reader.releaseLock();}}else await w.write(data);signal?.throwIfAborted();await w.close();return h;}catch(e){await w.abort().catch(()=>{});throw e;}}
 async function get(series,episode,stamp){const dir=await folder(series),m=await readMeta(dir,episode);if(!m||m.stamp!==stamp)return null;try{const movie=await (await dir.getFileHandle(m.name)).getFile();if(movie.size!==m.size)return null;return {movie,srt:m.srt,stamp,fallback:m.fallback,durable:true};}catch{return null;}}
 async function save(series,episode,record,signal){
   const dir=await folder(series),old=await readMeta(dir,episode),movie=record.movie;
   if(movie.size>MAX_DISK_MEDIA)throw Error('Vídeo excede o limite local.');
   let total=0;for await(const entry of dir.values())if(entry.kind==='file'&&entry.name.startsWith('movie-'))total+=(await entry.getFile()).size;
   if(total+movie.size-(old?.size??0)>MAX_DISK_MEDIA)throw Error('Limite de 512 MiB de mídia por série.');
   const name='movie-'+crypto.randomUUID()+'.mp4';
   try{
     const h=await writeFile(dir,name,movie,signal);
     const data={name,size:movie.size,stamp:record.stamp,srt:record.srt??'',fallback:record.fallback};
     await writeFile(dir,metaName(episode),JSON.stringify(data),signal);
     if(old?.name&&old.name!==name)await dir.removeEntry(old.name).catch(()=>{});
     return {...record,movie:await h.getFile(),durable:true};
   }catch(e){await dir.removeEntry(name).catch(()=>{});throw e;}
 }
 async function zip(series,files,writer,signal){
   const dir=await folder(series),name='series.zip',handle=await dir.getFileHandle(name,{create:true}),sink=await handle.createWritable();
   try{await writer(files,signal,sink,MAX_DISK_MEDIA+1024*1024);await sink.close();return handle.getFile();}
   catch(e){await sink.abort().catch(()=>{});throw e;}
 }
 async function removeSeries(series){if(!safeId(series))throw Error('Identidade inválida.');await owner.removeEntry(series,{recursive:true});}
 return {get,save,zip,removeSeries};
}
