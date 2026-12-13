import test from 'node:test';
import assert from 'node:assert/strict';
import {requireProvider} from './provider.js';
test('remote providers stay disabled',()=>{assert.throws(()=>requireProvider('chatgpt'));assert.throws(()=>requireProvider('groq'));assert.equal(requireProvider('assisted').enabled,true)});
