import {native} from './native.js';
export function mountUpdates({parent,recovery,isBusy}){
 const plugin=native?globalThis.Capacitor?.Plugins?.AvcUpdate:null;if(!plugin)return;
 const section=document.createElement('section');section.className='preferences-section';parent.append(section);
 const make=(tag,text,host=section)=>{const el=document.createElement(tag);el.textContent=text;host.append(el);return el;};
 make('h3','Atualizações Android');
 const version=make('p','Versão instalada: verificando…'),notice=make('p','');notice.setAttribute('role','status');
 const channel=make('select','');channel.setAttribute('aria-label','Canal de atualização');for(const c of ['experimental','stable'])channel.add(new Option(c,c));
 const checkBox=(label)=>{const l=make('label',''),i=make('input','',l);i.type='checkbox';l.append(' '+label);return i;};
 const auto=checkBox('Baixar automaticamente'),wifi=checkBox('Somente Wi-Fi');
 const history=make('p',''),notes=make('p','');notes.style.whiteSpace='pre-wrap';
 const progress=make('progress','');progress.max=1;progress.value=0;progress.hidden=true;
 const btn=(name,fn,host=section)=>{const b=make('button',name,host);b.type='button';b.onclick=fn;return b;};
 let busy=false,ready=false,available=false,settings=null,last=0,installing=false;
 const controls=()=>{check.disabled=busy;download.disabled=busy||!available||ready;install.disabled=busy||!ready||isBusy();defer.disabled=busy;channel.disabled=auto.disabled=wifi.disabled=busy;};
 const guarded=async fn=>{if(busy)return;busy=true;controls();try{await fn()}catch(e){notice.textContent=e.message||String(e)}finally{busy=false;controls()}};
 async function refresh(){settings=await plugin.settings();if(settings.pendingInstall&&!installing)lockInstall(false);version.textContent='Instalada: '+settings.versionName+' ('+settings.versionCode+')';channel.value=settings.channel;auto.checked=settings.auto;wifi.checked=settings.wifi;history.textContent=settings.history?'Histórico local: '+settings.history:'Sem atualizações registradas neste aparelho.';}
 const runDownload=async()=>{if(isBusy()){notice.textContent='Atualização disponível. Aguarde o término da operação.';return;}progress.hidden=false;notice.textContent='Baixando APK…';await plugin.download();ready=true;notice.textContent='APK verificado. Instale quando terminar a produção.';};
 async function runCheck(){
  if(isBusy()||busy||installing)return;
  await guarded(async()=>{await refresh();last=Date.now();notice.textContent='Verificando manifesto assinado…';const r=await plugin.check();ready=false;available=r.available;
   notes.textContent='Disponível: '+r.manifest.versionName+' ('+r.manifest.versionCode+')\n'+r.manifest.changelog+(r.manifest.critical?'\nAtualização crítica.':'');
   notice.textContent=available?'Nova versão disponível.':'Você está atualizado.';
   if(available&&auto.checked)await runDownload();
  });
 }
 function lockInstall(submit){
  if(installing)return;installing=true;
  const dialog=document.createElement('dialog');document.body.append(dialog);const message=make('p','Confirme ou cancele a instalação no Android antes de voltar à produção.',dialog);
  const back=btn('Cancelar instalação / voltar',async()=>{try{const state=await plugin.settings();if(state.pendingInstall)await plugin.cancelInstall();dialog.close();dialog.remove();installing=false;controls();}catch(e){message.textContent=e.message;}},dialog);
  dialog.addEventListener('cancel',e=>e.preventDefault());dialog.showModal();
  if(submit){back.disabled=true;guarded(async()=>{await plugin.install({idle:!isBusy()});ready=false;notice.textContent='Instalação enviada ao Android.';}).finally(()=>back.disabled=false);}
 }
 const check=btn('Verificar atualizações',()=>runCheck()),download=btn('Baixar / retomar',()=>guarded(runDownload)),install=btn('Instalar atualização',()=>{if(!isBusy()&&!busy&&ready)lockInstall(true);}),defer=btn('Adiar',()=>{last=Date.now();notice.textContent='Atualização adiada. Verifique novamente quando quiser.';});
 for(const control of [channel,auto,wifi])control.onchange=()=>guarded(async()=>{await plugin.configure({channel:channel.value,auto:auto.checked,wifi:wifi.checked});available=ready=false;notes.textContent='';await refresh();});
 btn('Verificar atualização do aplicativo',()=>{const d=document.createElement('dialog');document.body.append(d);const placeholder=document.createComment('update controls');section.before(placeholder);d.append(section);const close=()=>{placeholder.replaceWith(section);d.close();d.remove();};btn('Fechar',close,d);d.addEventListener('cancel',e=>{e.preventDefault();close();});d.showModal();runCheck();},recovery);
 plugin.addListener('progress',p=>{progress.hidden=false;progress.value=p.total?p.bytes/p.total:0;notice.textContent='Baixando: '+Math.floor(progress.value*100)+'%';});
 refresh().then(runCheck).catch(()=>{});setInterval(()=>{controls();if(!document.hidden&&!installing&&Date.now()-last>6*3600000)runCheck();},60000);
 document.addEventListener('visibilitychange',()=>{if(!document.hidden&&!installing&&Date.now()-last>6*3600000)runCheck();});
 controls();
}
