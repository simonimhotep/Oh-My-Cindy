import {
  TAU,
  clamp01,
  compileWebGL2Program,
  createSeededRng,
  paintRadialGlow,
  rgba,
  type CustomEffectFrameOptions,
  type CustomEffectRenderer,
  type RgbTuple,
} from './customEffectsRendererTypes';

interface BackgroundStar {
  x: number;
  y: number;
  p: number;
  k: number;
  r: number;
}

interface FallbackGrain {
  r: number;
  a: number;
  h: number;
  p: number;
  size: number;
}

interface WebGLGalaxyState {
  gl: WebGL2RenderingContext;
  volProgram: WebGLProgram;
  pointsProgram: WebGLProgram;
  shaders: WebGLShader[];
  noiseTexture: WebGLTexture;
  vertexBuffer: WebGLBuffer;
  pointCount: number;
  volLocs: {
    size: WebGLUniformLocation | null;
    center: WebGLUniformLocation | null;
    scale: WebGLUniformLocation | null;
    angle: WebGLUniformLocation | null;
  };
  pointsLocs: {
    size: WebGLUniformLocation | null;
    center: WebGLUniformLocation | null;
    scale: WebGLUniformLocation | null;
    angle: WebGLUniformLocation | null;
    pixel: WebGLUniformLocation | null;
    time: WebGLUniformLocation | null;
  };
}

const GALAXY_PERIOD_SECONDS = 36;
const STATIC_GALAXY_SECONDS = 6.55;
const STATIC_GALAXY_PHASE = 0.85;

const STAR_COLOR: RgbTuple = [197, 221, 255];
const STAR_FLARE_COLOR: RgbTuple = [130, 178, 255];
const TRAIL_STROKE_COLOR: RgbTuple = [255, 179, 82];
const TRAIL_SPARK_COLOR: RgbTuple = [255, 215, 150];
const TRAIL_OUTER_GLOW: RgbTuple = [255, 158, 55];
const TRAIL_CORE_GLOW: RgbTuple = [255, 236, 181];
const METEOR_HEAD: RgbTuple = [255, 249, 219];
const METEOR_MID: RgbTuple = [255, 198, 109];
const METEOR_TAIL: RgbTuple = [255, 209, 125];
const METEOR_OUTER_GLOW: RgbTuple = [255, 168, 57];
const METEOR_CORE_GLOW: RgbTuple = [255, 238, 196];
const FALLBACK_BG: RgbTuple = [4, 7, 18];
const FALLBACK_CORE_GLOW: RgbTuple = [255, 188, 93];
const FALLBACK_WARM: RgbTuple = [255, 223, 173];
const FALLBACK_PINK: RgbTuple = [255, 187, 187];
const FALLBACK_BLUE: RgbTuple = [166, 191, 255];

const VOLUME_VERTEX_SHADER = `#version 300 es
void main(){gl_Position=vec4(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.,0.,1.);}`;

