import * as T from 'three';

export const ARM = Object.freeze({ upper: .37, lower: .29 });
export const LEG = Object.freeze({ upper: .45, lower: .45, ankleY: .15 });

// Ring profiles are authored in bind pose. Smooth weights around each hinge
// keep the fabric continuous through a bend.
function skinGeometry(profile, bones, segments = 12) {
  const positions = [], colors = [], indices = [], weights = [], joints = [];
  const color = new T.Color();
  profile.forEach(([length, width, depth, tint = 1, z = 0], ring) => {
    let top = 0;
    let weight = 0;
    for (let i = 1; i < bones.length; i++) {
      const [center, blend] = bones[i];
      if (length < center - blend) break;
      top = i - 1;
      weight = T.MathUtils.smoothstep(length, center - blend, center + blend);
    }
    for (let side = 0; side < segments; side++) {
      const angle = side / segments * Math.PI * 2;
      positions.push(Math.cos(angle) * width, -length, Math.sin(angle) * depth + z);
      color.setScalar(tint * (.96 + .04 * Math.cos(angle)));
      colors.push(color.r, color.g, color.b);
      joints.push(top, Math.min(top + 1, bones.length - 1), 0, 0);
      weights.push(1 - weight, weight, 0, 0);
      if (ring) {
        const current = ring * segments + side;
        const next = ring * segments + (side + 1) % segments;
        indices.push(current - segments, next - segments, current, next - segments, next, current);
      }
    }
  });
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  geometry.setAttribute('skinIndex', new T.Uint16BufferAttribute(joints, 4));
  geometry.setAttribute('skinWeight', new T.Float32BufferAttribute(weights, 4));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

const sleeve = skinGeometry([
  [-.095,.005,.005],[-.07,.082,.073],[-.02,.121,.115],[.075,.118,.105],
  [.155,.106,.098],[.27,.095,.090],[.325,.091,.089],[.37,.092,.091],
  [.41,.090,.086],[.48,.084,.083],[.57,.071,.075],[.59,.076,.079,.53],
  [.645,.071,.072,.53],[.66,.065,.066,.78],[.67,.003,.003,.78],
], [[0,0],[ARM.upper,.08],[ARM.upper+ARM.lower,.045]]);

const trouser = skinGeometry([
  [-.14,.005,.004],[-.08,.111,.111],[0,.153,.137],[.14,.146,.13],
  [.31,.118,.108],[.40,.112,.108],[.45,.11,.109],[.50,.106,.102],
  [.58,.105,.101],[.70,.094,.094],[.84,.077,.083],[.88,.081,.085,.67],
  [.91,.075,.082,.67],[.917,.005,.005],
], [[0,0],[LEG.upper,.105],[LEG.upper+LEG.lower,.048]]);

const boot = skinGeometry([
  [-.056,.052,.064,.83],[-.035,.087,.096],[.029,.094,.126,1,.034],
  [.082,.106,.169,1,.067],[.124,.109,.179,.85,.067],
  [.142,.104,.174,.47,.067],[.151,.095,.166,.48,.067],[.152,.005,.005,.48,.067],
], [[0,0]]);

for (const geometry of [sleeve, trouser, boot]) geometry.userData.shared = true;

function bone(parent, x, y, z = 0) {
  const item = new T.Bone();
  item.position.set(x, y, z);
  parent.add(item);
  return item;
}

function bind(base, geometry, material, bones) {
  const mesh = new T.SkinnedMesh(geometry, material);
  mesh.position.copy(bones[0].position);
  base.add(mesh);
  base.updateWorldMatrix(true, true);
  mesh.bind(new T.Skeleton(bones));
  // The small shared bind geometry cannot bound extremes of the authored IK.
  mesh.frustumCulled = false;
  return mesh;
}

export function makeArm(base, side, material, shoulderWidth=.30) {
  const shoulder = bone(base, side * shoulderWidth, 1.69);
  const elbow = bone(shoulder, 0, -ARM.upper);
  const wrist = bone(elbow, 0, -ARM.lower);
  const sleeveMesh = bind(base, sleeve, material, [shoulder, elbow, wrist]);
  return { shoulder, elbow, wrist, sleeveMesh };
}

// Continuous skinned digits, not stacked spheres. Cached bind meshes share geometry.
const digitGeometries=new Map();
export function makeArtDigit(wrist,x,y,z,length,material){
  let geo=digitGeometries.get(length);
  const hinge=length*.57;
  if(!geo){
    geo=skinGeometry([[-.003,.009,.010],[0,.012,.012],[length*.26,.011,.011],[hinge,.0105,.010],[length*.78,.009,.009],[length*.96,.006,.006],[length,0,0]],[[0,0],[hinge,length*.19]],10);
    geo.userData.shared=true;digitGeometries.set(length,geo);
  }
  const digit=bone(wrist,x,y,z),tip=bone(digit,0,-hinge);
  bind(wrist,geo,material,[digit,tip]);
  return {digit,tip};
}
export function makeLeg(base, side, material, bootMaterial, hipY) {
  const hip = bone(base, side * .151, hipY);
  const knee = bone(hip, 0, -LEG.upper);
  const ankle = bone(knee, 0, -LEG.lower);
  const trouserMesh = bind(base, trouser, material, [hip, knee, ankle]);
  const shoe = new T.Mesh(boot, bootMaterial);
  ankle.add(shoe);
  return { hip, knee, ankle, trouserMesh };
}

const down = new T.Vector3(0, -1, 0);

// All inputs use the root coordinate space. Keeping the endpoint analytic
// preserves existing prop contacts while changing the visible deformation.
export function aimLimb(first, second, target, upper, lower, preferredBend) {
  const axis = target.clone().sub(first.position);
  const distance = axis.length();
  if (distance > 1e-6) axis.multiplyScalar(1 / distance);
  else axis.copy(down);
  const length = T.MathUtils.clamp(distance, Math.abs(upper - lower) + .001, upper + lower - .001);
  const along = (upper * upper - lower * lower + length * length) / (2 * length);
  const bend = preferredBend.clone().addScaledVector(axis, -preferredBend.dot(axis));
  if (bend.lengthSq() < 1e-5) {
    bend.set(0, 0, 1);
    if (Math.abs(axis.z) > .9) bend.set(1, 0, 0);
    bend.addScaledVector(axis, -bend.dot(axis));
  }
  const jointOffset = axis.clone().multiplyScalar(along)
    .addScaledVector(bend.normalize(), Math.sqrt(Math.max(0, upper * upper - along ** 2)));
  first.quaternion.setFromUnitVectors(down, jointOffset.clone().normalize());
  const secondDirection = axis.multiplyScalar(length).sub(jointOffset).normalize()
    .applyQuaternion(first.quaternion.clone().invert());
  second.quaternion.setFromUnitVectors(down, secondDirection);
}
