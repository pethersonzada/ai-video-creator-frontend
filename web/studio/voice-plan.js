export const BR_VOICES = ['pf_dora','pm_alex','pm_santa'];
export const PIPER_DEFAULT = 'pt_BR-faber-medium';
export const PIPER_RETRAINED = 'piper-faber-2026';
const defaults = ['pf_dora','pm_alex','pm_santa','pf_dora'];
const styles = {
  neutral:[1,0], suspense:[.91,300], curiosity:[.97,120], urgent:[1.06,35],
  fear:[.96,220], surprise:[1.02,150], serene:[.92,210], emphasis:[.96,190],
};

export function validateVoiceDirection(value) {
  if(value===undefined)return undefined;
  if(!value || Array.isArray(value) || typeof value!=='object')throw Error('Direção de voz inválida.');
  const {delivery='neutral',pace,pauseMs,spoken}=value;
  if(!Object.hasOwn(styles,delivery) ||
    (pace!==undefined && (!Number.isFinite(pace)||pace<.82||pace>1.10)) ||
    (pauseMs!==undefined && (!Number.isInteger(pauseMs)||pauseMs<0||pauseMs>900)) ||
    (spoken!==undefined && (typeof spoken!=='string'||!spoken.trim()||spoken.length>210||
      !/^[\p{L}\p{M}\d\s.,!?;:'"’…—–-]+$/u.test(spoken)||/[\r\n]/.test(spoken))))
    throw Error('Direção de voz inválida.');
  return {delivery,pace,pauseMs,spoken:spoken?.trim()};
}

export function planSpeech(board, requested) {
  const directed=board.version===2;
  const engine=!requested||requested==='auto' ? (directed?'kokoro':PIPER_DEFAULT) : requested;
  return board.scenes.flatMap(scene=>scene.lines.map((text,i)=>{
    const beat=scene.blocking?.[i];
    const speaker=beat?.speaker;
    const director=directed?scene.shots[i].voiceDirection:undefined;
    const [pace,pauseMs]=styles[director?.delivery??'neutral'];
    const actor=board.cast?.findIndex(person=>person.id===speaker)??-1;
    const chosen=actor<0 ? (board.narratorVoice??'pm_santa') : (board.cast[actor].voiceId??defaults[actor]);
    return {text,silence:directed?scene.shots[i].silence:undefined, spoken:director?.spoken??text, speed:director?.pace??pace,
      pauseMs:director?.pauseMs??pauseMs,voiceId:engine==='kokoro'?chosen:engine};
  }));
}

// Keep punctuation in the synthesis input. Sentence boundaries control optional real
// silence. Decimal digits and abbreviations stay together for the local phonemizer.
export function vocalPhrases(text, pauseMs) {
  const clean=text.normalize('NFC').replace(/[‘’]/g,"'").replace(/[«»“”]/g,'"')
    .replace(/\bDr\.(?=\s)/gi,'Doutor').replace(/\bDra\.(?=\s)/gi,'Doutora')
    .replace(/\bSr\.(?=\s)/gi,'Senhor').replace(/\bSra\.(?=\s)/gi,'Senhora')
    .replace(/(\d)h(?=\d{2}\b)/gi,'$1 horas e ').replace(/(\d)h\b/gi,'$1 horas')
    .replace(/\s+/g,' ').trim();
  if(!pauseMs)return [clean];
  return [...new Intl.Segmenter('pt-BR',{granularity:'sentence'}).segment(clean)]
    .map(part=>part.segment.trim()).filter(Boolean);
}
