export const SETS = ['street', 'tunnel', 'archive', 'bridge', 'surface'];
export const PROPS = ['beacon', 'gate', 'transmitter', 'buoy', 'debris', 'pillar'];
export const EXPRESSIONS = ['calm', 'worry', 'focus', 'surprise', 'relief'];
export const EFFECTS = ['dust', 'bubbles', 'sparks', 'current'];
export const SOUNDS = ['ping', 'metal', 'surge', 'calm'];
export const CAMERAS = ['wide', 'track', 'close', 'rise'];

export function validateDirection(value, index) {
  const fail = () => { throw Error(`Direção da cena ${index} inválida.`); };
  if (!value || !SETS.includes(value.set) || !EXPRESSIONS.includes(value.expression) ||
      !EFFECTS.includes(value.effect) || !SOUNDS.includes(value.sound) ||
      !CAMERAS.includes(value.camera) || typeof value.light !== 'string' ||
      !/^#[0-9a-f]{6}$/i.test(value.light) || !Array.isArray(value.props) ||
      value.props.length > 8) fail();
  const props = value.props.map(prop => {
    if (!prop || !PROPS.includes(prop.type) || !Number.isFinite(prop.x) || Math.abs(prop.x) > 6 ||
        !Number.isFinite(prop.z) || prop.z < -15 || prop.z > 2 ||
        !Number.isFinite(prop.scale) || prop.scale < .3 || prop.scale > 3) fail();
    return { type: prop.type, x: prop.x, z: prop.z, scale: prop.scale };
  });
  const gesture = value.gesture ?? 'automatic';
  if (!['automatic', 'point', 'brace', 'signal'].includes(gesture)) fail();
  return { set: value.set, expression: value.expression, effect: value.effect,
    sound: value.sound, camera: value.camera, light: value.light, props, gesture };
}

export function validateCharacter(character) {
  if (!character || typeof character.name !== 'string' || character.name.length > 28 ||
      !character.name.trim() || !/^#[0-9a-f]{6}$/i.test(character.suit) ||
      !/^#[0-9a-f]{6}$/i.test(character.skin) || !/^#[0-9a-f]{6}$/i.test(character.hair) ||
      !['short', 'crest', 'bob', 'bun', 'curly'].includes(character.hairStyle))
    throw Error('Personagem inválida.');
  return { name: character.name.trim(), suit: character.suit, skin: character.skin,
    hair: character.hair, hairStyle: character.hairStyle };
}
