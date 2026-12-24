import {
  compileWebGL2Program,
  paintRadialGlow,
  rgba,
  type CustomEffectFrameOptions,
  type CustomEffectRenderer,
  type RgbTuple,
} from './customEffectsRendererTypes';

interface WebGLKerrState {
  gl: WebGL2RenderingContext;
  passProgram: WebGLProgram;
  postProgram: WebGLProgram;
  shaders: WebGLShader[];
  cloudTexture: WebGLTexture;
  hdrTexture: WebGLTexture;
  framebuffer: WebGLFramebuffer;
  passLocs: {
    offline: WebGLUniformLocation | null;
    cloud: WebGLUniformLocation | null;
    size: WebGLUniformLocation | null;
    center: WebGLUniformLocation | null;
    angle: WebGLUniformLocation | null;
    elevation: WebGLUniformLocation | null;
    rad: WebGLUniformLocation | null;
    time: WebGLUniformLocation | null;
  };
  postLocs: {
    lens: WebGLUniformLocation | null;
    size: WebGLUniformLocation | null;
  };
}

const FALLBACK_BG: RgbTuple = [3, 2, 4];
const FALLBACK_GLOW: RgbTuple = [245, 168, 72];
const FALLBACK_BRIGHT: RgbTuple = [255, 226, 168];
const FALLBACK_SHADOW: RgbTuple = [6, 5, 8];

const KERR_VERTEX_SHADER = `#version 300 es
void main(){gl_Position=vec4(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.,0.,1.);}`;

