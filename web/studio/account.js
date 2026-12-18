// The session is intentionally held only in this module closure, never browser storage.
export function createAccountClient(endpoint,fetcher=fetch){
  let session=null,revision=0;
  const url=new URL(endpoint);
  if(url.protocol!=='https:'&&!(url.protocol==='http:'&&['127.0.0.1','localhost'].includes(url.hostname)))throw Error('Backend seguro HTTPS obrigatório.');
  async function request(path,body,authenticated=true){
    const destination=new URL(path,url);
    if(destination.origin!==url.origin||!destination.pathname.startsWith('/api/'))throw Error('Rota inválida.');
    const epoch=revision;
    if(authenticated&&!session)throw Error('Entre na sua conta primeiro.');
    const headers={'Content-Type':'application/json'};
    if(authenticated)headers.Authorization='Bearer '+session;
    const r=await fetcher(destination,{method:body===undefined?'GET':'POST',headers,
      body:body===undefined?undefined:JSON.stringify(body),credentials:'omit',redirect:'error',cache:'no-store',referrerPolicy:'no-referrer',
      signal:AbortSignal.timeout(15000)});
    if(epoch!==revision)throw Error('Sessão alterada.');
    if(!r.ok){
      let detail;
      try{detail=(await r.json()).detail}catch{}
      if(authenticated&&r.status===401){session=null;revision++;}
      const error=Error(typeof detail==='string'?detail:'Falha no servidor (HTTP '+r.status+').');
      error.httpStatus=r.status;throw error;
    }
    const data=await r.json();
    if(epoch!==revision)throw Error('Sessão alterada.');
    return data;
  }
  async function authenticate(mode,body){
    if(session)throw Error('Encerre a sessão atual antes de entrar.');
    const epoch=++revision;
    const response=await request('/api/auth/'+mode,body,false);
    if(epoch!==revision)throw Error('Sessão alterada.');
    if(typeof response.token!=='string'||!response.token)throw Error('Sessão inválida.');
    session=response.token;
    return {username:response.username,admin:response.admin};
  }
  function accept(response){
    if(typeof response.token!=='string'||!response.token)throw Error('Sessão inválida.');
    session=response.token;revision++;
    return {username:response.username,admin:response.admin};
  }
  async function logout(){
    try{if(session)await request('/api/auth/logout',{})}
    finally{session=null;revision++;}
  }
  return {api:request,authenticate,accept,logout,hasSession:()=>Boolean(session)};
}
