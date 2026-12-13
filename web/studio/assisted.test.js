import test from 'node:test';
import assert from 'node:assert/strict';
import {assisted, inferAction, phonePilot} from './assisted.js';
import {sample} from './blocking.js';
test('pilot uses validated phone, door and running keyframes',()=>{
 const b=phonePilot();assert.equal(b.duration,75);
 const beats=b.scenes.flatMap(s=>s.blocking);
 assert.equal(beats.length,11);
 const answer=beats[1], door=beats[5], run=beats[6];
 assert.deepEqual(sample(answer.cast[0].right.position,1),sample(answer.props.find(p=>p.id==='phone').position,1));
 assert.equal(sample(door.gate,0),0);assert.equal(sample(door.gate,1),1);
 assert.notDeepEqual(sample(run.cast[0].position,0),sample(run.cast[0].position,1));
 assert.equal(run.cast[0].pose,'run');
});
test('plain text action vocabulary and rejection',()=>{
 assert.equal(inferAction('Ela abriu a porta.'),'door');
 assert.equal(inferAction('[run] Correu.'),'run');
 assert.equal(inferAction('O sol nasceu.'),'react');
 assert.throws(()=>assisted('Tema','Uma frase.'));
 assert.throws(()=>assisted('Tema','a'.repeat(181)+'\nOutra.'));
 const {known,total,board}=assisted('Teste','O telefone tocou.\nEla atendeu.');
 assert.equal(known,2);assert.equal(total,2);assert.equal(board.scenes.length,2);
});
