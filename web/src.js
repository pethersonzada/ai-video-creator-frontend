import * as THREE from 'three';
const $=id=>document.getElementById(id);
const scene=new THREE.Scene(); const camera=new THREE.PerspectiveCamera(38,9/16,.1,200);
const renderer=new THREE.WebGLRenderer({antialias:true,preserveDrawingBuffer:true});renderer.setSize(720,1280);renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;renderer.outputColorSpace=THREE.SRGBColorSpace;$('stage').appendChild(renderer.domElement);
const world=new THREE.Group();scene.add(world);scene.add(new THREE.HemisphereLight(0xffe2b7,0x5368ad,2));const sun=new THREE.DirectionalLight(0xffd7a0,3);sun.position.set(-6,12,5);sun.castShadow=true;sun.shadow.mapSize.set(1024,1024);scene.add(sun);
const colors={city:[0x94c9e9,0xd6b898,0xd97755],forest:[0x263a63,0x405f55,0x365b4c],space:[0x141938,0x815ba8,0xbfa8e9]};
function mesh(g,c,x,y,z,parent=world){const m=new THREE.Mesh(g,new THREE.MeshToonMaterial({color:c}));m.position.set(x,y,z);m.castShadow=true;m.receiveShadow=true;parent.add(m);const e=new THREE.LineSegments(new THREE.EdgesGeometry(g,28),new THREE.LineBasicMaterial({color:0x202034,transparent:true,opacity:.65}));m.add(e);return m}
function sprite(){const c=document.createElement('canvas');c.width=256;c.height=384;const a=c.getContext('2d');a.lineWidth=10;a.strokeStyle='#202034';a.fillStyle='#f3b580';a.beginPath();a.arc(128,85,61,0,Math.PI*2);a.fill();a.stroke();a.fillStyle='#24243b';a.beginPath();a.arc(128,65,61,Math.PI,Math.PI*2);a.fill();a.fillRect(99,83,8,14);a.fillRect(147,83,8,14);a.beginPath();a.arc(128,105,18,0,Math.PI);a.stroke();a.fillStyle='#e65f48';a.fillRect(73,151,110,128);a.strokeRect(73,151,110,128);a.lineCap='round';for(const [x,y,x2,y2] of [[77,172,36,234],[179,172,220,234],[100,279,86,363],[155,279,169,363]]){a.beginPath();a.moveTo(x,y);a.lineTo(x2,y2);a.stroke()}const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;const m=new THREE.Mesh(new THREE.PlaneGeometry(1.6,2.4),new THREE.MeshToonMaterial({map:t,transparent:true,alphaTest:.2,side:THREE.DoubleSide}));m.position.y=1.2; m.castShadow=true;const depth=new THREE.MeshDepthMaterial({depthPacking:THREE.RGBADepthPacking,map:t,alphaTest:.2});m.customDepthMaterial=depth;return m}
let plan=[], actor,landmark,parts=[],length=30,start=0,running=false,recording=false,last=-1;
const overlay=document.createElement('canvas');overlay.width=720;overlay.height=1280;const ctx=overlay.getContext('2d');const output=document.createElement('canvas');output.width=720;output.height=1280;const out=output.getContext('2d');
function setup(){world.traverse(o=>{if(o.geometry)o.geometry.dispose();if(o.material){o.material.map?.dispose();o.material.dispose()}});world.clear();let [sky,ground,accent]=colors[$('style').value];scene.background=new THREE.Color(sky);scene.fog=new THREE.Fog(sky,15,48);mesh(new THREE.BoxGeometry(90,.2,90),ground,0,-.1,0);for(let i=0;i<24;i++){let x=(i%2?1:-1)*(3.2+(i%4)*1.2),z=-Math.floor(i/2)*3+5;if($('style').value==='forest'){mesh(new THREE.CylinderGeometry(.19,.27,2.6,8),0x6d4c39,x,1.3,z);mesh(new THREE.ConeGeometry(1.4,3,7),accent,x,3,z)}else{let h=2+(i*7%5);mesh(new THREE.BoxGeometry(2.2,h,2.5),accent,x,h/2,z);for(let j=0;j<Math.floor(h/1.3);j++)mesh(new THREE.BoxGeometry(.8,.65,.04),0xffdf8c,x,j*1.3+.8,z+1.27)}}landmark=mesh(new THREE.CylinderGeometry(.7,1,5,8),0xc2a575,0,2.5,-9);landmark.rotation.z=.14;actor=sprite();world.add(actor)}
function prepare(){parts=plan.length?plan.map(s=>s.narration):$('story').value.trim().split(/(?<=[.!?])\s+|\n+/).filter(Boolean);if(!parts.length)throw Error('Informe um roteiro.');length=Math.max(10,Math.min(90,Number($('duration').value)||30));setup();last=-1}
function caption(text){ctx.clearRect(0,0,720,1280);ctx.font='bold 36px system-ui';ctx.textAlign='center';let lines=[],line='';for(const w of text.split(' ')){if(ctx.measureText(line+' '+w).width>620&&line){lines.push(line);line=w}else line+=(line?' ':'')+w}if(line)lines.push(line);lines=lines.slice(0,5);let y=1175-lines.length*43;ctx.fillStyle='rgba(13,16,27,.83)';ctx.fillRect(30,y-35,660,lines.length*43+25);ctx.fillStyle='white';for(const l of lines){ctx.fillText(l,360,y);y+=43}}
function draw(t){let progress=Math.min(1,t/length),i=Math.min(parts.length-1,Math.floor(progress*parts.length));if(i!==last&&plan[i]){ $('style').value=plan[i].setting;setup(); if(plan[i].landmark==='planet'){world.remove(landmark);landmark=mesh(new THREE.SphereGeometry(2,32,24),0x82b7e8,0,3,-9); } else if(plan[i].landmark==='tree'){world.remove(landmark);mesh(new THREE.CylinderGeometry(.3,.4,3,8),0x6d4c39,0,1.5,-9);landmark=mesh(new THREE.SphereGeometry(1.6,12,8),0x388b57,0,3.7,-9);}} const action=plan[i]?.action;actor.position.set(action==='stop'?0:Math.sin(t*.8)*.65,1.2+Math.abs(Math.sin(t*4))*(action==='jump'?.65:.09),-progress*10);camera.position.set(4*Math.sin(progress*2.4)+2,3.1,actor.position.z+7.8);camera.lookAt(0,1.5,actor.position.z-1.4);actor.quaternion.copy(camera.quaternion);renderer.render(scene,camera);caption(parts[i]||'');out.drawImage(renderer.domElement,0,0);out.drawImage(overlay,0,0);if(running&&!recording&&i!==last&&'speechSynthesis'in window){speechSynthesis.cancel();const u=new SpeechSynthesisUtterance(parts[i]);u.lang='pt-BR';u.rate=1.12;speechSynthesis.speak(u)}last=i}
$('stage').replaceChildren(output);
let recorder,chunks=[];
function finish(){running=false;if('speechSynthesis'in window)speechSynthesis.cancel();if(recording&&recorder?.state==='recording')recorder.stop();else $('status').textContent='Prévia concluída.';$('preview').disabled=false}
function loop(now){if(running){let t=(now-start)/1000;draw(Math.min(t,length));if(t>=length)finish()}requestAnimationFrame(loop)}
function begin(record){if(running)return;try{prepare();recording=record;if(record){if(!window.MediaRecorder||!output.captureStream)throw Error('Use Chrome ou Edge para exportar.');const stream=output.captureStream(30);recorder=new MediaRecorder(stream,{mimeType:MediaRecorder.isTypeSupported('video/webm;codecs=vp9')?'video/webm;codecs=vp9':'video/webm',videoBitsPerSecond:5000000});chunks=[];recorder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)};recorder.onstop=()=>{const url=URL.createObjectURL(new Blob(chunks,{type:'video/webm'}));const a=document.createElement('a');a.href=url;a.download='historia.webm';a.click();setTimeout(()=>URL.revokeObjectURL(url),60000);stream.getTracks().forEach(t=>t.stop());$('record').disabled=false;$('status').textContent='Vídeo exportado (sem áudio).'};recorder.start();$('record').disabled=true}running=true;start=performance.now();$('preview').disabled=true;$('status').textContent=record?'Renderizando vídeo...':'Reproduzindo prévia...'}catch(e){$('status').textContent=e.message}}
$('preview').onclick=()=>begin(false);$('record').onclick=()=>begin(true);prepare();draw(0);requestAnimationFrame(loop);

