import {
  clamp01,
  createSeededRng,
  paintRadialGlow,
  rgba,
  type CustomEffectFrameOptions,
  type CustomEffectRenderer,
  type RgbTuple,
} from './customEffectsRendererTypes';

interface RainDrop {
  x: number;
  y: number;
  v: number;
  l: number;
  a: number;
  w: number;
  j: number;
  d: number;
}

interface BoltBranch {
  pts: Array<[number, number]>;
  a: number;
  delay: number;
}

interface BoltLeader {
  pts: Array<[number, number]>;
  delay: number;
}

interface LightningBolt {
  birth: number;
  trunk: Array<[number, number]>;
  leaders: BoltLeader[];
  glowAnchors: Array<[number, number, number]>;
  branches: BoltBranch[];
}

const RAIN_DARK_COLOR: RgbTuple = [213, 235, 255];
const RAIN_LIGHT_COLOR: RgbTuple = [74, 102, 138];
const BOLT_HEAD_GLOW: RgbTuple = [118, 159, 255];
const BOLT_MID_GLOW: RgbTuple = [88, 136, 252];
const BOLT_BRANCH_OUTER: RgbTuple = [108, 174, 255];
const BOLT_BRANCH_INNER: RgbTuple = [224, 240, 255];
const BOLT_LAYERS_DARK: ReadonlyArray<readonly [number, RgbTuple, number]> = [
  [30, [82, 122, 255], 0.16],
  [14, [122, 162, 255], 0.38],
  [6, [182, 210, 255], 0.64],
  [2.7, [255, 255, 255], 1],
  [1.2, [255, 255, 255], 1],
];
const BOLT_LAYERS_LIGHT: ReadonlyArray<readonly [number, RgbTuple, number]> = [
  [24, [70, 106, 224], 0.16],
  [11, [92, 134, 240], 0.36],
  [5.2, [142, 180, 255], 0.58],
  [2.4, [242, 248, 255], 0.95],
  [1.1, [255, 255, 255], 1],
];
const LEADER_LAYERS_DARK: ReadonlyArray<readonly [number, RgbTuple, number]> = [
  [19, [86, 130, 255], 0.14],
  [9, [132, 174, 255], 0.34],
  [4.2, [196, 220, 255], 0.6],
  [1.9, [255, 255, 255], 0.94],
];
const LEADER_LAYERS_LIGHT: ReadonlyArray<readonly [number, RgbTuple, number]> = [
  [16, [74, 112, 228], 0.14],
  [7.5, [104, 146, 244], 0.32],
  [3.6, [152, 188, 255], 0.54],
  [1.7, [244, 250, 255], 0.9],
];

const STATIC_RAIN_SECONDS = 0.4;

export function nextLightningDelaySeconds(random: () => number = Math.random): number {
  return 8 + random() * 7;
}

