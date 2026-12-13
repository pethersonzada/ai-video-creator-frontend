// Same validation as the browser, without opening WebGL or executing model code.
import { validateBoard } from './story.js';
import { readFileSync } from 'node:fs';
try {
  const raw = JSON.parse(readFileSync(0, 'utf8'));
  const board = validateBoard(raw);
  if (board.version !== 2 && (board.kind !== 'fiction' || board.duration !== 65 || !board.character ||
      board.scenes.length !== 5 || board.scenes.map(s => s.action).join(',') !== 'arrive,search,reach,reveal,leave' ||
      board.scenes.some(s => !s.direction || !s.blocking || s.lines.length < 3)))
    throw Error('Forneça cinco cenas de ficção em 65 segundos, personagem, direção e um beat por fala.');
  process.stdout.write(JSON.stringify(board));
} catch (error) {
  process.stdout.write(error.message.slice(0, 300));
  process.exitCode = 1;
}
