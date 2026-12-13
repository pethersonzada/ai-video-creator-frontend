import { TtsSession } from '@mintplex-labs/piper-tts-web';
import phonemeData from '../node_modules/@diffusionstudio/piper-wasm/build/piper_phonemize.data?url';
import phonemeWasm from '../node_modules/@diffusionstudio/piper-wasm/build/piper_phonemize.wasm?url';
import ortWasm from '../node_modules/onnxruntime-web/dist/ort-wasm.wasm?url';
import ortSimd from '../node_modules/onnxruntime-web/dist/ort-wasm-simd.wasm?url';
import ortThreaded from '../node_modules/onnxruntime-web/dist/ort-wasm-threaded.wasm?url';
import ortSimdThreaded from '../node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.wasm?url';

const supported=new Set(['pt_BR-faber-medium','pt_BR-edresson-low']);
let currentVoice;

export async function voice(progress, requested='pt_BR-faber-medium') {
  if(!supported.has(requested))throw Error('Voz não suportada.');
  const voiceId=requested;
  if(currentVoice!==voiceId){TtsSession._instance=null;currentVoice=voiceId;}
  try {
    return await TtsSession.create({
      voiceId,
      wasmPaths: {
        onnxWasm: {
          'ort-wasm.wasm': ortWasm,
          'ort-wasm-simd.wasm': ortSimd,
          'ort-wasm-threaded.wasm': ortThreaded,
          'ort-wasm-simd-threaded.wasm': ortSimdThreaded,
        },
        piperData: phonemeData,
        piperWasm: phonemeWasm,
      },
      progress: ({ loaded, total }) => {
        if (total > 0) progress(`Baixando voz · ${Math.min(100, Math.round(100 * loaded / total))}%`);
      },
    });
  } catch (error) {
    // A failed fetch must be retryable without refreshing the editor.
    TtsSession._instance = null;
    throw new Error(`Falha ao carregar a voz local. ${error.message}`, { cause: error });
  }
}