export function createRainLightningRenderer(canvas: HTMLCanvasElement): CustomEffectRenderer {
  const ctx = canvas.getContext('2d');
  let width = 1;
  let height = 1;
  let unit = 1;
  let dpr = 1;
  let drops: RainDrop[] = [];
  let bolt: LightningBolt | null = null;
  let nextStrikeAt = 2.5 + Math.random() * 3.5;

  const strike = (seconds: number, random: () => number = Math.random): void => {
    const dir = random() < 0.5 ? 1 : -1;
    const spanX = width * (0.48 + random() * 0.26);
    const startX = dir > 0
      ? width * (0.04 + random() * 0.24)
      : width * (0.72 + random() * 0.24);
    const endX = Math.max(width * 0.04, Math.min(width * 0.96, startX + dir * spanX));
    const startY = height * (0.02 + random() * 0.11);
    const endY = height * (0.18 + random() * 0.22);
    const start: [number, number] = [startX, startY];
    const end: [number, number] = [endX, endY];

    const split = (
      a: [number, number],
      b: [number, number],
      depth: number,
      jitter: number,
      out: Array<[number, number]>,
    ): void => {
      if (depth <= 0) {
        out.push(b);
        return;
      }
      const dx = b[0] - a[0];
      const dy = b[1] - a[1];
      const offset = (random() - 0.5) * jitter;
      const mid: [number, number] = [(a[0] + b[0]) * 0.5 + dy * offset, (a[1] + b[1]) * 0.5 - dx * offset];
      split(a, mid, depth - 1, jitter, out);
      split(mid, b, depth - 1, jitter, out);
    };

    const trunk: Array<[number, number]> = [start];
    split(start, end, 8, 0.42, trunk);

    const trunkDuration = 0.075;
    const leaderDuration = 0.09;
    const branchDuration = 0.11;
    const leaders: BoltLeader[] = [];
    const leaderCount = 2 + (random() < 0.6 ? 1 : 0);
    for (let i = 0; i < leaderCount; i += 1) {
      const frac = 0.14 + (i / Math.max(1, leaderCount - 1)) * 0.68 + (random() - 0.5) * 0.12;
      const anchorIdx = Math.max(2, Math.min(trunk.length - 3, Math.floor(trunk.length * clamp01(frac))));
      const origin = trunk[anchorIdx];
      if (!origin) continue;
      const spreadX = (random() - 0.5) * width * 0.34 + dir * width * (0.04 + random() * 0.12);
      const target: [number, number] = [
        Math.max(width * 0.03, Math.min(width * 0.97, origin[0] + spreadX)),
        Math.min(height * 0.78, Math.max(origin[1] + height * 0.22, height * (0.48 + random() * 0.26))),
      ];
      const leaderPath: Array<[number, number]> = [origin];
      split(origin, target, 7, 0.52, leaderPath);
      leaders.push({
        pts: leaderPath,
        delay: (anchorIdx / Math.max(1, trunk.length - 1)) * trunkDuration,
      });
    }

    const branches: BoltBranch[] = [];
    const fork = (
      at: [number, number],
      angle: number,
      len: number,
      deep: boolean,
      delay: number,
    ): void => {
      const tip: [number, number] = [
        Math.max(width * 0.01, Math.min(width * 0.99, at[0] + Math.cos(angle) * len)),
        Math.max(height * 0.01, Math.min(height * 0.84, at[1] + Math.sin(angle) * len)),
      ];
      const pts: Array<[number, number]> = [at];
      split(at, tip, deep ? 6 : 4, 0.48, pts);
      branches.push({ pts, a: deep ? 0.72 : 0.36, delay });
      if (deep) {
        const subCount = 2 + (random() < 0.65 ? 1 : 0);
        for (let n = 0; n < subCount; n += 1) {
          const anchorIdx = 8 + Math.floor(random() * Math.max(1, Math.min(44, pts.length - 9)));
          const anchor = pts[anchorIdx];
          if (anchor) {
            const subAngle = angle + (random() - 0.5) * 1.15;
            const subDelay = delay + (anchorIdx / Math.max(1, pts.length - 1)) * branchDuration;
            fork(anchor, subAngle, len * (0.28 + 0.34 * random()), false, subDelay);
          }
        }
      }
    };

    const baseLen = Math.max(width, height) * 0.16;
    for (let j = 0; j < 14; j += 1) {
      const idx = Math.floor(6 + random() * Math.max(1, trunk.length - 12));
      const anchor = trunk[idx];
      if (!anchor) continue;
      const downwardBias = 0.25 + random() * 2.55;
      const trunkDelay = (idx / Math.max(1, trunk.length - 1)) * trunkDuration;
      fork(anchor, downwardBias, baseLen * (0.55 + random() * 1.15), true, trunkDelay);
    }

    for (const leader of leaders) {
      for (let k = 0; k < 5; k += 1) {
        const idx = Math.floor(8 + random() * Math.max(1, leader.pts.length - 14));
        const anchor = leader.pts[idx];
        if (!anchor) continue;
        const side = k % 2 === 0 ? 1 : -1;
        const angle = Math.PI * 0.5 + side * (0.35 + random() * 0.85);
        const leaderBranchDelay = leader.delay + (idx / Math.max(1, leader.pts.length - 1)) * leaderDuration;
        fork(anchor, angle, baseLen * (0.45 + random() * 0.85), true, leaderBranchDelay);
      }
    }

    if (leaders.length >= 2) {
      for (let i = 0; i < leaders.length - 1; i += 1) {
        const left = leaders[i];
        const right = leaders[i + 1];
        const leftIdx = Math.floor(left.pts.length * (0.25 + random() * 0.35));
        const rightIdx = Math.floor(right.pts.length * (0.25 + random() * 0.35));
        const a = left.pts[leftIdx];
        const b = right.pts[rightIdx];
        if (a && b) {
          const bridge: Array<[number, number]> = [a];
          split(a, b, 6, 0.44, bridge);
          const bridgeDelay = Math.max(
            left.delay + (leftIdx / Math.max(1, left.pts.length - 1)) * leaderDuration,
            right.delay + (rightIdx / Math.max(1, right.pts.length - 1)) * leaderDuration,
          );
          branches.push({ pts: bridge, a: 0.78, delay: bridgeDelay });
        }
      }
    }

    const glowAnchors: Array<[number, number, number]> = [];
    for (let i = 0; i <= 6; i += 1) {
      const pt = trunk[Math.min(trunk.length - 1, Math.floor((i / 6) * (trunk.length - 1)))];
      if (pt) {
        glowAnchors.push([pt[0], pt[1], i === 0 || i === 6 ? height * 0.42 : height * 0.32]);
      }
    }

    bolt = { birth: seconds, trunk, leaders, glowAnchors, branches };
  };

  const drawBolt = (seconds: number, screenBlend: boolean): number => {
    if (!ctx || !bolt) return 0;
    const age = seconds - bolt.birth;
    if (age < 0 || age > 1.45) return 0;
    const primaryPulse = clamp01(age / 0.055) * Math.exp(-Math.max(0, age - 0.14) * 3.8);
    const restrikePulse = 0.52 * Math.exp(-(((age - 0.27) / 0.075) ** 2));
    const power = Math.min(1.15, primaryPulse + restrikePulse);
    const { trunk, leaders, glowAnchors, branches } = bolt;
    ctx.save();
    ctx.globalCompositeOperation = screenBlend ? 'screen' : 'source-over';
    const glowScale = screenBlend ? 1 : 0.56;
    for (let i = 0; i < glowAnchors.length; i += 1) {
      const [gx, gy, radius] = glowAnchors[i];
      const color = i % 2 === 0 ? BOLT_HEAD_GLOW : BOLT_MID_GLOW;
      const intensity = i === 0 ? 0.72 : 0.42;
      paintRadialGlow(ctx, gx, gy, radius, color, Math.min(1, power) * intensity * glowScale);
    }

    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    const strokePath = (
      pts: Array<[number, number]>,
      lineWidth: number,
      color: RgbTuple,
      alpha: number,
      progress = 1,
    ): void => {
      const limit = Math.min(pts.length, Math.ceil(pts.length * progress));
      if (limit < 2) return;
      ctx.beginPath();
      ctx.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < limit; i += 1) ctx.lineTo(pts[i][0], pts[i][1]);
      ctx.lineWidth = lineWidth * unit;
      ctx.strokeStyle = rgba(color, 1);
      ctx.globalAlpha = Math.min(1, power * alpha);
      ctx.stroke();
    };

    for (const branch of branches) {
      const branchProgress = clamp01((age - branch.delay) / 0.11);
      if (branchProgress <= 0) continue;
      strokePath(branch.pts, 4.4 * branch.a, BOLT_BRANCH_OUTER, 0.42 * branch.a, branchProgress);
      strokePath(branch.pts, 1.45 * branch.a, BOLT_BRANCH_INNER, branch.a, branchProgress);
    }

    const leaderLayers = screenBlend ? LEADER_LAYERS_DARK : LEADER_LAYERS_LIGHT;
    for (const leader of leaders) {
      const leaderProgress = clamp01((age - leader.delay) / 0.09);
      if (leaderProgress <= 0) continue;
      for (const [lineWidth, color, alpha] of leaderLayers) {
        strokePath(leader.pts, lineWidth, color, alpha, leaderProgress);
      }
    }

    const coreProgress = clamp01(age / 0.075);
    const layers = screenBlend ? BOLT_LAYERS_DARK : BOLT_LAYERS_LIGHT;
    for (const [lineWidth, color, alpha] of layers) {
      strokePath(trunk, lineWidth, color, alpha, coreProgress);
    }
    ctx.restore();
    return Math.min(1, power);
  };

  const resize = (nextWidth: number, nextHeight: number, nextDpr: number): void => {
    width = Math.max(1, nextWidth);
    height = Math.max(1, nextHeight);
    unit = Math.max(0.55, Math.min(width / 1150, height / 730));
    dpr = Math.min(1.6, Math.max(1, nextDpr));
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx?.setTransform(dpr, 0, 0, dpr, 0, 0);

    const rng = createSeededRng(5801);
    const count = Math.max(85, Math.floor(Math.min((width * height) / 3600, 480)));
    drops = Array.from({ length: count }, () => {
      const z = rng() ** 2;
      const v = (210 + z * 370 + rng() * 70) * unit;
      return {
        x: rng(),
        y: rng(),
        v,
        l: v * (0.024 + rng() * 0.022),
        a: 0.09 + z * 0.25,
        w: (0.55 + z * 0.85) * unit,
        j: rng() * 5,
        d: 0.085 + rng() * 0.052,
      };
    });
    bolt = null;
  };

  const render = (seconds: number, options: CustomEffectFrameOptions): void => {
    if (!ctx) return;
    ctx.clearRect(0, 0, width, height);
    const sampleSeconds = options.animate ? seconds : STATIC_RAIN_SECONDS;
    if (options.animate) {
      if (sampleSeconds >= nextStrikeAt) {
        strike(sampleSeconds);
        nextStrikeAt = sampleSeconds + nextLightningDelaySeconds();
      }
    } else {
      bolt = null;
    }

    const screenBlend = options.isDark || options.hasWallpaper;
    const flash = options.animate ? drawBolt(sampleSeconds, screenBlend) : 0;
    const wind = Math.sin(sampleSeconds * 0.65) * 0.033 + Math.sin(sampleSeconds * 1.7) * 0.013;
    const dropColor = screenBlend ? RAIN_DARK_COLOR : RAIN_LIGHT_COLOR;
    const alphaScale = screenBlend ? 0.91 + flash * 0.63 : 1.35 + flash * 0.45;

    ctx.save();
    ctx.strokeStyle = rgba(dropColor, 1);
    ctx.lineCap = 'round';
    for (const drop of drops) {
      const span = height + drop.l * 2;
      const y = ((drop.y * span + drop.v * sampleSeconds) % span) - drop.l;
      const xSpan = width + 110;
      const rawX = drop.x * xSpan - drop.v * sampleSeconds * drop.d + Math.sin(sampleSeconds * 0.92 + drop.j) * 11;
      const x = (((rawX % xSpan) + xSpan) % xSpan) - 50;
      const slant = drop.l * (drop.d + wind);
      const primaryAlpha = Math.min(1, drop.a * alphaScale);
      ctx.globalAlpha = primaryAlpha;
      ctx.lineWidth = drop.w;
      ctx.beginPath();
      ctx.moveTo(x + slant * 0.56, y - drop.l * 0.56);
      ctx.lineTo(x, y);
      ctx.stroke();

      ctx.globalAlpha = primaryAlpha * 0.45;
      ctx.beginPath();
      ctx.moveTo(x + slant, y - drop.l);
      ctx.lineTo(x + slant * 0.56, y - drop.l * 0.56);
      ctx.stroke();
    }
    ctx.restore();
  };

  return {
    resize,
    render,
    resetTransient: () => {
      bolt = null;
    },
    dispose: () => {
      bolt = null;
      drops = [];
      ctx?.clearRect(0, 0, width, height);
    },
  };
}
