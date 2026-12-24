// Optional Capacitor bridge. Browser never receives a persistent session store.
export const native=globalThis.Capacitor?.isNativePlatform?.()===true;
export const vault=native?globalThis.Capacitor.Plugins?.AvcNative:null;
export const nativeApp=native?globalThis.Capacitor.Plugins?.App:null;
export const nativeEndpoint=()=>import.meta.env.VITE_API_URL||'https://137-131-243-114.sslip.io';
export async function nativeReturn(href){
  if(!vault)return null;
  const u=new URL(href);
  if(!isAndroidReturn(u))return null;
  const state=u.searchParams.get('state'),code=u.searchParams.get('code');
  if(u.searchParams.getAll('state').length!==1||u.searchParams.getAll('code').length!==1||!state||!code||!/^[A-Za-z0-9_-]{43,128}$/.test(state)||code.length>4096||u.searchParams.has('error'))return null;
  const saved=await vault.takeOAuth({state});
  if(!saved?.browser)return null;
  return {state,code,browser:saved.browser};
}

export function isAndroidReturn(u){return (u.origin==='https://foreword.vercel.app'||u.origin==='https://ai-video-creator-pearl.vercel.app')&&u.pathname==='/android-oauth-return.html'&&!u.username&&!u.password&&!u.hash;}
