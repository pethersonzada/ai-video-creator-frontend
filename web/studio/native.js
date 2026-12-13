// Optional Capacitor bridge. Browser never receives a persistent session store.
export const native=globalThis.Capacitor?.isNativePlatform?.()===true;
export const vault=native?globalThis.Capacitor.Plugins?.AvcNative:null;
export const nativeApp=native?globalThis.Capacitor.Plugins?.App:null;
export const nativeEndpoint=()=>import.meta.env.VITE_API_URL||'https://137-131-243-114.sslip.io';
export async function nativeReturn(href){
  if(!vault)return null;
  const u=new URL(href);
  if(u.protocol!=='com.petherson.avc:'||u.hostname!=='oauth'||u.pathname!=='/return'||u.username||u.password||u.hash)return null;
  const state=u.searchParams.get('state'),code=u.searchParams.get('code');
  if(!state||!code||state.length>128||code.length>4096)return null;
  const saved=await vault.takeOAuth({state});
  if(!saved?.browser)return null;
  return {state,code,browser:saved.browser};
}
