export type RgbTuple = readonly [number, number, number];

export interface CustomEffectFrameOptions {
  hasWallpaper: boolean;
  isDark: boolean;
  animate: boolean;
  software: boolean;
}

export interface CustomEffectRenderer {
  resize(width: number, height: number, dpr: number): void;
  render(seconds: number, options: CustomEffectFrameOptions): void;
  resetTransient?(): void;
  dispose(): void;
}

export const TAU = Math.PI * 2;

export function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

export function createSeededRng(seed: number): () => number {
  let state = seed | 0;
  return () => {
    state = (Math.imul(1664525, state) + 1013904223) | 0;
    return (state >>> 0) / 4294967296;
  };
}

export function rgba(color: RgbTuple, alpha = 1): string {
  return `rgba(${color[0]}, ${color[1]}, ${color[2]}, ${alpha})`;
}

export function paintRadialGlow(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  color: RgbTuple,
  alpha: number,
): void {
  if (radius <= 0 || alpha <= 0) return;
  const light = ctx.createRadialGradient(x, y, 0, x, y, radius);
  light.addColorStop(0, rgba(color, alpha));
  light.addColorStop(0.17, rgba(color, alpha * 0.64));
  light.addColorStop(0.43, rgba(color, alpha * 0.25));
  light.addColorStop(1, rgba(color, 0));
  ctx.fillStyle = light;
  ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
}

export function compileWebGL2Program(
  gl: WebGL2RenderingContext,
  vertexSource: string,
  fragmentSource: string,
): { program: WebGLProgram; shaders: WebGLShader[] } {
  const program = gl.createProgram();
  if (!program) throw new Error('WebGL2 program creation failed');
  const shaders: WebGLShader[] = [];
  for (const [type, source] of [
    [gl.VERTEX_SHADER, vertexSource],
    [gl.FRAGMENT_SHADER, fragmentSource],
  ] as const) {
    const shader = gl.createShader(type);
    if (!shader) throw new Error('WebGL2 shader creation failed');
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      const log = gl.getShaderInfoLog(shader) ?? 'shader compile error';
      gl.deleteShader(shader);
      throw new Error(log);
    }
    gl.attachShader(program, shader);
    shaders.push(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    const log = gl.getProgramInfoLog(program) ?? 'program link error';
    throw new Error(log);
  }
  return { program, shaders };
}
