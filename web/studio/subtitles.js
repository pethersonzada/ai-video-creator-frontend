function stamp(seconds){
 const ms=Math.max(0,Math.round(seconds*1000));
 const pad=(n,len=2)=>String(n).padStart(len,'0');
 return pad(Math.floor(ms/3600000))+':'+pad(Math.floor(ms/60000)%60)+':'+pad(Math.floor(ms/1000)%60)+','+pad(ms%1000,3);
}
export function subtitles(timeline){
 return timeline.flatMap(s=>s.cues).filter(c=>c.text.trim()).map((c,i)=>
  (i+1)+'\n'+stamp(c.voiceStart)+' --> '+stamp(c.voiceEnd)+'\n'+(c.speaker && c.speaker!=='narrator' && c.speakerName ? c.speakerName+(c.blocking?.voice==='radio'?' (rádio)':'')+' — ' : '')+c.text+'\n').join('\n');
}
