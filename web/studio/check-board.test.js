import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const fixture = JSON.parse(readFileSync(new URL('./deep-signal.json', import.meta.url)));
function check(board) {
  return spawnSync(process.execPath, [fileURLToPath(new URL('./check-board.js', import.meta.url))],
    {input: JSON.stringify(board), encoding:'utf8'});
}
test('real engine accepts complete cinematic fixture', () => {
  const result = check(fixture);
  assert.equal(result.status, 0, result.stdout || result.stderr);
  assert.equal(JSON.parse(result.stdout).scenes.length, 5);
});
test('rejects missing choreography and invalid prop', () => {
  const a = structuredClone(fixture);
  delete a.scenes[0].blocking;
  assert.notEqual(check(a).status, 0);
  const b = structuredClone(fixture);
  b.scenes[0].blocking[0].props[0].id = 'unknown';
  assert.notEqual(check(b).status, 0);
});
