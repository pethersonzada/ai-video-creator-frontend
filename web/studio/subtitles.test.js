import test from 'node:test';
import assert from 'node:assert/strict';
import {subtitles} from './subtitles.js';
test('SRT uses real voice timestamps',()=>assert.match(subtitles([{cues:[{voiceStart:1.25,voiceEnd:3.5,text:'Teste'}]}]),/00:00:01,250 --> 00:00:03,500/));