const KERR_PASS_FRAGMENT_SHADER = `#version 300 es
precision highp float;
uniform vec2 size,center;
uniform bool offline;
uniform float angle,elevation,rad,time;
uniform sampler2D cloud;
out vec4 frag;
const float PI=3.14159265,TAU=6.2831853;
mat2 rot(float a){return mat2(cos(a),sin(a),-sin(a),cos(a));}
vec4 n(vec2 p){return textureLod(cloud,(p+.5)/512.,0.)-.5;}
float hash(vec2 p){
 vec3 v=fract(p.xyx*vec3(.103,.11369,.13787));v+=dot(v,v.yzx+19.19);
 return fract((v.x+v.y)*v.z);
}
float stars(vec2 p,float s,float cut){
 p*=s;vec2 cell=floor(p);
 float b=hash(cell);if(b<cut)return 0.;
 vec2 f=fract(p)-.5+.53*vec2(hash(cell+14.)-.5,hash(cell-41.)-.5);
 float d=dot(f,f);
 return pow((b-cut)/(1.-cut),4.)*(exp(-d*390.)+exp(-d*47.)*.1);
}
const float A=.94,AA=A*A,ISCO=2.0235931,RP=1.34117444,RM=2.-RP;
vec3 sky(vec3 dir,float b){
 vec2 p=dir.yz*.66+dir.x*vec2(.13,-.08);
 float fog=n(p*4.).r+.58*n(p*13.).g+.31*n(p*41.).r+.15*n(p*119.).b;
 float haze=exp(-3.2*abs(p.y+.29*p.x-.21+.22*fog));
 float sp=stars(p,126.,.902)+stars(p,225.,.88)*.66+stars(p,69.,.968);
 vec3 tint=mix(vec3(.45,.61,1.),vec3(1.,.82,.59),.45+.39*sin(p.x*200.));
 return (vec3(.0018,.0027,.0046)+vec3(.006,.008,.016)*haze*exp(2.3*fog)+sp*tint*.89*smoothstep(5.,10.,b));
}
float omega(float r){return 1./(r*sqrt(r)+A);}
float shift(float r,float lambda){
 float u=1./r,v=u*sqrt(u);
 return sqrt(max(0.,1.-3.*u+2.*A*v))/(1.+(A-lambda)*v);
}
float plasma(vec2 p,float l){
 vec2 v=vec2(l*2.,l*3.);
 float wave=.61*n(p*3.1+v*4.).g+.26*n(p*4.+v*7.).r+.15*n(p*13.+v*14.).b;
 float s=l+.048*wave+.011*n(p*24.+v*19.).b;
 vec2 q=vec2(s,s*.234);
 float bands=.85*n(q*41.).r+.61*n(q*95.).b+.54*n(q*240.).b+.41*n(q*516.).g+.22*n(q*1191.).r;
 float eddy=n(p*4.+q*45.).g+.72*n(p*8.+q*110.).b+.54*n(p*18.+q*210.).r+.45*n(p*30.+q*480.).a+.33*n(p*90.+q*1210.).b;
 float glow=.88+.34*(2.*p.x*p.y)+.15*sin(s*42.+p.x*4.);
 float flare=exp(6.3*(dot(p,vec2(.76,-.65))-1.)-12.*(l-.43)*(l-.43));
 float ribbon=exp(9.*(dot(p,vec2(-.59,.807))-1.)-15.*(l-.98)*(l-.98));
 return exp(1.22*bands+1.7*eddy+1.37*wave)*glow*(.81+1.42*flare+1.72*ribbon);
}
vec4 gas(float r,vec2 dir,float lambda,float delay){
 float l=log(r/6.),g=shift(r,lambda);
 float cycle=mod(5.*time-delay,120.);
 float w=omega(r);
 vec2 p=rot(2.45*l-w*cycle)*dir;
 float density=mix(plasma(p,l),plasma(rot(w*120.)*p,l),smoothstep(0.,120.,cycle));
 float edge=smoothstep(ISCO,3.25,r)*(.05+.95*smoothstep(4.1,5.75,r))*(1.-smoothstep(14.,32.,r));
 float flux=pow(g,4.)*(.14+5.4*exp(-max(0.,l)*1.8))*edge;
 float bright=pow(flux,.69)*density*(1.+.34*max(0.,dir.x));
 vec3 col=mix(vec3(1.,.69,.34),vec3(1.,.26,.061),smoothstep(-.12,1.3,l+.28*(1.-g)));
 col=mix(col,vec3(1.,.86,.58),clamp((bright-1.)*.085+.14*(g-.7),0.,.6));
 return vec4(col*bright,edge*.88);
}
vec4 accel(vec4 s,float L,float K,float eta){
 float u=s.w,z=s.z;
 vec3 a=-(L+2.*AA*z*z)*s.xyz;
 a.z+=AA*z;
 return vec4(a,u*(AA-L+u*(3.*K-2.*AA*eta*u)));
}
vec2 rates(vec4 s,float velocity,float L,float K,float eta,float lambda){
 float u=s.w,delta=max(.008,1.-2.*u+AA*u*u);
 float drag=-A*u*(2.-A*lambda*u)/delta;
 float motion=velocity>.0?(L-AA-2.*K*u+AA*eta*u*u)/(1.+velocity):(1.-velocity)/max(.0001,u*u);
 float ratio=(1.+AA*u*u)/delta;
 return vec2(drag,ratio*((1.+AA*u*u)*motion-A*lambda)+A*lambda-AA*(1.-s.z*s.z));
}
float tortoise(float r){
 return r+2.*(RP*log(r-RP)-RM*log(r-RM))/(RP-RM);
}
vec4 interp(vec4 s,vec4 end,vec4 v,vec4 vel,float f,float h){
 return mix(s,end,f)+f*(1.-f)*(mix(h*v,-h*vel,f)+(2.*f-1.)*(end-s));
}
vec3 trace(vec2 p){
 float b=length(p),ce=cos(elevation),se=sin(elevation);
 float lambda=p.x*ce,eta=p.y*p.y+(p.x*p.x-AA)*se*se;
 float L=eta+lambda*lambda,K=L-2.*A*lambda+AA;
 vec4 s=vec4(ce,0.,se,0.),v=vec4(-se*p.y,-p.x,ce*p.y,1.);
 vec2 integral=vec2(0.);
 float h=mix(.048,.145,smoothstep(5.35,7.55,length(p+vec2(2.,0.))))/max(b,2.35);
 float trans=1.;
 vec3 sum=vec3(0.);
 vec2 rate=rates(s,v.w,L,K,eta,lambda);
 for(int j=0;j<380;j++){
  vec4 k1=accel(s,L,K,eta),halfPos=s+.5*h*v;
  vec4 k2=accel(halfPos,L,K,eta),k3=accel(halfPos+.25*h*h*k1,L,K,eta);
  vec4 k4=accel(s+h*v+.5*h*h*k2,L,K,eta);
  vec4 end=s+h*v+(h*h/6.)*(k1+k2+k3);
  vec4 vel=v+(h/6.)*(k1+2.*k2+2.*k3+k4);
  vec4 mid=.5*(s+end)+.125*h*(v-vel);
  vec2 rateM=rates(mid,1.5*(end.w-s.w)/h-.25*(v.w+vel.w),L,K,eta,lambda);
  vec2 rateE=rates(end,vel.w,L,K,eta,lambda);
  vec2 stepSize=(h/6.)*(rate+4.*rateM+rateE);
  if(s.z*end.z<0.){
   float f=s.z/(s.z-end.z);
   f=clamp(f+interp(s,end,v,vel,f,h).z/(s.z-end.z),0.,1.);
   vec4 hit=interp(s,end,v,vel,f,h);
   if(hit.w>1./32.&&hit.w<1./ISCO){
    float r=1./hit.w;
    vec2 partial=integral+h*f*(rate+f*(2.*rateM-1.5*rate-.5*rateE+f*(2./3.)*(rate+rateE-2.*rateM)));
    vec2 dir=rot(partial.x)*normalize(hit.xy);
    vec4 emission=gas(r,dir,lambda,partial.y-tortoise(r));
    sum+=trans*emission.rgb;
    trans*=1.-emission.a;
   }
  }
  if(end.w>=1./RP){break;}
  if(end.w<=0.){
   float f=s.w/(s.w-end.w);
   f=clamp(f+interp(s,end,v,vel,f,h).w/(s.w-end.w),0.,1.);
   vec3 dir=normalize(interp(s,end,v,vel,f,h).xyz);
   float drag=integral.x+rate.x*h*f*.5;
   dir.xy=rot(drag)*dir.xy;
   sum+=trans*sky(dir,b);
   break;
  }
  integral+=stepSize;rate=rateE;
  s=end;v=vel;
 }
 return sum;
}
void main(){
 vec2 p=rot(-angle)*((gl_FragCoord.xy-center)/rad);
 p.x-=2.10*cos(elevation);
 float zone=length((p+vec2(2.1*cos(elevation),0.))*vec2(1.05,1.));
 bool rim=abs(zone-5.)<1.;
 int taps=offline?(rim?12:5):(rim?10:2);
 vec3 light=vec3(0.);
 for(int i=0;i<12;i++){
  if(i>=taps)break;
  vec2 off=taps==2?vec2(.17,.14)*(2.*float(i)-1.):((vec2(float(i),mod(float(i)*7.+1.,float(taps)))+.5)/float(taps)-.5)*.68;
  light+=trace(p+rot(-angle)*off/rad);
 }
 light*=2./float(taps);
 frag=vec4(sqrt(clamp(light/22.,0.,1.)),1.);
}`;

