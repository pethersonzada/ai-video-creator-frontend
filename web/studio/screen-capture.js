import {native,vault} from './native.js';

// Capture mode is explicit and device-local. Never display an editable secret
// or an invitation code until the native window reports FLAG_SECURE again.
export function mountScreenCapture(settings,preferences){
  if(!native||typeof vault?.screenCapture!=='function')return;
  const fields='input[type=password],input[name=password],input[name=confirm_password],input[name=invite],input[data-avc-secret]';
  const sensitiveActions='[data-password-toggle],.avc-password-toggle,[data-invite]';
  const all=()=>[...settings.querySelectorAll(fields)];
  const code=settings.querySelector('[data-code]');
  let allowed=false,pending=null,guard=true,locked=false,busy=false,initialized=false,message='';
  const controls=[];
  for(const host of [settings.querySelector('[data-auth-capture]'),preferences]){
    const box=document.createElement('div');box.className='screen-capture-preference';
    const label=document.createElement('label'),toggle=document.createElement('input');toggle.type='checkbox';toggle.style.width='auto';toggle.disabled=true;toggle.dataset.screenCapture='';label.append(toggle,' Permitir capturas de tela');
    const status=document.createElement('p');status.setAttribute('role','status');
    const resume=document.createElement('button');resume.type='button';resume.textContent='Retomar capturas';resume.hidden=true;
    box.append(label,status,resume);host.append(box);controls.push({toggle,status,resume});
    toggle.onchange=()=>void change(toggle.checked);
    resume.onclick=()=>void change(true);
  }
  function render(nextMessage){
    if(nextMessage!==undefined)message=nextMessage;
    for(const {toggle,status,resume} of controls){
      toggle.checked=pending??allowed;toggle.disabled=!initialized||busy;
      toggle.setAttribute('aria-busy',String(busy));
      resume.hidden=!allowed||!guard;resume.disabled=busy;
      status.textContent=message||(pending!==null?'Aplicando preferência…':allowed?(guard?'Capturas pausadas para proteger credenciais.':'Capturas e gravações permitidas; credenciais protegidas ao editar.'):'Capturas e gravações bloqueadas.');
    }
  }
  function secureFields(lock){
    locked=lock;
    for(const input of all()){
      if(lock){
        if(!input.hasAttribute('data-avc-capture-lock')){
          input.dataset.avcCaptureLock=input.readOnly?'original':'capture';
        }
        input.type='password';input.readOnly=true;
      }else if(input.hasAttribute('data-avc-capture-lock')){
        if(input.dataset.avcCaptureLock==='capture')input.readOnly=false;
        delete input.dataset.avcCaptureLock;
      }
    }
    if(code)code.hidden=lock;
  }
  const hasSecret=()=>all().some(i=>i.value.length>0);
  // Wait for the masked/locked DOM to be drawn before dropping FLAG_SECURE.
  const painted=()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
  async function change(next){
    if(busy)return false;
    pending=next;busy=true;render('');
    try{
      if(next){
        if(hasSecret()){
          const result=await vault.screenCapture({allowed:true,sensitive:true});
          if(result.protected!==true)throw Error('Proteção indisponível');
          allowed=result.allowed===true;guard=true;secureFields(false);
          render('Limpe ou envie as credenciais antes de retomar as capturas.');
          return false;
        }
        if(document.activeElement?.matches(fields))document.activeElement.blur();
        secureFields(true);
        await painted();
        const result=await vault.screenCapture({allowed:true,sensitive:false});
        allowed=result.allowed===true;guard=result.protected!==false;
        if(!allowed)throw Error('Preferência não aplicada');
      }else{
        const result=await vault.screenCapture({allowed:false,sensitive:true});
        if(result.protected!==true)throw Error('Proteção indisponível');
        if(result.allowed!==false)throw Error('Preferência não aplicada');
        allowed=false;guard=true;secureFields(false);
      }
      return true;
    }catch{
      // Leave inputs inaccessible until native protection is confirmed.
      guard=true;secureFields(true);
      try{const result=await vault.screenCapture({sensitive:true});if(result.protected!==true)throw Error('Proteção indisponível');allowed=result.allowed===true;secureFields(false);}
      catch{initialized=false;}
      render('Não foi possível alterar a proteção. Tente novamente.');
      return false;
    }finally{pending=null;busy=false;render();}
  }
  async function protect(){
    if(busy||!initialized)return false;
    if(!locked&&guard)return true;
    busy=true;render();
    try{
      const result=await vault.screenCapture({sensitive:true});
      if(result.protected!==true)throw Error('Proteção indisponível');
      allowed=result.allowed===true;guard=true;
      // Keep fields locked across the next compositor frames after native ACK.
      await painted();
      secureFields(false);return true;
    }catch{guard=true;secureFields(true);return false;}
    finally{busy=false;render();}
  }
  // Capture-phase interception ensures the existing reveal/invite action is
  // never invoked while the window is unprotected. Re-entry after ACK is safe.
  settings.addEventListener('click',event=>{
    const action=event.target.closest?.(sensitiveActions);
    const field=event.target.closest?.(fields);
    if(!locked||(!action&&!field))return;
    event.preventDefault();event.stopImmediatePropagation();
    if(busy||!initialized)return;
    void protect().then(ok=>{if(ok){if(action)action.click();else{field.focus();}}});
  },true);
  settings.addEventListener('focusin',event=>{
    if(locked&&event.target.matches(fields)&&!busy&&initialized){
      const input=event.target;input.blur();
      void protect().then(ok=>{if(ok)input.focus();});
    }
  },true);
  // Dynamically created provider fields are locked before their first paint.
  const dynamic=new MutationObserver(()=>{if(locked)secureFields(true);});
  dynamic.observe(settings,{childList:true,subtree:true});
  // A successful login/logout clears the password fields in the auth flow.
  // Restore the stored opt-in once the new account state has settled.
  new MutationObserver(()=>{
    if(initialized&&allowed&&guard&&!busy&&!hasSecret())void change(true);
  }).observe(document.body,{attributes:true,attributeFilter:['data-account']});
  secureFields(true);
  void (async()=>{
    try{
      const initial=await vault.screenCapture({sensitive:true});
      if(initial.protected!==true)throw Error('Proteção indisponível');
      allowed=initial.allowed===true;initialized=true;
      if(allowed)await change(true);else{secureFields(false);render();}
    }catch{render('Proteção de tela indisponível.');}
  })();
}