const VOLUME_FRAGMENT_SHADER = `#version 300 es
precision highp float;
uniform sampler2D noiseMap;
uniform vec2 size,center;
uniform float scale,angle;
out vec4 frag;
mat2 turn(float a){float c=cos(a),s=sin(a);return mat2(c,s,-s,c);}
float n(vec2 q){return texture(noiseMap,q/512.).r-.5;}
float fb(vec2 p){
 mat2 stepM=mat2(1.73,1.14,-1.14,1.73);
 float v=0.,weight=1.;
 for(int j=0;j<7;j++){v+=weight*n(p);weight*=.68;p=stepM*p+13.22;}
 return v;
}
float gauss(float d,float w){return exp(-d*d/(w*w));}
void main(){
 vec2 uv=vec2(gl_FragCoord.x,size.y-gl_FragCoord.y);
 vec2 xy=turn(.34)*((uv-center)/scale);
 vec2 disk=vec2(xy.x,xy.y/.38);
 float sr=length(xy),r0=length(disk);
 vec3 color=vec3(.002,.003,.009)+vec3(.021,.038,.085)*exp(-sr*2.);
 float b=length(vec2(xy.x,xy.y*1.92));
 color+=vec3(.42,.21,.11)*exp(-b*12.);
 if(r0<1.5){
  mat2 orbit=turn(-angle);
  for(int i=-2;i<=2;i++){
   float h=float(i)*.011;
   vec2 p=orbit*vec2(xy.x,(xy.y-h*.925)/.38);
   float r=length(p);
   float a=atan(p.y,p.x);
   vec2 q=p+vec2(36.,61.);
   float fog=fb(q*9.+h*12.);
   float detail=fb(q*63.+h*26.);
   float fine=fb(q*225.+12.);
   float winding=a+4.18*log(r+.063)+.85+.24*fog+.067*detail;
   float phase=sin(winding);
   float arm=gauss(phase,.35)+.37*gauss(phase,.59);
   float spur=.8*gauss(cos(winding+.43+r*.52+.22*fog),.19);
   float envelope=(1.+.24*sin(a+3.4*r)+.16*sin(5.*a-4.*r))*(1.-smoothstep(.53,1.21,r+.054*fog))*exp(-r*.89);
   float stars=exp(1.08*fog+.93*detail+.44*fine);
   float density=(.129+arm+spur)*envelope*stars;
   float warm=exp(-r*8.);
   vec3 gas=mix(vec3(.096,.196,.625),vec3(1.5,.76,.25),warm);
   gas+=vec3(.32,.30,.32)*max(0.,.62+fog+detail);
   float knots=smoothstep(.68,1.55,detail+.7*fog+.38*fine);
   gas+=knots*vec3(.78,.11,.29);
   float base=exp(-abs(h)*83.);
   float lane=gauss(sin(winding+.32+.075*detail),.13)+.48*gauss(sin(winding-.42),.12);
   float dust=(.13+lane*1.4+.2*arm)*exp(.75*fog+1.12*detail+.45*fine)*envelope*smoothstep(.067,.26,r);
   color+=gas*(.72*base*density);
   color+=vec3(.38,.21,.10)*exp(-r*10.)*base;
   color*=exp(-vec3(.75,1.,1.18)*dust*base*1.65);
  }
 }
 color+=vec3(.78,.48,.24)*exp(-b*13.5)+vec3(1.55,1.18,.68)*exp(-b*39.);
 color+=vec3(.24,.13,.06)*exp(-sr*6.);
 color=1.-exp(-color*.85);
 color=color/(1.+.26*color);
 frag=vec4(pow(max(color,vec3(0.)),vec3(.82))*.88,1.);
}`;

const POINTS_VERTEX_SHADER = `#version 300 es
precision highp float;
layout(location=0) in vec4 xyzr;
layout(location=1) in vec4 tint;
uniform vec2 size,center;
uniform float scale,angle,pixel,time;
out vec4 col;
void main(){
 float c=cos(angle),s=sin(angle);
 vec2 p=mat2(c,s,-s,c)*xyzr.xy;
 float depth=.925*p.y-.38*xyzr.z;
 p.y=.38*p.y+.925*xyzr.z;
 vec2 uv=center+(mat2(.94275,-.33349,.33349,.94275)*p)*scale;
 gl_Position=vec4(uv/size*vec2(2.,-2.)+vec2(-1.,1.),0.,1.);
 float radial=length(xyzr.xy);
 float coreAtten=mix(.42,.84,smoothstep(.04,.34,radial));
 float bright=(.84+depth*.22+.16*sin(time*1.79+xyzr.x*110.))*coreAtten;
 gl_PointSize=max(1.,xyzr.w*pixel*(1.+depth*.13));
 col=vec4(tint.rgb,tint.a*bright);
}`;

const POINTS_FRAGMENT_SHADER = `#version 300 es
precision highp float;
in vec4 col;
out vec4 frag;
void main(){
 vec2 p=gl_PointCoord*2.-1.;
 float r=dot(p,p);
 frag=vec4(col.rgb,(.85*exp(-5.*r)+.15*exp(-2.*r))*col.a);
}`;

