// Kokoro's public quantized graph already calculates its decoder alignment.
// Expose that existing INT64 tensor as a second GraphProto output. The pinned
// asset hash is verified before this function sees model bytes.
export const DURATION_OUTPUT='/encoder/Gather_output_0';
const encodedOutput=Uint8Array.of(
  98,44,10,24,47,101,110,99,111,100,101,114,47,71,97,116,104,101,114,95,
  111,117,116,112,117,116,95,48,18,16,10,14,8,7,18,10,10,8,18,6,116,111,107,101,110,115,
);

function varint(bytes, offset) {
  let value=0;
  for(let index=0;index<5 && offset+index<bytes.length;index++){
    const byte=bytes[offset+index];
    value+=(byte&127)*2**(index*7);
    if(byte<128)return {value,end:offset+index+1};
  }
  throw Error('Campo ONNX inválido.');
}

function encodeLength(length) {
  const bytes=[];
  while(length>127){
    bytes.push((length%128)|128);
    length=Math.floor(length/128);
  }
  bytes.push(length);
  return bytes;
}

export function exposeDurations(model) {
  let position=0;
  while(position<model.length){
    const {value:tag,end}=varint(model,position);
    const wire=tag%8;
    if(wire===0){position=varint(model,end).end;continue;}
    if(wire===1||wire===5){position=end+(wire===1?8:4);continue;}
    if(wire!==2)break;
    const {value:length,end:start}=varint(model,end);
    const stop=start+length;
    if(!length||stop>model.length)throw Error('Grafo ONNX inválido.');
    if(tag===58){
      const size=encodeLength(length+encodedOutput.length);
      const added=encodedOutput.length+size.length-(start-end);
      const patched=new Uint8Array(model.length+added);
      patched.set(model.subarray(0,end));
      patched.set(size,end);
      patched.set(model.subarray(start,stop),end+size.length);
      patched.set(encodedOutput,end+size.length+length);
      patched.set(model.subarray(stop),stop+added);
      return patched;
    }
    position=stop;
  }
  throw Error('Grafo Kokoro indisponível.');
}
