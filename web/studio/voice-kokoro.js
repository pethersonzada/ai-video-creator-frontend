export function encodeWave(samples, rate) {
  const buffer=new ArrayBuffer(44+samples.length*2);
  const view=new DataView(buffer);
  for(const [offset,label] of [[0,'RIFF'],[8,'WAVE'],[12,'fmt '],[36,'data']])
    for(let i=0;i<label.length;i++)view.setUint8(offset+i,label.charCodeAt(i));
  view.setUint32(4,buffer.byteLength-8,true);
  view.setUint32(16,16,true);
  view.setUint16(20,1,true);
  view.setUint16(22,1,true);
  view.setUint32(24,rate,true);
  view.setUint32(28,rate*2,true);
  view.setUint16(32,2,true);
  view.setUint16(34,16,true);
  view.setUint32(40,samples.length*2,true);
  for(let i=0;i<samples.length;i++)
    view.setInt16(44+i*2,Math.round(Math.max(-1,Math.min(1,samples[i]))*32767),true);
  return buffer;
}

export function startKokoro() {
  const worker=new Worker(new URL('./voice-kokoro-worker.js',import.meta.url),{type:'module'});
  return {
    predict(line,signal){
      signal.throwIfAborted();
      return new Promise((resolve,reject)=>{
        const cleanup=()=>{
          clearTimeout(timer);
          signal.removeEventListener('abort',abort);
          worker.onmessage=null;
          worker.onerror=null;
        };
        const abort=()=>{cleanup();reject(signal.reason);};
        const timer=setTimeout(()=>{cleanup();reject(Error('Tempo de síntese Kokoro excedido.'));},165_000);
        signal.addEventListener('abort',abort,{once:true});
        worker.onmessage=({data})=>{
          cleanup();
          if(data.error)reject(Error(data.error));
          else resolve(data);
        };
        worker.onerror=event=>{cleanup();reject(Error(event.message||'Falha no worker de voz.'));};
        worker.postMessage(line);
      });
    },
    close:()=>worker.terminate(),
  };
}