const KERR_POST_FRAGMENT_SHADER = `#version 300 es
precision highp float;
uniform sampler2D lens;
uniform vec2 size;
out vec4 frag;
vec3 read(vec2 uv,float l){vec3 v=textureLod(lens,uv,l).rgb;return v*v*11.;}
void main(){
 vec2 uv=gl_FragCoord.xy/size;
 vec3 rgb=read(uv,0.);
 vec2 px=1./size;
 vec3 localAvg=.25*(read(uv+vec2(px.x,0.),0.)+read(uv-vec2(px.x,0.),0.)+read(uv+vec2(0.,px.y),0.)+read(uv-vec2(0.,px.y),0.));
 vec3 sharp=max(vec3(0.),rgb+(rgb-localAvg)*.72);
 vec3 bloom=vec3(0.);
 for(int i=1;i<8;i++){
  float l=float(i);
  vec2 s=exp2(l)*.45/size;
  vec3 c=read(uv+s,l)+read(uv-s,l)+read(uv+vec2(s.x,-s.y),l)+read(uv+vec2(-s.x,s.y),l);
  bloom+=c*(.011+.0008*l);
 }
 float peak=max(rgb.r,max(rgb.g,rgb.b));
 float haloGate=mix(.22,.85,smoothstep(.015,.36,peak));
 rgb=sharp+bloom*vec3(.95,.79,.62)*haloGate;
 rgb=1.-exp(-rgb*.82);
 rgb*=1.-.33*dot(uv-.5,uv-.5);
 rgb=pow(rgb,vec3(.66))*.74;
 float grain=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
 frag=vec4(rgb+(grain-.5)*.007,1.);
}`;

function createTexture(
  gl: WebGL2RenderingContext,
  unitIndex: number,
  width: number,
  height: number,
  data: Uint8Array | null,
  repeat: boolean,
): WebGLTexture | null {
  gl.activeTexture(gl.TEXTURE0 + unitIndex);
  const tex = gl.createTexture();
  if (!tex) return null;
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
  const wrap = repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE;
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, unitIndex === 2 ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  return tex;
}