function initWebGLGalaxy(canvas: HTMLCanvasElement): WebGLGalaxyState | null {
  let gl: WebGL2RenderingContext | null = null;
  try {
    gl = canvas.getContext('webgl2', { alpha: false, antialias: false, preserveDrawingBuffer: true });
  } catch {
    return null;
  }
  if (!gl) return null;

  try {
    const vol = compileWebGL2Program(gl, VOLUME_VERTEX_SHADER, VOLUME_FRAGMENT_SHADER);
    const points = compileWebGL2Program(gl, POINTS_VERTEX_SHADER, POINTS_FRAGMENT_SHADER);
    const rng = createSeededRng(91235);
    const noiseTexture = gl.createTexture();
    const vertexBuffer = gl.createBuffer();
    if (!noiseTexture || !vertexBuffer) return null;

    const noisePixels = new Uint8Array(512 * 512);
    for (let i = 0; i < noisePixels.length; i += 1) noisePixels[i] = Math.floor(rng() * 256);
    gl.bindTexture(gl.TEXTURE_2D, noiseTexture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, 512, 512, 0, gl.RED, gl.UNSIGNED_BYTE, noisePixels);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

    const data: number[] = [];
    const noise = () => rng() + rng() + rng() + rng() - 2;
    const pushStar = (
      x: number,
      y: number,
      z: number,
      diameter: number,
      alpha: number,
      tint: readonly [number, number, number],
    ) => {
      data.push(x, y, z, diameter, tint[0], tint[1], tint[2], alpha);
    };

    const blue = [0.39, 0.61, 1] as const;
    const gold = [1, 0.79, 0.51] as const;
    const white = [1, 0.98, 0.95] as const;
    const pink = [1, 0.33, 0.49] as const;

    for (let i = 0; i < 138000; i += 1) {
      const r = 0.008 + 1.13 * rng() ** 0.85;
      const a = Math.PI * (i % 2) - 4.18 * Math.log(r + 0.063) - 0.85 + noise() * (i % 4 ? 0.555 : 1.5);
      const size = rng() ** 8;
      const v = rng();
      const tint = r < 0.18 ? gold : v < 0.62 ? blue : v < 0.68 ? pink : white;
      const x = r * Math.cos(a);
      const y = r * Math.sin(a);
      const z = noise() * (0.018 + 0.021 * r);
      const luminance = clamp01((1.11 - r) * 2.6) * (0.058 + 0.255 * size);
      pushStar(x, y, z, 0.8 + size * 2.3, luminance, tint);
      if (size > 0.965) pushStar(x, y, z, 8 + rng() * 14, luminance * 0.13, tint);
    }

    for (let i = 0; i < 920; i += 1) {
      const r = 0.104 + 0.86 * rng();
      const a = Math.PI * (i % 2) - 4.18 * Math.log(r + 0.063) - 0.85 + 0.47 * noise();
      const x = r * Math.cos(a);
      const y = r * Math.sin(a);
      const z = noise() * 0.022;
      const spread = 0.004 + rng() * 0.016;
      const v = rng();
      const color = r < 0.17 ? gold : v < 0.12 ? pink : v < 0.71 ? blue : white;
      const fade = clamp01((1.06 - r) * 3);
      pushStar(x, y, z, 24 + rng() * 39, 0.066 * fade, color);
      for (let j = 0; j < 50; j += 1) {
        pushStar(
          x + spread * noise(),
          y + spread * noise(),
          z + 0.008 * noise(),
          0.72 + rng() ** 7 * 3.8,
          (0.065 + rng() * 0.34) * fade,
          color,
        );
      }
    }

    for (let i = 0; i < 112; i += 1) {
      const r = 0.215 + 0.68 * rng();
      const a = Math.PI * (i % 2) - 4.18 * Math.log(r + 0.063) - 0.85 + 0.24 * noise();
      const x = r * Math.cos(a);
      const y = r * Math.sin(a);
      const z = 0.014 * noise();
      const color = i % 4 ? ([0.3, 0.56, 1] as const) : ([1, 0.154, 0.32] as const);
      const spread = 0.006 + rng() * 0.02;
      pushStar(x, y, z, 71, 0.16, color);
      for (let j = 0; j < 80; j += 1) {
        const dx = x + noise() * spread;
        const dy = y + noise() * spread;
        const dz = z + noise() * 0.012;
        pushStar(dx, dy, dz, 1 + rng() ** 5 * 4, 0.35 * rng(), color);
        if (j % 12 === 0) pushStar(dx, dy, dz, 15, 0.16, color);
      }
      pushStar(x, y, z, 3.9, 1, white);
    }

    gl.bindBuffer(gl.ARRAY_BUFFER, vertexBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 32, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 32, 16);

    return {
      gl,
      volProgram: vol.program,
      pointsProgram: points.program,
      shaders: [...vol.shaders, ...points.shaders],
      noiseTexture,
      vertexBuffer,
      pointCount: data.length / 8,
      volLocs: {
        size: gl.getUniformLocation(vol.program, 'size'),
        center: gl.getUniformLocation(vol.program, 'center'),
        scale: gl.getUniformLocation(vol.program, 'scale'),
        angle: gl.getUniformLocation(vol.program, 'angle'),
      },
      pointsLocs: {
        size: gl.getUniformLocation(points.program, 'size'),
        center: gl.getUniformLocation(points.program, 'center'),
        scale: gl.getUniformLocation(points.program, 'scale'),
        angle: gl.getUniformLocation(points.program, 'angle'),
        pixel: gl.getUniformLocation(points.program, 'pixel'),
        time: gl.getUniformLocation(points.program, 'time'),
      },
    };
  } catch {
    return null;
  }
}

