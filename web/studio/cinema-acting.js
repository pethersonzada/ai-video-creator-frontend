import * as T from 'three';
import { aimLimb, LEG } from './cinema-skin.js';

const walk = { stride: .92, stance: .64, lift: .105 };
const run = { stride: 1.40, stance: .46, lift: .23 };
const paths = new WeakMap();
const lerp = T.MathUtils.lerp;

function measuredPath(keys) {
  if (paths.has(keys)) return paths.get(keys);
  let total = 0;
  const segments = keys.slice(1).map(([end, to], i) => {
    const [start, from] = keys[i];
    const length = Math.hypot(to[0] - from[0], to[2] - from[2]);
    const segment = { start, end, from, to, length, first: total };
    total += length;
    return segment;
  });
  const path = { segments, total };
  paths.set(keys, path);
  return path;
}

function pointAt(path, distance, out) {
  const segment = path.segments.find(item => item.length > 0 && distance <= item.first + item.length + 1e-8);
  if (!segment) return out.fromArray(path.segments.at(-1).to);
  const fraction = T.MathUtils.clamp((distance - segment.first) / segment.length, 0, 1);
  return out.set(
    lerp(segment.from[0], segment.to[0], fraction),
    lerp(segment.from[1], segment.to[1], fraction),
    lerp(segment.from[2], segment.to[2], fraction),
  );
}

export function strideAt(keys, u, pose) {
  const path = measuredPath(keys);
  const gait = pose === 'run' ? run : walk;
  if (path.total < .12) return null;
  const segment = path.segments.find(item => u <= item.end) ?? path.segments.at(-1);
  const distance = segment.first + segment.length * T.MathUtils.smoothstep(u, segment.start, segment.end);
  const entry = T.MathUtils.smoothstep(distance, 0, .25);
  const exit = T.MathUtils.smoothstep(path.total - distance, 0, .33);
  return { path, gait, distance, strength: entry * exit };
}

export function plantedFoot(stride, side, yaw, out) {
  const { path, gait, distance, strength } = stride;
  const progress = distance / gait.stride + (side > 0 ? .5 : 0);
  const phase = progress - Math.floor(progress);
  const swing = T.MathUtils.smoothstep(phase, gait.stance, 1);
  const contact = (Math.floor(progress) - (side > 0 ? .5 : 0) + gait.stance / 2) * gait.stride;
  const anchor = T.MathUtils.clamp(contact + gait.stride * swing, 0, path.total);
  pointAt(path, lerp(distance, anchor, strength), out);
  out.x += Math.cos(yaw) * side * .157;
  out.z -= Math.sin(yaw) * side * .157;
  out.y += LEG.ankleY + Math.sin(Math.PI * swing) * gait.lift * strength;
  return out;
}

const forward = new T.Vector3(0, 0, 1);

export function groundLeg(rig, leg, target) {
  aimLimb(leg.hip, leg.knee, rig.base.worldToLocal(target), LEG.upper, LEG.lower, forward);
  // Counter-rotate the boot so it remains tangent to the stage.
  leg.ankle.quaternion.copy(leg.hip.quaternion).multiply(leg.knee.quaternion).invert();
}

export function poseWeights(track, u) {
  const keys = track.poses;
  if (!keys?.length) return { from: track.pose, to: track.pose, blend: 1 };
  let index = 0;
  while (index < keys.length - 1 && keys[index + 1][0] <= u) index++;
  const [at, to] = keys[index];
  if (!index) return { from: to, to, blend: 1 };
  const until = Math.min(1, at + .13, keys[index + 1]?.[0] ?? 1);
  return {
    from: keys[index - 1][1], to,
    blend: until > at ? T.MathUtils.smoothstep(u, at, until) : 1,
  };
}

export function lookToward(position, target, yaw) {
  const angle = Math.atan2(target[0] - position.x, target[2] - position.z) - yaw;
  return T.MathUtils.clamp(Math.atan2(Math.sin(angle), Math.cos(angle)), -.62, .62);
}

export function footfallFractions(track) {
  if(!['walk','run'].includes(track.pose)||track.position.length<2)return [];
  const {total}=measuredPath(track.position);
  const {stride}=track.pose==='run'?run:walk;
  const steps=[];
  for(let distance=stride/2;distance<total-.09;distance+=stride/2){
    let lo=0,hi=1;
    for(let i=0;i<16;i++){
      const mid=(lo+hi)/2;
      if(strideAt(track.position,mid,track.pose).distance<distance)lo=mid;
      else hi=mid;
    }
    if(hi>.07&&hi<.95)steps.push(hi);
  }
  return steps;
}

// The beat uses a compressed anticipation and longer overlapping recovery.
export function actingBeat(u,gesture,weight=1) {
  const smooth=T.MathUtils.smoothstep;
  const attack=gesture==='flinch' ? .30 : .44;
  const anticipation=smooth(u,.02,.15)*(1-smooth(u,.18,attack));
  const action=smooth(u,.17,attack)*(1-smooth(u,.55,.84));
  const settle=smooth(u,.46,.62)*(1-smooth(u,.77,1));
  return {anticipation:anticipation*weight,action:action*weight,settle:settle*weight};
}
