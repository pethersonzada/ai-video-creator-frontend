import { createWorld } from './world.js';

function lines(ctx, value, maxWidth) {
  const result = [];
  let line = '';
  for (const word of value.split(/\s+/)) {
    const next = line ? `${line} ${word}` : word;
    if (line && ctx.measureText(next).width > maxWidth) {
      result.push(line);
      line = word;
    } else line = next;
  }
  if (line) result.push(line);
  return result;
}

export function createComposite(canvas, board, width, height, { overlays = true, economical = false, internalWidth = width } = {}) {
  canvas.width = width;
  canvas.height = height;
  const scene = document.createElement('canvas');
  const world = createWorld(scene,board,internalWidth,Math.round(internalWidth*16/9),{economical});
  const gl = scene.getContext('webgl2');
  const assertContext = () => {
    if (!gl || gl.isContextLost()) throw new Error('Contexto WebGL perdido.');
  };
  const ctx = canvas.getContext('2d', { alpha: false });
  const unit = width / 540;
  ctx.scale(unit, unit);
  const vignette = ctx.createLinearGradient(0, 0, 0, 960);
  vignette.addColorStop(0, '#091320dc');
  vignette.addColorStop(.29, '#09132000');
  vignette.addColorStop(.62, '#09132000');
  vignette.addColorStop(1, '#091320ee');
  const colors = { ocean: '#93f5dd', space: '#d8b5ff', forest: '#d4f29a',
    desert: '#ffc385', city: '#ffc4aa', lab: '#9fffea' };
  const accent = colors[board.world];
  const title = (text, size, weight = 700) => {
    ctx.font = `${weight} ${size}px system-ui, sans-serif`;
    ctx.textBaseline = 'top';
    ctx.fillText(text, 30, 104, 475);
  };

  const captionCache=new Map();
  const cinematic=Boolean(board.character||board.duration);
  function layout(caption){
    if(captionCache.has(caption))return captionCache.get(caption);
    ctx.font='700 26px system-ui, sans-serif';
    let wrapped=lines(ctx,caption,432),font=ctx.font;
    if(wrapped.length>4){ctx.font='700 22px system-ui, sans-serif';font=ctx.font;wrapped=lines(ctx,caption,432);}
    const value={wrapped,font,widths:wrapped.map(line=>Math.min(ctx.measureText(line).width,432)),total:wrapped.join(' ').length,top:748-Math.max(0,wrapped.length-2)*20};
    captionCache.set(caption,value);return value;
  }
  function draw(action, time, phase, caption, first, speechProgress, blocking, cueProgress) {
    assertContext();
    world.frame(action, time, phase, blocking, cueProgress);
    assertContext();
    ctx.drawImage(scene, 0, 0, 540, 960);
    ctx.fillStyle = vignette;
    ctx.fillRect(0, 0, 540, 960);
    if (!overlays) return;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.font = '700 15px system-ui, sans-serif';
    const label = board.kind === 'fiction' ? 'FICÇÃO' : 'EXPLICATIVO';
    ctx.fillStyle = accent;
    ctx.fillRect(30, 74, 22, 3);
    ctx.fillText(label, 65, 65);
    ctx.fillStyle = '#fff3dd';

    if (first && (!cinematic || time < 3)) {
      let size = 42;
      ctx.font = `800 ${size}px system-ui, sans-serif`;
      let wrapped = lines(ctx, board.title, 471);
      if (wrapped.length > 3) {
        size = 34;
        ctx.font = `800 ${size}px system-ui, sans-serif`;
        wrapped = lines(ctx, board.title, 471);
      }
      wrapped.forEach((line, index) => ctx.fillText(line, 30, 101 + index * (size + 3), 471));
    } else if (!cinematic) {
      const label = board.scenes.find(item => item.action === action)?.label ?? '';
      title(label, 29);
    }

    ctx.textAlign = 'center';
    const {wrapped,font,widths,total,top}=layout(caption);
    ctx.font=font;
    ctx.fillStyle = '#111b2aef';
    ctx.beginPath();
    ctx.roundRect(35, top - 12, 470, wrapped.length * 32 + 24, 15);
    ctx.fill();
    ctx.fillStyle = '#fff8eb';
    let spoken = 0;

    wrapped.forEach((line, index) => {
      const y = top + index * 32;
      ctx.fillText(line, 270, y, 432);
      if (cinematic && speechProgress >= 0) {
        const count = Math.max(0, Math.min(line.length, Math.floor(speechProgress * total) - spoken));
        if (count) {
          const width = widths[index];
          ctx.save();
          ctx.beginPath();
          ctx.rect(270 - width / 2, y, width * count / line.length, 32);
          ctx.clip();
          ctx.fillStyle = accent;
          ctx.fillText(line, 270, y, 432);
          ctx.restore();
        }
      }
      spoken += line.length + 1;
    });
    if (board.kind === 'facts') {
      ctx.font = '600 13px system-ui, sans-serif';
      ctx.fillStyle = accent;
      ctx.fillText(`Wikipédia · curid=${board.source.pageId} · CC BY-SA`, 270, 873, 467);
    }
  }
  return { draw, stats:world.stats??(()=>({})), dispose: world.dispose };
}