$('importPlan').onclick=()=>{if(running)return;try{const data=JSON.parse($('jsonPlan').value);if(!Array.isArray(data.scenes)||!data.scenes.length||data.scenes.length>20)throw Error('Informe de 1 a 20 cenas.');const next=data.scenes.map(s=>{if(typeof s.narration!=='string'||!s.narration.trim())throw Error('Cena sem narração.');return {narration:s.narration.slice(0,500),setting:['city','forest','space'].includes(s.setting)?s.setting:'city',action:['walk','jump','stop'].includes(s.action)?s.action:'stop',landmark:['tower','tree','planet'].includes(s.landmark)?s.landmark:'tower'}});plan=next;if(Number.isFinite(data.duration))$('duration').value=Math.max(10,Math.min(90,data.duration));$('story').value=plan.map(s=>s.narration).join('\n');prepare();draw(0);$('status').textContent='Plano importado sem API. Abra a prévia ou exporte.'}catch(e){$('status').textContent=e.message}};
$('story').addEventListener('input',()=>{if(!running)plan=[]});

const apiOrigin='https://137-131-243-114.sslip.io';
let ownerToken='';
let storageBusy=false;
function storageMessage(message){$('storageStatus').textContent=message}
async function api(path,options={}){
  const r=await fetch(apiOrigin+path,{...options,cache:'no-store',credentials:'omit',redirect:'error',headers:{...options.headers,Authorization:'Bearer '+ownerToken}});
  if(!r.ok)throw Error(r.status===401?'Token inválido ou sessão encerrada.':'Armazenamento indisponível (HTTP '+r.status+').');
  return r.json();
}
async function refresh(){
  const projects=await api('/api/projects');
  $('savedProjects').replaceChildren(...projects.map(p=>new Option(p.title,String(p.id))));
}
async function storageAction(action){if(storageBusy)return;storageBusy=true;try{await action()}catch(e){storageMessage(e.message)}finally{storageBusy=false}}
$('connectStorage').onclick=()=>storageAction(async()=>{
  const next=$('ownerToken').value.trim();
  if(!next)throw Error('Informe o token.');
  ownerToken=next;$('ownerToken').value='';
  try{await api('/api/auth/status');await refresh();storageMessage('Armazenamento conectado.')}catch(e){ownerToken='';throw e}
});
$('disconnectStorage').onclick=()=>{ownerToken='';$('ownerToken').value='';$('savedProjects').replaceChildren();storageMessage('Armazenamento desconectado.')};
$('refreshProjects').onclick=()=>storageAction(async()=>{if(!ownerToken)throw Error('Conecte primeiro.');await refresh();storageMessage('Lista atualizada.')});
$('saveProject').onclick=()=>storageAction(async()=>{
  if(!ownerToken)throw Error('Conecte primeiro.');
  if(running)throw Error('Encerre a prévia antes de salvar.');
  const title=$('projectTitle').value.trim();
  if(!title)throw Error('Informe o título.');
  prepare();
  const scenes=plan.length?plan:parts.map(narration=>({narration,setting:$('style').value,action:'stop',landmark:'tower'}));
  if(scenes.length>20)throw Error('Use até 20 cenas.');
  await api('/api/projects',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({title,storyboard:{scenes,duration:length}})});
  await refresh();storageMessage('Projeto salvo.');
});
$('loadProject').onclick=()=>storageAction(async()=>{
  if(!ownerToken)throw Error('Conecte primeiro.');
  if(running)throw Error('Encerre a prévia antes de abrir.');
  const id=$('savedProjects').value;
  if(!/^\d+$/.test(id))throw Error('Selecione um projeto.');
  const data=await api('/api/projects/'+id);
  $('jsonPlan').value=JSON.stringify(data.storyboard);
  $('importPlan').click();
  $('projectTitle').value=data.title;
  storageMessage('Projeto carregado.');
});
