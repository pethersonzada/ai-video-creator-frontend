import {exportDevice} from './device-export.js';
const el=id=>document.getElementById(id),status=el('status'),start=el('start'),cancel=el('cancel'),save=el('save'),video=el('video');
const ticket=new URLSearchParams(location.hash.slice(1)).get('ticket');
history.replaceState(null,'',location.pathname);
let board,jobId,controller,result,objectUrl,subtitleUrl;
try{
  if(!/^[A-Za-z0-9_-]{43}$/.test(ticket??''))throw Error('Abra esta produção novamente pelo aplicativo.');
  const response=await fetch('/api/device-render/redeem',{method:'POST',credentials:'omit',redirect:'error',cache:'no-store',
    headers:{'Content-Type':'application/json'},body:JSON.stringify({ticket})});
  if(!response.ok)throw Error('Autorização expirada ou indisponível. Abra novamente pelo AVC.');
  const data=await response.json();board=data.board;jobId=data.jobId;
  el('title').textContent=board.title+' · '+board.duration+' s';
  status.textContent='Storyboard recuperado. A síntese não reutiliza gravações.';start.disabled=false;
}catch(e){status.textContent=e.message;}
start.onclick=async()=>{
  if(!board||controller)return;
  start.disabled=true;cancel.hidden=false;controller=new AbortController();
  try{
    result=await exportDevice(board,m=>{status.textContent=m;console.info('AVC_DEVICE_STAGE',m);},controller.signal);
    objectUrl=URL.createObjectURL(result.file);video.src=objectUrl;video.hidden=false;save.href=objectUrl;
    save.download='avc-'+jobId+'.mp4';save.hidden=false;
    subtitleUrl=URL.createObjectURL(new Blob([result.srt],{type:'text/plain;charset=utf-8'}));
    const subtitles=el('subtitles');subtitles.href=subtitleUrl;subtitles.download='avc-'+jobId+'.srt';subtitles.hidden=false;
    el('return').hidden=false;
    status.textContent='MP4 concluído · '+(result.frames/30).toFixed(1)+' segundos. Salve o arquivo antes de fechar.';
  }catch(e){status.textContent=controller.signal.aborted?'Produção cancelada.':('Falha: '+e.message);start.disabled=false;}
  finally{controller=null;cancel.hidden=true;}
};
cancel.onclick=()=>controller?.abort();
window.addEventListener('pagehide',()=>{controller?.abort();if(objectUrl)URL.revokeObjectURL(objectUrl);if(subtitleUrl)URL.revokeObjectURL(subtitleUrl);result?.release().catch(()=>{});});
