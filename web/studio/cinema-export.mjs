import { chromium } from 'playwright';
import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';

const localBrowser = process.env.CINEMA_CHROMIUM;
const browser = await chromium.launch({
  ...(localBrowser ? {executablePath:localBrowser} : {channel:'chrome'}),
  args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage','--enable-precise-memory-info'],
});
const output = '../cinema-artifacts';
await fs.mkdir(output,{recursive:true});
try {
  const page = await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  const errors = [], exports = [];
  page.on('pageerror',error=>errors.push(error.message));
  page.on('console',message=>{
    const text = message.text();
    if (text.startsWith('EXPORT_')) {
      console.log(text);
      exports.push(JSON.parse(text.slice(text.indexOf(' ')+1)));
    }
  });
  if (process.env.CINEMA_VOICE_DIR) {
    const modelPath = 'https://huggingface.co/diffusionstudio/piper-voices/resolve/main/pt/pt_BR/faber/medium/';
    for(const name of ['pt_BR-faber-medium.onnx','pt_BR-faber-medium.onnx.json']){
      await page.route(modelPath + name,route=>route.fulfill({
        path:path.resolve(process.env.CINEMA_VOICE_DIR,name),
        headers:{'access-control-allow-origin':'*'},
      }));
    }
  }
  await page.goto('http://127.0.0.1:4173/studio.html#estudio',{waitUntil:'domcontentloaded'});
  const profiles = [
    {
      width:720,name:'cinema-v2-forest',title:'O último pulso',
      text:'[react] A primeira pulsação veio do chão. Lia esperou pela segunda.\n' +
        '[walk] Lia seguiu os pulsos pela trilha.\n' +
        '[meet] Alguém esperava do outro lado. Acenou.\n' +
        '[greet] Era Nilo. Lia só respirou de novo quando tocou a mão dele.',
      wave:true,
    },
    {
      width:1080,name:'cinema-v2-high',title:'O último pulso',
      text:'[react] A luz sumiu.\n[greet] Lia encontrou Nilo.',
    },
  ];
  const reports = [];
  for (const {name,...profile} of profiles) {
    exports.length = 0;
    const result = await page.evaluate(async({width,title,text,wave})=>{
      const {assisted} = await import('/studio/assisted.js');
      const {renderMovie} = await import('/studio/export.js');
      const {subtitles} = await import('/studio/subtitles.js');
      const board = assisted(title,text,{world:'forest',cinema:true}).board;
      if (wave) {
        const {validateBoard} = await import('/studio/story.js');
        const opening = board.scenes[0].blocking[0];
        opening.props = [{id:'beacon',position:[[0,[.74,0,-.25]]]}];
        opening.events = [ .26,.62 ].map(at=>({at,sound:'ping',effect:'signal',position:[.74,.86,-.25]}));
        opening.cast[0].head = [[0,[.12,.08,0]],[.45,[.24,.39,.06]],[1,[.06,.29,.03]]];
        opening.camera = {position:[[0,[1.02,1.54,2.49]],[1,[1.35,2.0,3.75]]],
          target:[[0,[.65,1.04,-.16]],[1,[.16,1.48,0]]],lens:42};
        board.scenes[2].blocking[0].cast[1].gesture='wave';
        validateBoard(board);
      }
      let srt, cues;
      const started = performance.now(), heapStart = performance.memory?.usedJSHeapSize ?? null;
      const blob = await renderMovie(board,width,()=>{},new AbortController().signal,{
        voiceId:'pt_BR-faber-medium',
        onTimeline:timeline=>{
          srt = subtitles(timeline);
          cues = timeline.flatMap(s=>s.cues.map(({text,voiceStart,voiceEnd,first,end})=>({text,voiceStart,voiceEnd,first,end})));
        },
      });
      return {
        url:URL.createObjectURL(blob),bytes:blob.size,srt,cues,
        elapsedSeconds:(performance.now()-started)/1000,
        heapDelta:heapStart===null ? null:performance.memory.usedJSHeapSize-heapStart,
      };
    },profile);
    const {url,srt,...metrics} = result;
    assert.ok(metrics.bytes>1000 && srt.includes(profile.wave?'Lia só respirou':'Lia encontrou Nilo.'));
    const event = page.waitForEvent('download');
    await page.evaluate(({url,name})=>{
      const a = document.createElement('a');a.href=url;a.download=name+'.mp4';a.click();
    },{url,name});
    await (await event).saveAs(`${output}/${name}.mp4`);
    await fs.writeFile(`${output}/${name}.srt`,srt);
    await page.evaluate(url=>URL.revokeObjectURL(url),url);
    reports.push({name,width:profile.width,...metrics,exports:[...exports]});
  }
  await fs.writeFile(`${output}/export-metrics.json`,JSON.stringify(reports,null,2));
  assert.deepEqual(errors,[]);
  console.log('PASS: 720p and 1080p browser export with Piper and SRT.');
} finally {
  await browser.close();
}
