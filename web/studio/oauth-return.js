const u=new URL(location.href);
const state=u.searchParams.get('state'),code=u.searchParams.get('code');
history.replaceState(null,'','/oauth-google.html');
const msg=document.getElementById('message');
if(u.searchParams.has('error')||!state||!code||state.length>128||code.length>4096){msg.textContent='Autorização cancelada ou inválida.';}
else if(sessionStorage.getItem('avc-google-transaction-v1')){
 const query=new URLSearchParams({avc_oauth:'1',state,code});location.replace('./studio.html?'+query);
}else{
 const link=document.getElementById('return');link.href='https://ai-video-creator-pearl.vercel.app/android-oauth-return.html?'+new URLSearchParams({state,code});link.hidden=false;msg.textContent='Se você iniciou o login no Android, retorne ao aplicativo. Caso contrário, reinicie o login.';
}
