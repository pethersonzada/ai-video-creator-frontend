import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { chromium } from 'playwright';

const output = '../cinema-artifacts';
await fs.mkdir(output,{recursive:true});
const browser = await chromium.launch({
  executablePath:process.env.CINEMA_CHROMIUM,
  args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage','--enable-precise-memory-info'],
});
try {
  const page = await browser.newPage({ viewport:{width:390,height:844},deviceScaleFactor:1,isMobile:true,hasTouch:true });
  const errors = [];
  page.on('pageerror',error=>errors.push(error.message));
  await page.goto('http://127.0.0.1:4173/studio.html#estudio',{waitUntil:'domcontentloaded'});
  const result = await page.evaluate(async()=>{
    const { assisted } = await import('/studio/assisted.js');
    const { createComposite } = await import('/studio/composite.js');
    const { createCutout } = await import('/studio/cinema-cutout.js');
    const board = assisted('O sinal desaparecido','[react] A luz se acendeu no horizonte.\n[walk] O explorador seguiu o sinal.\n[meet] Encontrou alguém no caminho.\n[greet] Apertou a mão de quem o esperava.',{
      world:'forest',cinema:true,duration:45,
    }).board;
    const contactBoard = assisted('A última ligação','[ring] O celular tocou.\n[answer] Caio atendeu.\n[door] Abriu a porta.\n[run] Ele correu pelo corredor.',{
      world:'city',cinema:true,duration:45,
    }).board;
    const pixelDelta = (a,b)=> {
      let max=0;
      for(let i=0;i<a.length;i++)max=Math.max(max,Math.abs(a[i]-b[i]));
      return max;
    };
    const styles = ['legacy','skinned','cutout','hybrid'];
    const results = [];
    for (const style of styles) {
      const canvas = document.createElement('canvas');
      const composite = createComposite(canvas,board,360,640,{overlays:false,characterStyle:style,cutoutFactory:style==='cutout' ? createCutout : undefined});
      const draw = (index,u)=> {
        const scene = board.scenes[index];
        composite.draw(scene.action,2+index*3+u,.5,scene.lines[0],false,.5,scene.blocking[0],u);
      };
      try {
        const frames = [];
        for (const index of [0,1,2,3]) {
          draw(index,.48);
          frames.push({index,stats:composite.stats(),png:canvas.toDataURL()});
        }
        draw(0,.48);
        const startPixels = canvas.getContext('2d').getImageData(0,0,360,640).data;
        const tick = [];
        const startHeap = performance.memory?.usedJSHeapSize ?? null;
        for (let i=0;i<36;i++) {
          const start = performance.now();
          draw(1,(i+1)/37);
          // Readback makes this a comparable CPU + software raster workload.
          canvas.getContext('2d').getImageData(180,320,1,1);
          tick.push(performance.now()-start);
        }
        tick.sort((a,b)=>a-b);
        const heapDelta = startHeap === null ? null : performance.memory.usedJSHeapSize - startHeap;
        draw(0,.48);
        const seekDelta = pixelDelta(startPixels, canvas.getContext('2d').getImageData(0,0,360,640).data);
        results.push({style,frames,heapDelta,medianMs:tick[18],p95Ms:tick[34],seekDelta});
      } finally {
        composite.dispose();
      }
    }
    const legacyCanvas = document.createElement('canvas');
    const contactComposite = createComposite(legacyCanvas,contactBoard,270,480,{overlays:false,economical:true});
    const contacts=[];
    try {
      for (const [i,u] of [[1,.48],[1,.78],[2,.18],[2,.26],[2,.34],[2,.42],[2,.50],[2,.56],[2,.62]]) {
        const scene=contactBoard.scenes[i];
        const beat=scene.blocking[0];
        contactComposite.draw(scene.action,2+i*3+u,.5,scene.lines[0],false,.5,beat,u);
        contacts.push({i,u,...contactComposite.stats(),...((i===2||u===.78)&&{png:legacyCanvas.toDataURL()})});
      }
    } finally {
      contactComposite.dispose();
    }
    return {results,contacts,heapAvailable:Boolean(performance.memory)};
  });

  for (const style of result.results) {
    for (const frame of style.frames) {
      assert.ok(frame.stats.calls>0);
      if (frame.stats.framing) {
        assert.ok(frame.stats.framing.maxX<=.87&&frame.stats.framing.maxY<=.89);
      }
      await fs.writeFile(`${output}/acting-${style.style}-${frame.index}.png`,Buffer.from(frame.png.split(',')[1],'base64'));
      delete frame.png;
    }
  }
  for (const frame of result.contacts) {
    if (!frame.png) continue;
    const subject=frame.i===1?'phone':'door';
    await fs.writeFile(`${output}/acting-${subject}-${frame.u}.png`,Buffer.from(frame.png.split(',')[1],'base64'));
    delete frame.png;
  }
  await fs.writeFile(`${output}/acting-metrics.json`,JSON.stringify(result,null,2));
  assert.deepEqual(errors,[]);
  for(const style of result.results) {
    assert.ok(style.seekDelta <= (style.style==='cutout' ? 1 : 0), `Reverse seek changed ${style.style}: ${style.seekDelta}`);
  }
  for(const contact of result.contacts) {
    assert.ok(contact.contactError < .035, `Contact gap at scene ${contact.i}, u=${contact.u}: ${contact.contactError}`);
  }
  console.log('PASS: four render variants, reverse seek, mobile viewport, portrait framing and nine contact samples.');
} finally {
  await browser.close();
}