function buildFallbackSpiralSheet(): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const sheet = document.createElement('canvas');
  sheet.width = 900;
  sheet.height = 900;
  const ink = sheet.getContext('2d');
  if (!ink) return null;
  const rng = createSeededRng(6998);
  const noise = () => rng() + rng() + rng() + rng() - 2;
  ink.globalCompositeOperation = 'lighter';
  for (let j = 0; j < 900; j += 1) {
    const r = 0.03 + 0.59 * rng();
    const a = (j % 2) * Math.PI - 2.94 * Math.log(r + 0.05) + 0.27 * noise();
    const x = 450 + 700 * r * Math.cos(a);
    const y = 450 + 700 * r * Math.sin(a);
    const color: RgbTuple = r < 0.14 ? [255, 175, 88] : rng() < 0.14 ? [248, 124, 184] : [83, 125, 241];
    const sz = 3 + r * 26;
    const alpha = (0.3 + rng() * 0.65) * clamp01((0.62 - r) * 4);
    if (j % 2 === 0) paintRadialGlow(ink, x, y, sz * 2, color, 0.07 * alpha);
    ink.fillStyle = rgba(color, 1);
    for (let i = 0; i < 36; i += 1) {
      ink.globalAlpha = alpha * (0.1 + 0.75 * rng());
      const size = 0.5 + rng() ** 5 * 2;
      ink.fillRect(x + noise() * sz, y + noise() * sz, size, size);
    }
    ink.globalAlpha = 1;
  }
  return sheet;
}