function initWebGLKerr(canvas: HTMLCanvasElement): WebGLKerrState | null {
  let gl: WebGL2RenderingContext | null = null;
  try {
    gl = canvas.getContext('webgl2', { alpha: false, antialias: false, preserveDrawingBuffer: true });
  } catch {
    return null;
  }
  if (!gl) return null;

  try {
    const pass = compileWebGL2Program(gl, KERR_VERTEX_SHADER, KERR_PASS_FRAGMENT_SHADER);
    const post = compileWebGL2Program(gl, KERR_VERTEX_SHADER, KERR_POST_FRAGMENT_SHADER);

    let seed = 67328;
    const cloudPixels = new Uint8Array(512 * 512 * 4);
    for (let i = 0; i < cloudPixels.length; i += 1) {
      seed = (Math.imul(1664525, seed) + 1013904223) | 0;
      cloudPixels[i] = seed >>> 24;
    }
    const cloudTexture = createTexture(gl, 1, 512, 512, cloudPixels, true);
    const hdrTexture = createTexture(gl, 2, 1, 1, null, false);
    const framebuffer = gl.createFramebuffer();
    if (!cloudTexture || !hdrTexture || !framebuffer) return null;

    gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, hdrTexture, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);

    return {
      gl,
      passProgram: pass.program,
      postProgram: post.program,
      shaders: [...pass.shaders, ...post.shaders],
      cloudTexture,
      hdrTexture,
      framebuffer,
      passLocs: {
        offline: gl.getUniformLocation(pass.program, 'offline'),
        cloud: gl.getUniformLocation(pass.program, 'cloud'),
        size: gl.getUniformLocation(pass.program, 'size'),
        center: gl.getUniformLocation(pass.program, 'center'),
        angle: gl.getUniformLocation(pass.program, 'angle'),
        elevation: gl.getUniformLocation(pass.program, 'elevation'),
        rad: gl.getUniformLocation(pass.program, 'rad'),
        time: gl.getUniformLocation(pass.program, 'time'),
      },
      postLocs: {
        lens: gl.getUniformLocation(post.program, 'lens'),
        size: gl.getUniformLocation(post.program, 'size'),
      },
    };
  } catch {
    return null;
  }
}

