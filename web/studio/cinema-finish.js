import * as T from 'three';

const grade = {
  suspense: [new T.Color('#829eac'),new T.Color('#f1b581'),.83],
  drama: [new T.Color('#9d9eb9'),new T.Color('#f5c49a'),.91],
  adventure: [new T.Color('#8baac3'),new T.Color('#ffe0aa'),1.06],
};

const screenVertex = `
  varying vec2 uvFrame;
  void main(){ uvFrame=uv; gl_Position=vec4(position.xy,0.,1.); }
`;

const screenFragment = `
  #include <packing>
  varying vec2 uvFrame;
  uniform sampler2D image;
  uniform sampler2D depthMap;
  uniform vec2 texel;
  uniform vec2 lens;
  uniform float focus;
  uniform vec4 effects;
  uniform vec3 cool;
  uniform vec3 warm;
  uniform float saturation;

  float zAt(vec2 p){
    return -perspectiveDepthToViewZ(texture2D(depthMap,p).r,lens.x,lens.y);
  }
  vec3 sampleImage(vec2 p){return texture2D(image,p).rgb;}
  vec3 glint(vec2 p){return max(sampleImage(p)-vec3(1.35),vec3(0.));}
  void main(){
    vec2 p=uvFrame;
    vec3 rgb=sampleImage(p);
    float z=zAt(p);
    if(effects.x>0.){
      // Four depth comparisons attenuate recesses near foreground geometry.
      vec2 r=texel*clamp(16./max(z,1.),2.,6.);
      vec4 d=z-vec4(zAt(p+vec2(r.x,0.)),zAt(p-vec2(r.x,0.)),zAt(p+vec2(0.,r.y)),zAt(p-vec2(0.,r.y)));
      vec4 nearOcclusion=smoothstep(.026,.11,d)*(1.-smoothstep(.20,.56,d));
      rgb*=1.-dot(nearOcclusion,vec4(.23))*effects.x;
    }
    if(effects.y>0.){
      float blur=clamp((z-focus-.38)*1.9,0.,6.)*effects.y;
      if(blur>.3){
        vec2 r=texel*blur;
        vec2 points[4]=vec2[4](vec2(.5,.86),vec2(-.86,.5),vec2(-.5,-.86),vec2(.86,-.5));
        vec3 sum=rgb;
        float weight=1.;
        for(int i=0;i<4;i++){
          vec2 tap=p+points[i]*r;
          float keep=smoothstep(focus-.18,focus+.19,zAt(tap));
          sum+=sampleImage(tap)*keep;
          weight+=keep;
        }
        rgb=sum/weight;
      }
    }
    if(effects.z>0.){
      vec2 r=texel*5.;
      vec3 flare=(glint(p+vec2(r.x,0.))+glint(p-vec2(r.x,0.))+glint(p+vec2(0.,r.y))+glint(p-vec2(0.,r.y)))*.19;
      r*=2.4;
      flare+=(glint(p+r)+glint(p-r)+glint(p+vec2(r.x,-r.y))+glint(p+vec2(-r.x,r.y)))*.065;
      rgb+=flare*effects.z;
    }
    if(effects.w>0.){
      float luma=dot(rgb,vec3(.2126,.7152,.0722));
      rgb=mix(vec3(luma),rgb,saturation);
      rgb*=mix(mix(vec3(1.),cool,.22),mix(vec3(1.),warm,.16),smoothstep(.025,.63,luma));
      rgb*=1.-smoothstep(.38,.78,length((p-vec2(.5,.53))*vec2(.92,.92)))*.22;
    }
    gl_FragColor=vec4(rgb,1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export function createCinemaFinish(renderer,width,height,{genre,economical,finish}){
  if(finish===false || !renderer.extensions.has('EXT_color_buffer_float'))return null;
  const color = grade[genre] ?? grade.suspense;
  const overrides=finish??{};
  const target=new T.WebGLRenderTarget(width,height,{
    type:T.HalfFloatType,depthTexture:new T.DepthTexture(width,height,T.UnsignedIntType),
    minFilter:T.LinearFilter,magFilter:T.LinearFilter,
  });
  const effects=new T.Vector4(
    overrides.ao??(economical?.34:.54),
    overrides.dof??(economical?0:1),
    overrides.bloom??(economical?0:.80),
    overrides.grade??1,
  );
  const uniforms={
    image:{value:target.texture},depthMap:{value:target.depthTexture},
    texel:{value:new T.Vector2(1/width,1/height)},lens:{value:new T.Vector2()},focus:{value:3},
    effects:{value:effects},cool:{value:color[0]},warm:{value:color[1]},saturation:{value:color[2]},
  };
  const material=new T.ShaderMaterial({uniforms,vertexShader:screenVertex,fragmentShader:screenFragment,
    depthTest:false,depthWrite:false});
  const quad=new T.Mesh(new T.PlaneGeometry(2,2),material);
  quad.frustumCulled=false;
  const screen=new T.Scene();
  screen.add(quad);
  const ortho=new T.OrthographicCamera(-1,1,1,-1,0,2);
  const viewPoint=new T.Vector3();
  return {
    render(scene,camera,focus){
      camera.updateMatrixWorld();
      uniforms.focus.value=-viewPoint.copy(focus).applyMatrix4(camera.matrixWorldInverse).z;
      uniforms.lens.value.set(camera.near,camera.far);
      renderer.info.autoReset=false;
      renderer.info.reset();
      renderer.setRenderTarget(target);
      renderer.render(scene,camera);
      renderer.setRenderTarget(null);
      renderer.render(screen,ortho);
      renderer.info.autoReset=true;
    },
    dispose(){quad.geometry.dispose();material.dispose();target.dispose();},
  };
}