export function createGalaxyOrbitRenderer(
  glCanvas: HTMLCanvasElement,
  overlayCanvas: HTMLCanvasElement,
): CustomEffectRenderer {
  const glState = initWebGLGalaxy(glCanvas);
  const overlayCtx = overlayCanvas.getContext('2d');
  const fallbackSheet = glState ? null : buildFallbackSpiralSheet();
  let width = 1;
  let height = 1;
  let unit = 1;
  let dpr = 1;
  let stars: BackgroundStar[] = [];
  let fallbackGrains: FallbackGrain[] = [];

  const resize = (nextWidth: number, nextHeight: number, nextDpr: number): void => {
    width = Math.max(1, nextWidth);
    height = Math.max(1, nextHeight);
    unit = Math.max(0.55, Math.min(width / 1150, height / 730));
    dpr = Math.min(1.6, Math.max(1, nextDpr));
    const pixelWidth = Math.round(width * dpr);
    const pixelHeight = Math.round(height * dpr);
    overlayCanvas.width = pixelWidth;
    overlayCanvas.height = pixelHeight;
    overlayCtx?.setTransform(dpr, 0, 0, dpr, 0, 0);
    glCanvas.width = pixelWidth;
    glCanvas.height = pixelHeight;

    const rng = createSeededRng(5801);
    stars = Array.from({ length: 420 }, () => ({
      x: rng() * width,
      y: rng() * height,
      p: rng() * TAU,
      k: 1 + rng() * 2,
      r: unit * (0.25 + rng() ** 4 * 1.75),
    }));
    if (!glState) {
      fallbackGrains = Array.from({ length: 3600 }, (_, i) => {
        const r = 0.018 + 0.66 * rng() ** 0.83;
        return {
          r,
          a: Math.PI * (i % 2) - 3.3 * Math.log(r + 0.025) + (rng() + rng() + rng() - 1.5) * (0.42 + r * 0.5),
          h: (rng() + rng() - 1) * 0.012,
          p: rng() * TAU,
          size: 0.42 + rng() ** 6 * 1.7,
        };
      });
    }
  };

  const render = (seconds: number, options: CustomEffectFrameOptions): void => {
    const sampleSeconds = options.animate ? seconds : STATIC_GALAXY_SECONDS;
    const phase = options.animate
      ? ((seconds * TAU) / GALAXY_PERIOD_SECONDS) % TAU
      : STATIC_GALAXY_PHASE;
    const cx = width * (width / height > 1.1 ? 0.572 : 0.515);
    const cy = height * 0.375;
    const span = Math.max(width, height * 0.99);

    if (glState) {
      const { gl, volProgram, pointsProgram, volLocs, pointsLocs, pointCount } = glState;
      gl.viewport(0, 0, glCanvas.width, glCanvas.height);
      gl.useProgram(volProgram);
      gl.uniform2f(volLocs.size, glCanvas.width, glCanvas.height);
      gl.uniform2f(volLocs.center, cx * dpr, cy * dpr);
      gl.uniform1f(volLocs.scale, span * 0.65 * dpr);
      gl.uniform1f(volLocs.angle, phase);
      gl.disable(gl.BLEND);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      gl.useProgram(pointsProgram);
      gl.uniform2f(pointsLocs.size, glCanvas.width, glCanvas.height);
      gl.uniform2f(pointsLocs.center, cx * dpr, cy * dpr);
      gl.uniform1f(pointsLocs.scale, span * 0.65 * dpr);
      gl.uniform1f(pointsLocs.angle, phase);
      gl.uniform1f(pointsLocs.pixel, unit * dpr);
      gl.uniform1f(pointsLocs.time, sampleSeconds);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
      gl.drawArrays(gl.POINTS, 0, pointCount);
    }

    if (!overlayCtx) return;
    overlayCtx.clearRect(0, 0, width, height);

    if (!glState) {
      if (!options.hasWallpaper) {
        overlayCtx.fillStyle = rgba(FALLBACK_BG, 1);
        overlayCtx.fillRect(0, 0, width, height);
      }
      overlayCtx.save();
      overlayCtx.globalCompositeOperation = 'lighter';
      overlayCtx.translate(cx, cy);
      overlayCtx.rotate(-0.34);
      if (fallbackSheet) {
        overlayCtx.save();
        overlayCtx.scale(span / 700, (span * 0.38) / 700);
        overlayCtx.rotate(phase);
        overlayCtx.globalAlpha = 0.82;
        overlayCtx.drawImage(fallbackSheet, -450, -450);
        overlayCtx.restore();
      }
      for (const grain of fallbackGrains) {
        const a = grain.a + phase * (1.28 - grain.r * 0.75);
        const x = span * grain.r * Math.cos(a);
        const y = span * (grain.r * 0.36 * Math.sin(a) + grain.h);
        const size = grain.size * unit * (1 + 0.16 * Math.sin(a));
        const tint = grain.r < 0.14 ? FALLBACK_WARM : grain.p > 4.92 ? FALLBACK_PINK : FALLBACK_BLUE;
        overlayCtx.fillStyle = rgba(tint, 1);
        overlayCtx.globalAlpha = (0.27 + 0.22 * Math.sin(grain.p + sampleSeconds * 1.9)) * Math.min(1, (0.68 - grain.r) * 5);
        overlayCtx.fillRect(x, y, size, size);
      }
      overlayCtx.globalAlpha = 1;
      paintRadialGlow(overlayCtx, 0, 0, span * 0.085, FALLBACK_CORE_GLOW, 0.22);
      overlayCtx.restore();
    }

    overlayCtx.save();
    overlayCtx.globalCompositeOperation = 'lighter';
    for (const star of stars) {
      const pulse = 0.5 + 0.5 * Math.sin(star.p + sampleSeconds * star.k);
      overlayCtx.globalAlpha = 0.17 + 0.71 * pulse * pulse;
      overlayCtx.fillStyle = rgba(STAR_COLOR, 1);
      overlayCtx.fillRect(star.x, star.y, star.r, star.r);
      if (star.r > 1.4 && pulse > 0.7) {
        paintRadialGlow(overlayCtx, star.x, star.y, star.r * 4, STAR_FLARE_COLOR, 0.56);
        overlayCtx.fillRect(star.x - star.r * 2, star.y, 5 * star.r, 0.6);
        overlayCtx.fillRect(star.x, star.y - star.r * 2, 0.6, 5 * star.r);
      }
    }

    overlayCtx.globalAlpha = 1;
    overlayCtx.translate(cx, cy);
    overlayCtx.rotate(-0.34);
    const orbitRadii = [0.233, 0.393];
    for (let k = 0; k < orbitRadii.length; k += 1) {
      const orbitAngle = phase + k * Math.PI + 1.65 + sampleSeconds * (0.32 + k * 0.036);
      const r = orbitRadii[k];
      const orbitPoint = (angle: number): [number, number] => {
        const radius = span * r * (1 + 0.078 * Math.sin(2 * angle + 0.8));
        return [radius * Math.cos(angle), radius * 0.38 * Math.sin(angle)];
      };
      const [headX, headY] = orbitPoint(orbitAngle);
      for (let j = 1; j <= 48; j += 1) {
        const z = j / 48;
        const b = orbitAngle - 0.61 * z;
        const from = orbitPoint(b);
        const to = orbitPoint(b + 0.0136);
        const baseAlpha = (1 - z) ** 1.9;
        overlayCtx.beginPath();
        overlayCtx.moveTo(from[0], from[1]);
        overlayCtx.lineTo(to[0], to[1]);
        overlayCtx.globalAlpha = baseAlpha;
        overlayCtx.strokeStyle = rgba(TRAIL_STROKE_COLOR, 1);
        overlayCtx.lineWidth = (2.7 - z * 2.35) * unit;
        overlayCtx.stroke();
        overlayCtx.globalAlpha = baseAlpha * 0.22;
        overlayCtx.lineWidth = 8 * unit;
        overlayCtx.stroke();
        overlayCtx.globalAlpha = baseAlpha * 0.3;
        overlayCtx.fillStyle = rgba(TRAIL_SPARK_COLOR, 1);
        overlayCtx.fillRect(from[0] + Math.sin(j * 59) * z * 14, from[1] + Math.sin(31 * j) * 10 * z, 1.55, 1.55);
      }
      overlayCtx.globalAlpha = 1;
      paintRadialGlow(overlayCtx, headX, headY, 16 * unit, TRAIL_OUTER_GLOW, 0.8);
      paintRadialGlow(overlayCtx, headX, headY, 6 * unit, TRAIL_CORE_GLOW, 1);
    }
    overlayCtx.restore();

    const meteorProgress = ((sampleSeconds + 8) % 14) / 1.78;
    if (meteorProgress <= 1) {
      overlayCtx.save();
      overlayCtx.translate(width * (1.2 - 1.46 * meteorProgress), height * (0.042 + 0.57 * meteorProgress));
      overlayCtx.rotate(-Math.atan2(0.57 * height, 1.46 * width));
      const trailLength = width * 0.31;
      const gradient = overlayCtx.createLinearGradient(0, 0, trailLength, 0);
      gradient.addColorStop(0, rgba(METEOR_HEAD, 1));
      gradient.addColorStop(0.15, rgba(METEOR_MID, 0.8));
      gradient.addColorStop(1, rgba(METEOR_TAIL, 0));
      overlayCtx.globalAlpha = clamp01(Math.min(meteorProgress, 1 - meteorProgress) * 7);
      overlayCtx.fillStyle = gradient;
      overlayCtx.beginPath();
      overlayCtx.moveTo(0, -1.45);
      overlayCtx.lineTo(trailLength, 0);
      overlayCtx.lineTo(0, 1.45);
      overlayCtx.fill();
      paintRadialGlow(overlayCtx, 0, 0, 21, METEOR_OUTER_GLOW, 0.8);
      paintRadialGlow(overlayCtx, 0, 0, 7, METEOR_CORE_GLOW, 1);
      overlayCtx.restore();
    }
  };

  return {
    resize,
    render,
    dispose: () => {
      stars = [];
      fallbackGrains = [];
      overlayCtx?.clearRect(0, 0, width, height);
      if (glState) {
        const { gl, volProgram, pointsProgram, shaders, noiseTexture, vertexBuffer } = glState;
        gl.deleteBuffer(vertexBuffer);
        gl.deleteTexture(noiseTexture);
        gl.deleteProgram(volProgram);
        gl.deleteProgram(pointsProgram);
        for (const shader of shaders) gl.deleteShader(shader);
        gl.getExtension('WEBGL_lose_context')?.loseContext();
      }
    },
  };
}
