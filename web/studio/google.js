const KEY='avc-google-transaction-v1';
export function newProof(){return Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,'0')).join('')}
export function redirectGoogle(response,browser,storage=sessionStorage,navigate=url=>location.assign(url)){
 const url=new URL(response.url);
 if(url.origin!=='https://accounts.google.com'||url.pathname!=='/o/oauth2/v2/auth'||url.searchParams.get('state')!==response.state)throw Error('Redirecionamento Google inválido.');
 storage.setItem(KEY,JSON.stringify({browser,state:response.state,expires:Date.now()+300000}));
 navigate(url.href);
}
export function takeGoogleReturn(href=location.href,storage=sessionStorage,clean=()=>history.replaceState(null,'','/studio.html')){
 const url=new URL(href);
 if(url.pathname!=='/oauth-google.html'&&!(url.pathname==='/studio.html'&&url.searchParams.get('avc_oauth')==='1'))return null;
 clean();
 let saved;try{saved=JSON.parse(storage.getItem(KEY));}finally{storage.removeItem(KEY)}
 if(!saved||saved.expires<Date.now()||url.searchParams.get('state')!==saved.state||!url.searchParams.get('code')||url.searchParams.has('error'))throw Error('Autorização Google cancelada, inválida ou expirada. Inicie novamente.');
 return {browser:saved.browser,state:saved.state,code:url.searchParams.get('code')};
}
