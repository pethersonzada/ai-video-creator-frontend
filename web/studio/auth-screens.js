// Separate full-page auth views; private settings are an independent sibling.
const field=(label,name,options='')=>'<label class="auth-field"><span>'+label+'</span><input name="'+name+'" '+options+'></label>';
const pass=(label,name,auto)=>'<label class="auth-field"><span>'+label+'</span><span class="auth-password"><input name="'+name+'" type="password" autocomplete="'+auto+'" minlength="12" maxlength="128" required><button type="button" data-password-toggle aria-label="Mostrar '+label.toLowerCase()+'">Mostrar</button></span></label>';
const identity=()=>field('Nome completo','display_name','autocomplete="name" minlength="2" maxlength="100" required')+field('E-mail','username','type="email" inputmode="email" autocomplete="email" maxlength="254" required');
const credentials=()=>pass('Senha','password','new-password')+pass('Confirmar senha','confirm_password','new-password')+'<p class="auth-helper">Use pelo menos 12 caracteres.</p>'+field('Código de convite','invite','type="password" autocomplete="off" maxlength="512" required');
export const authMarkup=`<div class="auth-shell" data-auth-shell>
<header class="auth-brand"><svg aria-hidden="true" viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M4 12V5h7m10 0h7v7M4 20v7h7m10 0h7v-7"/><path d="m13 10 10 6-10 6z" fill="currentColor" stroke="none"/></svg><span>AI Video Creator</span></header>
<section data-auth-view="login" aria-labelledby="auth-login-title"><div class="auth-intro"><h1 id="auth-login-title" tabindex="-1">Entrar</h1><p>Acesse seu estúdio privado.</p></div>
<form data-login novalidate>${field('E-mail ou usuário','username','inputmode="email" autocomplete="username" autocapitalize="none" spellcheck="false" maxlength="254" required')}${pass('Senha','password','current-password')}<button class="auth-primary" type="submit">Entrar</button></form>
<div class="auth-divider"><span>ou</span></div><div data-google-public><button type="button" class="auth-google" data-google-login disabled><img src="./studio-media/google-g.png" width="20" height="20" alt="">Entrar com Google</button><p class="auth-helper" data-google-status>Verificando Google…</p></div>
<p class="auth-switch">Tem um convite? <button type="button" data-auth-create>Criar conta</button></p></section>
<section data-auth-view="register" data-register hidden aria-labelledby="auth-register-title"><button class="auth-back" type="button" data-auth-back>‹ Voltar</button><div class="auth-intro"><h1 id="auth-register-title" tabindex="-1">Criar conta</h1><p>Cadastro restrito a pessoas convidadas.</p></div><form data-signup novalidate>${identity()}${credentials()}<button class="auth-primary" type="submit">Criar conta</button></form></section>
<section data-auth-view="enroll" hidden aria-labelledby="auth-enroll-title"><button class="auth-back" type="button" data-enroll-cancel>‹ Voltar</button><div class="auth-intro"><h1 id="auth-enroll-title" tabindex="-1">Concluir cadastro</h1><p data-enroll-name>Google verificado. Informe seu convite.</p></div><form data-enroll novalidate>${identity()}${credentials()}<button class="auth-primary" type="submit">Criar conta vinculada</button></form></section>
<p class="auth-feedback" role="status" aria-live="polite" data-auth-status></p>
<footer class="auth-footer"><a href="/privacidade.html" target="_blank" rel="noopener noreferrer">Privacidade</a><div data-auth-recovery></div><div data-auth-capture></div></footer></div>`;
export function mountAuthScreens(settings,{isSignedIn,isBusy,onCancelEnroll}){
 const shell=settings.querySelector('[data-auth-shell]'),views=[...shell.querySelectorAll('[data-auth-view]')],feedback=shell.querySelector('[data-auth-status]');
 let current='login',emailRegistration=false;
 const route=()=>location.hash==='#criar-conta'?'register':location.hash==='#google-convite'?'enroll':'login';
 function show(next,{focus=true,clear=true}={}){
  current=next;for(const v of views)v.hidden=v.dataset.authView!==next;
  views.find(v=>v.dataset.authView===next)?.querySelector('form').after(feedback);
  if(clear)feedback.textContent='';
  if(focus&&!isSignedIn()){window.scrollTo(0,0);views.find(v=>v.dataset.authView===next)?.querySelector('h1').focus({preventScroll:true});}
 }
 function navigate(next,replace=false){
  if(isBusy()&&!replace)return;
  const hash=next==='register'?'#criar-conta':next==='enroll'?'#google-convite':'#conta';
  if(location.hash!==hash)history[replace?'replaceState':'pushState'](null,'',hash);
  show(next);
 }
 shell.querySelector('[data-auth-create]').onclick=()=>navigate('register');
 shell.querySelector('[data-auth-back]').onclick=()=>navigate('login',true);
 shell.querySelector('[data-enroll-cancel]').onclick=()=>{if(isBusy())return;onCancelEnroll();navigate('login',true);};
 function fromHistory(){if(isSignedIn())return;const next=route();if(next==='enroll'&&current!=='enroll'){navigate('login',true);return;}if(current==='enroll'&&next!=='enroll')onCancelEnroll();show(next);}
 window.addEventListener('hashchange',fromHistory);window.addEventListener('popstate',fromHistory);
 for(const form of shell.querySelectorAll('form')){
  form.addEventListener('input',e=>{if(e.target.validity?.valid)e.target.removeAttribute('aria-invalid');});
  for(const toggle of form.querySelectorAll('[data-password-toggle]')){
   const input=toggle.previousElementSibling;toggle.onclick=()=>{const show=input.type==='password';input.type=show?'text':'password';toggle.textContent=show?'Ocultar':'Mostrar';toggle.setAttribute('aria-label',(show?'Ocultar ':'Mostrar ')+input.closest('label').firstElementChild.textContent.toLowerCase());};
   form.addEventListener('reset',()=>{input.type='password';toggle.textContent='Mostrar';toggle.setAttribute('aria-label','Mostrar '+input.closest('label').firstElementChild.textContent.toLowerCase());});
  }
  const confirm=form.elements.confirm_password;
  if(confirm){const match=()=>{const valid=!confirm.value||confirm.value===form.elements.password.value;confirm.setCustomValidity(valid?'':'As senhas não coincidem.');confirm.setAttribute('aria-invalid',String(!valid));};confirm.addEventListener('input',match);form.elements.password.addEventListener('input',match);form.addEventListener('reset',()=>{confirm.setCustomValidity('');confirm.removeAttribute('aria-invalid');});}
 }
 function validate(form){
  if(form.elements.confirm_password&&form.elements.confirm_password.value!==form.elements.password.value)form.elements.confirm_password.setCustomValidity('As senhas não coincidem.');
  if(!form.checkValidity()){const invalid=form.querySelector(':invalid'),v=invalid?.validity,label=invalid?.closest('label')?.firstElementChild?.textContent||'campo';feedback.textContent=v?.customError?invalid.validationMessage:v?.valueMissing?'Preencha '+label.toLowerCase()+'.':v?.typeMismatch?'Informe um e-mail válido.':v?.tooShort?'Use pelo menos '+invalid.minLength+' caracteres em '+label.toLowerCase()+'.':'Revise '+label.toLowerCase()+'.';invalid?.setAttribute('aria-invalid','true');invalid?.focus();invalid?.scrollIntoView({block:'nearest'});return false;}
  if(form!==shell.querySelector('[data-login]')&&!emailRegistration){feedback.textContent='Cadastro por e-mail requer a atualização autorizada do servidor.';return false;}return true;
 }
 function payload(form){const data=Object.fromEntries(new FormData(form));delete data.confirm_password;data.username=data.username.trim();if(data.display_name)data.display_name=data.display_name.trim();return data;}
 function loading(form,on){form.setAttribute('aria-busy',String(on));const submit=form.querySelector('[type=submit]');if(!submit.dataset.label)submit.dataset.label=submit.textContent;submit.disabled=on;submit.textContent=on?'Validando…':submit.dataset.label;}
 return {show,navigate,validate,payload,loading,feedback,shell,back(){if(current==='login')return false;if(isBusy())return true;onCancelEnroll();navigate('login',true);return true;},setCapability(value){emailRegistration=value===true;},reset(){for(const form of shell.querySelectorAll('form'))form.reset();navigate('login',true);},enroll(info){const form=shell.querySelector('[data-enroll]');form.reset();form.elements.username.value=info.email||'';form.elements.username.readOnly=Boolean(info.email);form.elements.display_name.value=info.name||'';navigate('enroll',true);}};
}
