export default async function handler(req,res){
if(req.method!=="POST")return res.status(405).end();
const {theme,duration}=req.body||{};
if(typeof theme!=="string"||!theme.trim()||theme.length>3000)return res.status(400).json({error:"Tema inválido"});
const key=process.env.GEMINI_API_KEY;if(!key)return res.status(503).json({error:"GEMINI_API_KEY não configurada"});
const seconds=Math.min(90,Math.max(10,Number(duration)||30));
try{
const base="https://generativelanguage.googleapis.com/v1beta/";
const headers={"Content-Type":"application/json","x-goog-api-key":key};
const listing=await fetch(base+"models?pageSize=100",{headers});
if(!listing.ok)return res.status(502).json({error:"Falha ao listar modelos Gemini: HTTP "+listing.status});
const catalog=(await listing.json()).models||[];
const names=catalog.filter(m=>m.supportedGenerationMethods?.includes("generateContent")&&/gemini/i.test(m.name)&&/flash|neon|hydrogen/i.test(m.name)&&!/image|audio|tts|live|robot|embedding|vision/i.test(m.name)).map(m=>m.name);
const preferred=process.env.GEMINI_MODEL?.replace(/^models\//,"");
if(preferred&&names.includes("models/"+preferred)){names.splice(names.indexOf("models/"+preferred),1);names.unshift("models/"+preferred)}
let r;
for(const name of names.slice(0,6)){
r=await fetch(base+name+":generateContent",{method:"POST",headers,body:JSON.stringify({systemInstruction:{parts:[{text:"Crie roteiro original em português brasileiro, gancho imediato, fatos sem invenções ou história claramente ficcional. Retorne JSON com scenes, cada cena com narration curta, setting city/forest/space, action walk/jump/stop, landmark tower/tree/planet. Use 4 a 8 cenas, cerca de 2 palavras por segundo no total. Não inclua markdown."}]},contents:[{parts:[{text:JSON.stringify({theme,seconds})}]}],generationConfig:{responseMimeType:"application/json",maxOutputTokens:4096}})};
if(r.ok||r.status!==404)break;
}
if(!r)return res.status(503).json({error:"Nenhum modelo Gemini de texto compatível disponível."});
if(!r.ok)return res.status(r.status===429?429:502).json({error:"Gemini indisponível: HTTP "+r.status});
const data=await r.json();const plan=JSON.parse(data.candidates?.[0]?.content?.parts?.map(p=>p.text||"").join("")||"{}");
const scenes=(Array.isArray(plan.scenes)?plan.scenes:[]).slice(0,8).filter(s=>typeof s.narration==="string").map(s=>({narration:s.narration.slice(0,500),setting:["city","forest","space"].includes(s.setting)?s.setting:"city",action:["walk","jump","stop"].includes(s.action)?s.action:"walk",landmark:["tower","tree","planet"].includes(s.landmark)?s.landmark:"tower"}));
if(!scenes.length)throw Error("Plano vazio");return res.json({scenes});
}catch(e){return res.status(502).json({error:"Não foi possível gerar o roteiro."})}
}