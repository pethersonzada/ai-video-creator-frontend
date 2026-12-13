// All times are fractions of a narration cue. Channels are sampled by time,
// without accumulating simulation state, so preview, seek and export agree.
export const SOUNDS = {
  ring: [.65, 740], steps: [.43, 115], slam: [.36, 85], ping: [.28, 680], knock: [.21, 155], answer: [.26, 105], current: [1.35, 63],
  gate: [.85, 78], click: [.12, 420], wake: [1.2, 145], splash: [.46, 98],
  latch: [.29, 245], breath: [.66, 118], trip: [.60, 51], spark: [.34, 930], relay: [.78, 164], wind: [1.8, 58],
};
export const STAGES = ['street', 'tunnel', 'archive', 'bridge', 'dock', 'chamber', 'room', 'hall', 'forest-path', 'desert-ruins', 'lunar-ridge', 'lab-workbench', 'reef-dock', 'relay-yard', 'relay-control'];
export const PERFORMERS = ['iris', 'brother'];
export const PROPS = ['beacon', 'radio', 'gate', 'button', 'network', 'buoy', 'hatch', 'beam', 'handhold', 'phone', 'roomdoor', 'table', 'fuse', 'fusebox'];
export const POSES = ['swim', 'brace', 'kneel', 'reach', 'stand', 'float', 'pull', 'walk', 'run', 'listen'];
const displays = ['incoming','self','connected','sister','off'];
export const MOODS = ['calm', 'worry', 'focus', 'surprise', 'relief', 'fear'];
const fx = ['current', 'contact', 'signal', 'bubbles', 'sparks'];
const vector = value => Array.isArray(value) && value.length === 3 &&
  value.every(n => Number.isFinite(n) && Math.abs(n) <= 80);
const unit = value => Number.isFinite(value) && value >= 0 && value <= 1;
const finite = value => Number.isFinite(value) && Math.abs(value) <= 30;

export function sample(keys, time) {
  if (!keys?.length) return undefined;
  if (time <= keys[0][0]) return keys[0][1];
  for (let index = 1; index < keys.length; index += 1) {
    const [end, next] = keys[index];
    if (time > end) continue;
    if (time === end) return next;
    const [start, previous] = keys[index - 1];
    const fraction = (time - start) / (end - start);
    const u = fraction * fraction * (3 - 2 * fraction);
    if (Array.isArray(previous)) return previous.map((n, i) => n + (next[i] - n) * u);
    return previous + (next - previous) * u;
  }
  return keys.at(-1)[1];
}

function track(keys, test) {
  return Array.isArray(keys) && keys.length > 0 && keys.length <= 24 &&
    keys.every((key, i) => Array.isArray(key) && key.length === 2 && unit(key[0]) &&
      (i ? key[0] > keys[i - 1][0] : key[0] === 0) && test(key[1]));
}

export function validateBlocking(beats, lineCount, sceneIndex, {identities} = {}) {
  if (!Array.isArray(beats) || beats.length !== lineCount)
    throw Error(`Cena ${sceneIndex}: forneça um acontecimento visual por fala.`);
  return beats.map((beat, i) => {
    const fail = () => { throw Error(`Cena ${sceneIndex}, acontecimento ${i + 1}: coreografia inválida.`); };
    if (!beat || typeof beat.id !== 'string' || !/^[a-z][a-z-]{1,44}$/.test(beat.id) ||
        typeof beat.action !== 'string' || !beat.action.trim() || beat.action.length > 180 ||
        !STAGES.includes(beat.stage) || !track(beat.camera?.position, vector) ||
        !track(beat.camera?.target, vector) || !Number.isFinite(beat.camera?.lens) ||
        beat.camera.lens < 26 || beat.camera.lens > 62 ||
        (beat.camera.framing !== undefined && !['full','medium'].includes(beat.camera.framing)) ||
        !Array.isArray(beat.cast) || beat.cast.length > (identities ? 4 : 2) ||
        new Set(beat.cast.map(actor => actor?.id)).size !== beat.cast.length ||
        !Array.isArray(beat.events) || beat.events.length > 16) fail();
    for (const actor of beat.cast) {
      if (!(identities ? identities.has(actor?.id) : PERFORMERS.includes(actor?.id)) || !POSES.includes(actor.pose) || !MOODS.includes(actor.mood) ||
          !track(actor.position, vector) || !track(actor.yaw, finite) ||
          (actor.gesture !== undefined && !(identities ? ['wave','point','talk','flinch'] : ['wave','point']).includes(actor.gesture)) ||
          (actor.tilt !== undefined && !track(actor.tilt, vector)) ||
          (actor.head !== undefined && !track(actor.head, vector)) ||
          (actor.poses !== undefined && !track(actor.poses, value => POSES.includes(value)))) fail();
      for (const hand of [actor.left, actor.right]) {
        if (hand !== undefined && (!track(hand.position, vector) ||
            !['fist', 'finger', 'grip'].includes(hand.shape) ||
            (hand.object !== undefined && !PROPS.includes(hand.object)) ||
            (hand.hold !== undefined && (!identities || !Array.isArray(hand.hold) || hand.hold.length!==2 ||
              !hand.hold.every(unit) || hand.hold[0]>=hand.hold[1])) ||
            (hand.contact !== undefined && (hand.object !== 'roomdoor' ||
              !Array.isArray(hand.contact) || hand.contact.length !== 2 ||
              !hand.contact.every(unit) || hand.contact[0] >= hand.contact[1])))) fail();
      }
    }
    if (beat.props !== undefined && (!Array.isArray(beat.props) || beat.props.length > PROPS.length))
      fail();
    for (const prop of beat.props ?? []) {
      if (!prop || !PROPS.includes(prop.id) || !track(prop.position, vector) ||
          (prop.spin !== undefined && !track(prop.spin, finite)) ||
          (prop.tilt !== undefined && !track(prop.tilt, vector)) ||
          (prop.display !== undefined && (prop.id !== 'phone' || !displays.includes(prop.display)))) fail();
    }
    if ((beat.button !== undefined && !track(beat.button, unit)) ||
        (beat.gate !== undefined && !track(beat.gate, unit)) ||
        (beat.power !== undefined && !track(beat.power, unit))) fail();
    for (const event of beat.events) {
      if (!event || !unit(event.at) || !Object.hasOwn(SOUNDS, event.sound) ||
          (event.effect !== undefined && (!fx.includes(event.effect) || !vector(event.position)))) fail();
    }
    return beat;
  });
}

export function timedSounds(timeline) {
  return timeline.flatMap(scene => scene.cues.flatMap(cue => (cue.blocking?.events ?? [])
    .map(event => ({ ...event, frame: cue.first + Math.min(cue.end - cue.first - 1,
      Math.round((cue.end - cue.first) * event.at)) }))));
}