export function createKerrBlackHoleRenderer(
  glCanvas: HTMLCanvasElement,
  overlayCanvas: HTMLCanvasElement,
): CustomEffectRenderer {
  const glState = initWebGLKerr(glCanvas);
  const overlayCtx = overlayCanvas.getContext('2d');
  let cssWidth = 1;
  let cssHeight = 1;
  let baseDpr = 1;
  let pixelWidth = 1;
  let pixelHeight = 1;
  let budget = 1;
  let lagFrames = 0;
  let lastRenderWallMs = 0;

  const allocateBacking = (): void => {
    const scale = Math.min(baseDpr, 1.85, 2200 / cssWidth, 1500 / cssHeight) * budget;
    pixelWidth = Math.max(1, Math.round(cssWidth * scale));
    pixelHeight = Math.max(1, Math.round(cssHeight * scale));
    glCanvas.width = pixelWidth;
    glCanvas.height = pixelHeight;
    if (glState) {
      const { gl, hdrTexture } = glState;
      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, hdrTexture);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, pixelWidth, pixelHeight, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    }
    const overlayDpr = Math.min(1.6, baseDpr);
    overlayCanvas.width = Math.max(1, Math.round(cssWidth * overlayDpr));
    overlayCanvas.height = Math.max(1, Math.round(cssHeight * overlayDpr));
    overlayCtx?.setTransform(overlayDpr, 0, 0, overlayDpr, 0, 0);
  };

  const resize = (nextWidth: number, nextHeight: number, nextDpr: number): void => {
    cssWidth = Math.max(1, nextWidth);
    cssHeight = Math.max(1, nextHeight);
    baseDpr = Math.max(1, nextDpr);
    allocateBacking();
  };

  const renderFallback = (options: CustomEffectFrameOptions): void => {
    if (!overlayCtx) return;
    overlayCtx.clearRect(0, 0, cssWidth, cssHeight);
    if (!options.hasWallpaper) {
      overlayCtx.fillStyle = rgba(FALLBACK_BG, 1);
      overlayCtx.fillRect(0, 0, cssWidth, cssHeight);
    }
    const cx = cssWidth * 0.5;
    const cy = cssHeight * 0.386;
    const radius = Math.min(cssHeight, cssWidth * 1.045) * 0.145;
    paintRadialGlow(overlayCtx, cx, cy, radius * 2.8, FALLBACK_GLOW, 0.45);
    overlayCtx.save();
    overlayCtx.strokeStyle = rgba(FALLBACK_BRIGHT, 0.85);
    overlayCtx.lineWidth = Math.max(2, radius * 0.08);
    overlayCtx.beginPath();
    overlayCtx.arc(cx, cy, radius * 1.24, Math.PI, 0, false);
    overlayCtx.stroke();
    overlayCtx.beginPath();
    overlayCtx.arc(cx, cy, radius * 1.18, 0, Math.PI, false);
    overlayCtx.stroke();
    overlayCtx.fillStyle = rgba(FALLBACK_SHADOW, 1);
    overlayCtx.beginPath();
    overlayCtx.arc(cx, cy, radius, 0, Math.PI * 2);
    overlayCtx.fill();
    overlayCtx.strokeStyle = rgba(FALLBACK_BRIGHT, 0.92);
    overlayCtx.lineWidth = Math.max(2, radius * 0.14);
    overlayCtx.beginPath();
    overlayCtx.ellipse(cx, cy + radius * 0.06, radius * 2.5, radius * 0.24, -0.08, 0, Math.PI * 2);
    overlayCtx.stroke();
    overlayCtx.restore();
  };

  const render = (seconds: number, options: CustomEffectFrameOptions): void => {
    if (!glState) {
      renderFallback(options);
      return;
    }
    overlayCtx?.clearRect(0, 0, cssWidth, cssHeight);

    const now = typeof performance !== 'undefined' ? performance.now() : 0;
    if (options.animate && lastRenderWallMs > 0) {
      const frameDelta = now - lastRenderWallMs;
      lagFrames = frameDelta > 55 ? lagFrames + 1 : Math.max(0, lagFrames - 1);
      if (lagFrames > 12 && budget > 0.57) {
        budget *= 0.8;
        lagFrames = 0;
        allocateBacking();
      }
    }
    lastRenderWallMs = options.animate ? now : 0;

    const sampleTime = options.animate ? seconds % 24 : 0;
    const orbitAngle = (sampleTime * Math.PI) / 12;
    const { gl, passProgram, postProgram, framebuffer, hdrTexture, passLocs, postLocs } = glState;

    gl.viewport(0, 0, pixelWidth, pixelHeight);
    gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
    gl.useProgram(passProgram);
    gl.uniform1i(passLocs.offline, 0);
    gl.uniform1i(passLocs.cloud, 1);
    gl.uniform2f(passLocs.size, pixelWidth, pixelHeight);
    gl.uniform2f(passLocs.center, pixelWidth * (0.5 + 0.028 * Math.sin(orbitAngle)), pixelHeight * 0.614);
    gl.uniform1f(passLocs.angle, 0.073 + 0.084 * Math.sin(orbitAngle - 0.42));
    gl.uniform1f(passLocs.elevation, 0.108 + 0.053 * Math.sin(orbitAngle - 0.9));
    gl.uniform1f(passLocs.rad, Math.min(pixelHeight, pixelWidth * 1.045) * 0.027 * (1 - 0.091 * Math.cos(orbitAngle)));
    gl.uniform1f(passLocs.time, sampleTime);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, hdrTexture);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.useProgram(postProgram);
    gl.uniform1i(postLocs.lens, 2);
    gl.uniform2f(postLocs.size, pixelWidth, pixelHeight);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };

  return {
    resize,
    render,
    dispose: () => {
      overlayCtx?.clearRect(0, 0, cssWidth, cssHeight);
      if (glState) {
        const { gl, passProgram, postProgram, shaders, cloudTexture, hdrTexture, framebuffer } = glState;
        gl.deleteFramebuffer(framebuffer);
        gl.deleteTexture(cloudTexture);
        gl.deleteTexture(hdrTexture);
        gl.deleteProgram(passProgram);
        gl.deleteProgram(postProgram);
        for (const shader of shaders) gl.deleteShader(shader);
        gl.getExtension('WEBGL_lose_context')?.loseContext();
      }
    },
  };
}
