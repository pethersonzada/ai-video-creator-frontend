// Hosted inference cannot be enabled until provider authorization and billing constraints are verified server-side.
export const providers=Object.freeze([
 {id:'assisted',kind:'local',enabled:true},
 {id:'procedural',kind:'local',enabled:true},
 {id:'chatgpt',kind:'remote',enabled:false,reason:'Aguardando autorização oficial'},
 {id:'groq',kind:'remote',enabled:false,reason:'Sem credencial de plano gratuito verificada'},
 {id:'openrouter',kind:'remote',enabled:false,reason:'Sem credencial e licença do modelo verificadas'}
]);
export function requireProvider(id){
 const provider=providers.find(p=>p.id===id);
 if(!provider?.enabled)throw Error(provider?.reason??'Provedor desconhecido');
 return provider;
}
