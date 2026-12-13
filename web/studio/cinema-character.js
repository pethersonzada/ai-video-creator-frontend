import * as T from 'three';
import { makeArm, makeLeg, makeArtDigit } from './cinema-skin.js';

const sphere = new T.SphereGeometry(1, 24, 15);
const eyeShape = new T.SphereGeometry(1, 16, 12);
const box = new T.BoxGeometry();
const circle = new T.CircleGeometry(1, 16);
const lathe = (rings, segments = 32) => new T.LatheGeometry(
  rings.map(([radius, height]) => new T.Vector2(radius, height)), segments,
);
const jacket = lathe([
  [0,-.35],[.242,-.34],[.269,-.275],[.238,-.11],[.239,.03],
  [.302,.17],[.337,.241],[.304,.305],[.204,.348],[.124,.358],[0,.358],
]);
// Original tailored silhouette with a less spherical shoulder cap.
const tailored = lathe([[0,-.35],[.22,-.34],[.25,-.25],[.214,-.08],[.225,.04],[.285,.17],[.311,.24],[.278,.30],[.19,.348],[.124,.358],[0,.358]],40);
tailored.userData.shared=true;
const trousers = lathe([[0,-.18],[.178,-.155],[.246,-.09],[.248,.045],[.226,.16],[0,.17]]);
const collar = lathe([[.132,-.06],[.186,-.06],[.19,-.018],[.171,.044],[.129,.059],[.132,-.06]]);
const faceRings = [
  [0,-.265],[.075,-.26],[.139,-.24],[.194,-.199],[.23,-.13],[.26,-.042],
  [.258,.055],[.251,.147],[.219,.222],[.151,.272],[.078,.298],[0,.308],
];
const skull = lathe(faceRings, 48);
const carvedFace=skull.clone();
const carved=carvedFace.attributes.position;
const jawTravel=new Float32Array(carved.count*3);
for(let n=0;n<carved.count;n++){
  const height=carved.getY(n);
  const jaw=T.MathUtils.smoothstep(height,-.265,-.19)*(1-T.MathUtils.smoothstep(height,-.12,.015));
  carved.setX(n,carved.getX(n)*(1-jaw*.13));
  if(height<-.14)carved.setZ(n,carved.getZ(n)+jaw*.018);
  const x=carved.getX(n), z=carved.getZ(n);
  const bridge=Math.exp(-(x*x/.0021+(height+.026)**2/.0037))*T.MathUtils.smoothstep(z,.14,.23);
  const tip=Math.exp(-(x*x/.0016+(height+.063)**2/.0011))*T.MathUtils.smoothstep(z,.16,.22);
  carved.setZ(n,z+.043*bridge+.039*tip);
  const lower=(1-T.MathUtils.smoothstep(height,-.21,-.085))*T.MathUtils.smoothstep(z,-.14,.19);
  jawTravel[n*3+1]=-lower*.055;
  jawTravel[n*3+2]=-lower*.023;
}
carvedFace.computeVertexNormals();
carvedFace.morphTargetsRelative=true;
carvedFace.morphAttributes.position=[new T.Float32BufferAttribute(jawTravel,3)];
carvedFace.userData.shared=true;
const lipsContour=new T.Shape();
lipsContour.moveTo(-1,0);
lipsContour.bezierCurveTo(-.52,.33,-.16,.63,0,.49);
lipsContour.bezierCurveTo(.21,.65,.59,.34,1,0);
lipsContour.bezierCurveTo(.60,-.51,.22,-.87,0,-.83);
lipsContour.bezierCurveTo(-.32,-.78,-.74,-.44,-1,0);
const lipsShape=new T.ShapeGeometry(lipsContour,14);
lipsShape.userData.shared=true;
const eyeLid = new T.Shape();
eyeLid.moveTo(-1,0);
eyeLid.bezierCurveTo(-.55,.72,.43,.76,1,.07);
eyeLid.bezierCurveTo(.55,-.47,-.31,-.62,-1,0);
const almond = new T.ShapeGeometry(eyeLid,12);
const cuffs = new T.TorusGeometry(.07,.011,6,16);
for(const geometry of [almond,cuffs]) geometry.userData.shared=true;
const cuffRing = new T.TorusGeometry(.293,.024,8,32);
const glassGeometry = new T.SphereGeometry(1, 32, 20);
const fabric = (color, extra) => new T.MeshStandardMaterial({ color, roughness: .95, ...extra });
const ink = (color, extra) => new T.MeshBasicMaterial({ color, ...extra });

