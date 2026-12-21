// The session is intentionally held only in this module closure, never browser storage.
export function createAccountClient(endpoint,fetcher=fetch,vault=null){
  let session=null,revision=0;
  const url=new URL(endpoint);
  if(url.protocol!=='https:'&&!(url.protocol==='http:'&&['127.0.0.1','localhost'].includes(url.hostname)))throw Error('Backend seguro HTTPS obrigatório.');
  async function request(path,body,authenticated=true,{idempotencyKey}={}){
    const destination=new URL(path,url);
    if(destination.origin!==url.origin||!destination.pathname.startsWith('/api/'))throw Error('Rota inválida.');
    const epoch=revision;
    // These two anonymous GETs contain no session data and never change auth state.
    const publicMetadata=!authenticated&&body===undefined&&!destination.search&&['/api/auth/capabilities','/api/auth/google/status'].includes(destination.pathname);
    const ensureCurrent=()=>{if(!publicMetadata&&epoch!==revision)throw Error('Sessão alterada.');};
    if(authenticated&&!session)throw Error('Entre na sua conta primeiro.');
    const headers={'Content-Type':'application/json'};
    if(authenticated)headers.Authorization='Bearer '+session;
    if(idempotencyKey!==undefined){
      if(!authenticated||body===undefined||!['/api/jobs','/api/production/jobs'].includes(destination.pathname)||destination.search||typeof idempotencyKey!=='string'||!(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(idempotencyKey)))throw Error('Chave de idempotência inválida.');
      headers['Idempotency-Key']=idempotencyKey;
    }
    const r=await fetcher(destination,{method:body===undefined?'GET':'POST',headers,
      body:body===undefined?undefined:JSON.stringify(body),credentials:'omit',redirect:'error',cache:'no-store',referrerPolicy:'no-referrer',
      signal:AbortSignal.timeout(15000)});
    ensureCurrent();
    if(!r.ok){
      let detail;
      try{detail=(await r.json()).detail}catch{}
      ensureCurrent();
      if(authenticated&&r.status===401){session=null;revision++;await (vault?.clearStoredSession?vault.clearStoredSession():vault?.clearSession())?.catch(()=>{});}
      const error=Error(typeof detail==='string'?detail:'Falha no servidor (HTTP '+r.status+').');error.httpStatus=r.status;throw error;
    }
    const data=await r.json();
    ensureCurrent();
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
    finally{session=null;revision++;await vault?.clearSession().catch(()=>{});}
  }
  async function persist(){if(vault&&session)await vault.saveSession({token:session});}
  async function restore(){if(!vault)return null;const stored=await vault.readSession();if(typeof stored?.token!=='string'||!stored.token)return null;session=stored.token;revision++;try{return await request('/api/auth/status')}catch(e){session=null;revision++;await (vault.clearStoredSession?vault.clearStoredSession():vault.clearSession()).catch(()=>{});throw e;}}
  return {api:request,authenticate,accept,logout,persist,restore,hasSession:()=>Boolean(session)};
}
