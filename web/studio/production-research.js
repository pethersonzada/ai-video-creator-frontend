// Explicit public lookup; only the user-selected article title goes to Wikipedia.
export async function lookupEvidence(topic,signal,fetcher=fetch){
 topic=topic.trim();if(topic.length<2||topic.length>180)throw Error('Informe o título de um artigo.');
 const params=new URLSearchParams({action:'query',format:'json',formatversion:'2',origin:'*',prop:'extracts|info|pageprops',exintro:'1',explaintext:'1',redirects:'1',titles:topic});
 const r=await fetcher('https://pt.wikipedia.org/w/api.php?'+params,{credentials:'omit',referrerPolicy:'no-referrer',signal:AbortSignal.any([signal,AbortSignal.timeout(12000)])});
 if(!r.ok)throw Error('Consulta à Wikipédia indisponível.');
 const p=(await r.json()).query?.pages?.[0];
 if(!Number.isSafeInteger(p?.pageid)||p.pageid<=0||!Number.isSafeInteger(p.lastrevid)||p.lastrevid<=0||p.pageprops?.disambiguation!==undefined||typeof p.extract!=='string'||!p.extract.trim())throw Error('Artigo ausente ou ambíguo. Informe um título exato.');
 return {pageId:p.pageid,revision:p.lastrevid,title:p.title.slice(0,180),excerpt:p.extract.slice(0,1800)};
}
