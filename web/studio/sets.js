import * as T from 'three';

const box = new T.BoxGeometry();
const ring = new T.TorusGeometry(1, .11, 8, 24);
const orb = new T.IcosahedronGeometry(1, 1);
const pipe = new T.CylinderGeometry(1, 1, 1, 12);

function put(group, geometry, material, x, y, z, sx, sy = sx, sz = sx) {
  const mesh = new T.Mesh(geometry, material);
  mesh.position.set(x, y, z);
  mesh.scale.set(sx, sy, sz);
  group.add(mesh);
  return mesh;
}

export function makeSet(scene, direction) {
  const group = new T.Group();
  scene.add(group);
  const tint = new T.Color(direction.light);
  const steel = new T.MeshStandardMaterial({ color: 0x49607a, metalness: .52, roughness: .57 });
  const black = new T.MeshStandardMaterial({ color: 0x162633, roughness: .84 });
  const glow = new T.MeshBasicMaterial({ color: tint });
  const glass = new T.MeshStandardMaterial({ color: tint, emissive: tint, emissiveIntensity: .51,
    metalness: .26, roughness: .25 });
  const red = new T.MeshStandardMaterial({ color: 0xc76337, roughness: .62 });

  switch (direction.set) {
    case 'tunnel':
      for (let d = 0; d < 7; d += 1) {
        const z = -1.9 - d * 2.6;
        const hoop = put(group, ring, steel, 0, 1.8, z, 3.35, 2.72, .75);
        hoop.rotation.z = .16;
        put(group, box, black, -3.1, 1.06, z, .28, 2.55, 2.74);
        put(group, box, black, 3.1, 1.06, z, .28, 2.55, 2.74);
        put(group, box, glow, -2.61, .67, z, .075, .06, .74);
        put(group, box, glow, 2.61, .67, z, .075, .06, .74);
      }
      break;
    case 'archive':
      for (let n = 0; n < 8; n += 1) {
        const side = n % 2 ? 1 : -1;
        const z = -2.8 - Math.floor(n / 2) * 2.1;
        put(group, box, steel, side * 2.4, 2.04, z, .61, 4.1, .96);
        for (let y = .5; y < 4; y += .58) {
          put(group, box, glass, side * 2.05, y, z, .12, .18, .62);
        }
      }
      put(group, ring, steel, 0, 2.55, -7.75, 2.5);
      put(group, ring, glow, 0, 2.55, -7.76, 2.15);
      break;
    case 'bridge':
      put(group, box, black, 0, .09, -6.1, 3.45, .3, 15);
      for (const side of [-1, 1]) {
        put(group, box, steel, 1.78 * side, .22, -6, .19, .36, 15);
        put(group, box, glow, 1.77 * side, .43, -6, .052, .052, 15);
        for (let n = 0; n < 6; n += 1)
          put(group, pipe, steel, side * (3.9 + n * .32), 2.4 + n * .23, -2.8 - n * 2.2,
            .48 + n * .07, 5 + n * .63, .48 + n * .07);
      }
      break;
    case 'surface':
      for (let n = 0; n < 7; n += 1) {
        const z = -3.4 - n * 2;
        for (const x of [-2.54, 2.54]) put(group, pipe, black, x, 2.73, z, .22, 5.5, .22);
        put(group, box, steel, 0, 5.37, z, 5.8, .20, 1.04);
      }
      put(group, box, glow, 0, 5.57, -14.9, 4.55, .11, .25);
      break;
    default:
      for (const x of [-2.65, 2.65])
        put(group, ring, steel, x, 2.02, -6.5, 1.1, 1.65, .5);
  }

  const moving = [];
  for (const { type, x, z, scale } of direction.props) {
    const node = new T.Group();
    node.position.set(x, 0, z);
    node.scale.setScalar(scale);
    group.add(node);
    if (type === 'gate') {
      put(node, ring, steel, 0, 1.03, 0, 1.18);
      put(node, box, black, 0, 1.03, -.08, 1.72, 1.7, .19);
      put(node, ring, glow, 0, 1.22, .16, .25);
    } else if (type === 'debris') {
      for (let i = 0; i < 4; i += 1)
        put(node, orb, steel, (i - 1) * .22, .13, i * -.31, .23 + i * .06, .17, .36);
    } else {
      const buoy = type === 'buoy';
      const tall = type === 'pillar';
      put(node, pipe, steel, 0, tall ? .98 : .33, 0, .29, tall ? 1.95 : .66, .29);
      const emitter = put(node, buoy ? orb : ring, buoy ? red : glass, 0, tall ? 2.1 : .92, 0,
        buoy ? .32 : .43);
      if (buoy) put(node, ring, glow, 0, .93, 0, .41).rotation.x = Math.PI / 2;
      moving.push(emitter);
    }
  }
  group.visible = false;
  return {
    group,
    update(time) {
      for (const object of moving) {
        object.rotation.y = time * .65;
        object.rotation.z = Math.sin(time * 1.45) * .24;
      }
    },
  };
}
