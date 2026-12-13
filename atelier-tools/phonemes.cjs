const fs=require('node:fs');
const path=require('node:path');
const folder=path.join(__dirname,'../web/node_modules/@diffusionstudio/piper-wasm/build');
const create=require(path.join(folder,'piper_phonemize.js'));
const data=fs.readFileSync(path.join(folder,'piper_phonemize.data'));
const wasmBinary=fs.readFileSync(path.join(folder,'piper_phonemize.wasm'));
(async()=>{
  const model=await create({wasmBinary,getPreloadedPackage:()=>data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength),
    print:line=>process.stdout.write(line),printErr:line=>process.stderr.write(line+'\n')});
  model.callMain(['-l','pt-br','--input',JSON.stringify([{text:process.argv[2]}]),'--espeak_data','/espeak-ng-data']);
})();