for (const geometry of [sphere, eyeShape, box, circle, jacket, trousers, collar, skull, cuffRing, glassGeometry]) geometry.userData.shared = true;

function place(parent, geometry, material, x, y, z, sx = 1, sy = sx, sz = sx) {
  const mesh = new T.Mesh(geometry, material);
  mesh.position.set(x, y, z);
  mesh.scale.set(sx, sy, sz);
  parent.add(mesh);
  return mesh;
}

function pivot(parent, x, y, z) {
  const node = new T.Group();
  node.position.set(x, y, z);
  parent.add(node);
  return node;
}

function brush(parent, material, points, radius) {
  const curve = new T.CatmullRomCurve3(points.map(point => new T.Vector3(...point)));
  return place(parent, new T.TubeGeometry(curve, 10, radius, 5, false), material, 0, 0, 0);
}

// Sewn hair cap with an authored front hairline, nape and asymmetric sweep.
function hairCap(style) {
  const positions = [], indices = [];
  const columns = 40, rows = 13;
  for (let row = 0; row <= rows; row++) {
    for (let col = 0; col <= columns; col++) {
      const azimuth = col / columns * Math.PI * 2;
      const front = Math.cos(azimuth);
      const fringe = (style === 'crest' ? .02 : .043) * Math.sin(azimuth) * Math.max(0, front);
      const hem = .015 + .14 * front + fringe - (style === 'bob' ? .045 : 0);
      const v = row / rows;
      const height = T.MathUtils.lerp(.308,hem,v);
      const ring = faceRings.findIndex(([, y])=>y + 1e-8 >= height);
      const [low,yMin] = faceRings[ring-1], [high,yMax] = faceRings[ring];
      const radius = T.MathUtils.mapLinear(height,yMin,yMax,low,high)+.005+.029*Math.sin(v*Math.PI/2);
      const crown = (style==='crest' ? .065 : .035) * (1-v);
      positions.push(Math.sin(azimuth)*radius,height+crown,.021+front*radius*.90);
      if (row && col) {
        const i = row * (columns + 1) + col;
        indices.push(i - columns - 2, i - 1, i - columns - 1, i - columns - 1, i - 1, i);
      }
    }
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

// Original 2D artwork. Its curved carrier follows the head in 3D, so paint
// stays in place through a head turn and is occluded correctly in profile.
function facePaint(parent, skin, freckled, profile) {
  const canvas = document.createElement('canvas');
  canvas.width = 256; canvas.height = 128;
  const ctx = canvas.getContext('2d');
  const cheek = skin.clone().lerp(new T.Color(0xd44845), .55).getStyle();
  const freckles = skin.clone().multiplyScalar(.56).getStyle();
  for (const x of [37, 219]) {
    ctx.save();
    ctx.translate(x, 63);
    ctx.scale(1, .57);
    const wash = ctx.createRadialGradient(0, 0, 0, 0, 0, 35);
    wash.addColorStop(0, cheek); wash.addColorStop(1, 'transparent');
    ctx.globalAlpha = .64;
    ctx.fillStyle = wash;
    ctx.fillRect(-37,-37,74,74);
    ctx.restore();
    if (freckled) {
      ctx.fillStyle = freckles;
      ctx.globalAlpha = .81;
      for (let n = 0; n < 7; n++) {
        ctx.beginPath();
        ctx.ellipse(x - 23 + n * 7.5, 44 + (n * 13 % 19), 1.6 + (n % 3) * .43, 1.35, -.13, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }
  }
  if(profile){
    ctx.lineWidth=2;
    ctx.strokeStyle=skin.clone().multiplyScalar(.62).getStyle();
    ctx.globalAlpha=.61;
    for(const x of [44,208]){
      ctx.beginPath();
      ctx.moveTo(x-17,18);
      ctx.quadraticCurveTo(x,27,x+16,18);
      ctx.stroke();
    }
    if(profile==='keeper'){
      ctx.globalAlpha=.76;
      ctx.strokeStyle='#673835';
      ctx.beginPath();ctx.moveTo(213,35);ctx.lineTo(229,63);ctx.stroke();
      ctx.lineWidth=1.3;ctx.strokeStyle='#ead1a1';
      ctx.beginPath();ctx.moveTo(212,34);ctx.lineTo(228,59);ctx.stroke();
    }
    ctx.globalAlpha=1;
  }
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  const geometry = new T.PlaneGeometry(.457,.154,20,10);
  const attr = geometry.attributes.position;
  for (let i = 0; i < attr.count; i++) {
    const x = attr.getX(i), y = attr.getY(i) - .034;
    const r = y < -.042 ? T.MathUtils.mapLinear(y,-.13,-.042,.23,.26) : .258;
    attr.setXYZ(i, x, y, .024 + Math.sqrt(Math.max(0, r ** 2 - x ** 2)) * .879);
  }
  geometry.computeVertexNormals();
  place(parent, geometry, fabric(0xffffff, { map, transparent:true, depthWrite:false, polygonOffset:true, polygonOffsetFactor:-1 }), 0,0,0);
}

function badge(parent, trim, thread, right) {
  const x = right ? .143 : -.143;
  const patch = place(parent, circle, trim, x, 1.572, .195, .058);
  patch.rotation.y = right ? .38 : -.38;
  place(patch, box, thread, 0, 0, .024, .94, .18, .04).rotation.z = .72;
  place(patch, box, thread, 0,-.22,.024, .61, .13,.04).rotation.z = .72;
}

export function createCinemaActor(scene, world, design, illustrated, role, expressive=false) {
  const base = pivot(scene, 0,0,0);
  const profile = design?.profile;
  const secondary = profile ? profile==='keeper' : role === 'brother';
  const suited = world === 'ocean' || world === 'space';
  const coatColor = new T.Color(design?.suit ?? 0x76875f);
  const skinColor = new T.Color(design?.skin ?? 0xbd8967);
  const hairColor = new T.Color(design?.hair ?? 0x302b42);
  const skin = fabric(skinColor), insideEar = fabric(skinColor.clone().lerp(new T.Color(0xa34444), .28));
  const lips = ink(skinColor.clone().lerp(new T.Color(0x382137),.72));
  const lipSkin=fabric(skinColor.clone().lerp(new T.Color(0x773938),.51),{roughness:.92});
  const cavity=ink(0x261720);
  const coat = fabric(coatColor), sleeve = fabric(coatColor, { vertexColors:true });
  const pantsColor = coatColor.clone().lerp(new T.Color(0x252638), suited ? .24 : .72);
  const pants = fabric(pantsColor, { vertexColors:true });
  const trim = fabric(coatColor.clone().multiplyScalar(.50));
  const lining = fabric(profile==='operator' ? 0xc0ad7d : secondary ? 0xd49057 : 0xcfaf69);
  const leather = fabric(0x373049, { vertexColors:true });
  const hair = fabric(hairColor);
  const ridge = fabric(hairColor.clone().multiplyScalar(1.38));
  const lash = ink(hairColor.clone().multiplyScalar(.62));
  const sclera = fabric(profile?0xd1bb9c:0xffead0);
  const irisInk = ink(secondary ? 0x3f6975 : 0x62463b);
  const pupilInk = ink(0x161624);
  const light = ink(0xfff0d8);
  const hipY = secondary ? 1.03 : 1.015;

  place(base, trousers, fabric(pantsColor), 0, 1.08, 0,1,1,.76);
  place(base, expressive?tailored:jacket, coat, 0,1.414,0, expressive?(profile==='keeper'?1.11:.96):profile==='keeper' ? 1.13 : secondary ? .97 : 1.035,1,expressive?.77:.713);
  if(expressive){
    // Narrow seams and asymmetric folds supply readable tailoring without a noisy surface.
    for(const side of [-1,1]){
      brush(base,trim,[[side*.254,1.65,.065],[side*.214,1.48,.117],[side*.187,1.28,.13]],.005);
      brush(base,lining,[[side*.18,1.31,.157],[side*.11,1.29,.174],[side*.07,1.285,.176]],.004);
    }
  }
  place(base, collar, trim, 0,1.751,0,1,1,.80);
  place(base, sphere, skin, 0,1.833,.017,.12,.16,.113);
  brush(base, trim, [[0,1.77,.127],[-.048,1.62,.222],[-.035,1.41,.177],[-.022,1.125,.156]], .009);
  if (secondary) {
    // Diagonal scarf with two folds and a free end set into the coat.
    brush(base, lining, [[-.16,1.75,.062],[-.08,1.72,.146],[.07,1.73,.151],[.171,1.76,.048]], .048);
    place(base, box, lining, .102,1.62,.199,.063,.178,.024).rotation.z = .36;
  } else {
    brush(base, lining, [[-.18,1.728,.124],[-.14,1.615,.179],[-.11,1.533,.21]], .017);
    brush(base, trim, [[.096,1.377,.171],[.165,1.39,.156],[.215,1.415,.105]], .010);
  }
  badge(base, trim, lining, !secondary);
  if(profile){
    const strap=fabric(profile==='operator'?0x2d3236:0x4b3a33);
    const hardware=fabric(0x977e56,{metalness:.48,roughness:.54});
    if(profile==='operator'){
      const sash=place(base,box,strap,-.107,1.46,.220,.076,.48,.026);
      sash.rotation.z=.37;
      place(base,box,hardware,-.107,1.45,.239,.064,.056,.017).rotation.z=.37;
      place(base,box,trim,-.18,1.29,.165,.14,.13,.064).rotation.y=-.41;
      brush(base,lining,[[.02,1.62,.244],[.10,1.59,.220],[.225,1.562,.151]],.011);
    }else{
      for(const side of [-1,1]){
        place(base,box,trim,side*.155,1.38,.18,.117,.136,.045).rotation.y=side*.35;
        place(base,box,lining,side*.151,1.454,.203,.10,.018,.016).rotation.y=side*.30;
      }
      brush(base,lining,[[-.25,1.29,.078],[-.15,1.25,.148],[0,1.23,.178],[.18,1.265,.14],[.26,1.29,.067]],.018);
    }
  }
  if (suited) {
    place(base, sphere, trim, 0,1.46,-.194,.241,.312,.139);
    place(base, box, lining, -.135,1.505,.173,.045,.035,.024);
  }

  const head = pivot(base, 0, 2.015, .017);
  head.scale.set(
    profile ? (secondary ? .82 : .76) : secondary ? .964 : 1.045,
    profile ? (secondary ? .94 : .90) : secondary ? 1.058 : 1.01,
    profile ? .89 : 1.03,
  );
  if(profile)head.position.y-=.035;
  if(expressive){head.scale.x*=secondary?.94:.90;head.scale.y*=secondary?1.04:1.10;head.scale.z*=secondary?1.02:.96;}
  const headSkin=place(head, profile ? carvedFace : skull, skin, 0, 0, .021, 1,1,.876);
  const style = design?.hairStyle ?? 'short';
  place(head, hairCap(style), hair, 0,0,0);
  if (style === 'bun') place(head, sphere, hair, .005,.254,-.225,.147,.144,.131);
  if (style === 'curly') {
    for (let i = 0; i < 6; i++) {
      const angle = i * .63 - 1.58;
      place(head, sphere, hair, Math.sin(angle)*.224,.212+Math.cos(angle)*.041,Math.cos(angle)*.180,.089,.065,.082);
    }
  } else {
    for (let i = 0; i < 3; i++) {
      const shift = i * .044;
      brush(head, ridge, [
        [-.219 + shift,.162,.118],[-.184 + shift,.224,.178],[-.061 + shift,.285,.171],[.085 + shift,.315,.051],
      ], .006);
    }
  }
  if(profile==='operator'){
    for(let i=0;i<3;i++){
      const x=-.125+i*.054;
      brush(head,hair,[[x,.276,.13],[x-.04,.229,.217],[x-.084,.159,.225],[x-.095,.106,.191]],.018-i*.002);
    }
  }else if(profile==='keeper'){
    const gray=fabric(hairColor.clone().lerp(new T.Color(0xa4977b),.55));
    for(let i=0;i<4;i++){
      const x=-.175+i*.045;
      brush(head,gray,[[x,.24,.18],[x+.027,.281,.135],[x+.064,.305,.039],[x+.084,.293,-.05]],.005);
    }
  }
  if (illustrated) facePaint(head,skinColor,!secondary,profile);

  const eyes = [], irises = [], eyebrows = [];
  for (const side of [-1,1]) {
    const x = side * .100;
    place(head, sphere, skin, side*.243,-.034,.022,.063,.071,.045).rotation.z = -side * .27;
    place(head, sphere, insideEar, side*.264,-.037,.061,.025,.034,.010);
    if (secondary && side > 0 && !profile) place(head, cuffRing, lining, .275,-.091,.052,.059);
    const eye = pivot(head,x,.022,.229);
    eye.rotation.y = side * .24;
    const lashShape=profile ? almond : eyeShape;
    place(eye,lashShape,lash,0,.005,0,.069,profile?.034:.060,.015).rotation.z=side*(profile?.06:-.12);
    place(eye,lashShape,sclera,0,-.001,.007,.062,profile?.031:.050,.015).rotation.z=side*(profile?.06:-.10);
    const iris=pivot(eye,.007,-.003,profile?.010:.019);
    place(iris,eyeShape,irisInk,0,0,0,profile?.020:.027,profile?.017:.037,.012);
    place(iris,eyeShape,pupilInk,0,0,.010,profile?.011:.015,profile?.015:.025,.008);
    place(iris,eyeShape,light,-.007,.009,.017,profile?.004:.008,profile?.004:.010,.0028);
    const brow = pivot(head, x,.118,.235);
    brow.rotation.y = side * .19;
    brush(brow, lash, [[-.047,-.005,-.011],[-.021,.007,.006],[.012,.008,.005],[.047,-.003,-.016]], .009);
    eyes.push(eye); irises.push(iris); eyebrows.push(brow);
  }
  if(!profile) place(head, sphere, skin, 0,-.04,.257,.058,.040,.053);
  const mouth = place(head, profile?lipsShape:eyeShape, profile?cavity:lips, 0,-.121,profile?.238:.225,.058,.017,profile?.008:.012);
  const smile = brush(head, lips, [[-.062,-.097,.219],[-.036,-.118,.234],[.008,-.121,.236],[.049,-.104,.223]], .009);
  const teeth = place(head, eyeShape, sclera, .006,-.11,profile?.240:.236,.037,.011,.008);
  const lipEdge=profile?place(head,lipsShape,lipSkin,0,-.123,.236,.058,.018,1):null;
  if(suited){
    const glass = new T.MeshPhysicalMaterial({ color:0xa3e9fa, roughness:.23, transparent:true, opacity:.13, depthWrite:false });
    place(head,glassGeometry,glass,0,.038,.032,.352,.364,.343);
    place(head,cuffRing,trim,0,-.212,0,1.04).rotation.x = Math.PI/2;
  }

  const arms = [-1,1].map(side => {
    const arm = makeArm(base, side, sleeve, expressive?.285:.30);
    const glove = suited || profile==='keeper' ? trim : skin;
    if(profile){
      const cuff=place(arm.wrist,cuffs,lining,0,.033,0);
      cuff.rotation.x=Math.PI/2;
      place(arm.wrist,box,trim,0,-.032,-.035,.085,.105,.022);
    }
    const palm = place(arm.wrist, sphere, glove, 0,-.018,0,.067,.094,.047);
    const finger = pivot(arm.wrist, .015,-.04,0);
    if(!expressive)place(finger, sphere, glove, 0,-.054,0,.025,.043,.025);
    let thumb;
    if(expressive){thumb=makeArtDigit(arm.wrist,-side*.046,-.026,.021,.061,glove);thumb.digit.rotation.z=side*.72;}
    else place(arm.wrist, sphere, glove, -side*.044,-.017,.024,.031,.051,.026).rotation.z = side*.4;
    const digits=[];
    if(profile){
      palm.scale.y=expressive?.062:.065;
      if(expressive){palm.scale.x=.052;palm.scale.z=.034;}
      for(let i=0;i<4;i++){
        const x=side*(i*(expressive?.023:.026)-(expressive?.0345:.038));
        if(expressive){digits.push(makeArtDigit(arm.wrist,x,-.061,.008,[.067,.077,.072,.056][i],glove));continue;}
        const digit=pivot(arm.wrist,x,-.061,.016);
        digit.rotation.z=side*(i-1.4)*.08;
        const length=[.039,.046,.043,.031][i];
        place(digit,sphere,glove,0,-length*.41,0,.015,length*.62,.017);
        const tip=pivot(digit,0,-length*.82,0);
        place(tip,sphere,glove,0,-length*.37,0,.013,length*.56,.015);
        digits.push({digit,tip});
      }
    }
    return { ...arm, palm, finger,digits,thumb };
  });
  const legs = [-1,1].map(side => makeLeg(base, side, pants, leather, hipY));
  return { base, head, arms, legs, eyes, irises, eyebrows, mouth, smile, teeth, headSkin,lipEdge,profile, expressive, skinned:true };
}
