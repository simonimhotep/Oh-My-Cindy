import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { useWindowShown, useWindowVisible } from '@/hooks/useWindowVisible';
import { customEffectsShouldAnimate } from './customEffectsMotion';
import { useCustomEffectsPreferences, type CustomBackgroundEffect } from './customEffectsPreferences';
import type { CustomEffectRenderer } from './customEffectsRendererTypes';
import { createGalaxyOrbitRenderer } from './galaxyOrbitRenderer';
import { createKerrBlackHoleRenderer } from './kerrBlackHoleRenderer';
import { createRainLightningRenderer } from './rainLightningRenderer';
import './customEffects.css';

type ActiveBackgroundEffect = Exclude<CustomBackgroundEffect, 'off'>;

function readWallpaperActive(): boolean {
  if (typeof document === 'undefined') return false;
  const { dataset } = document.documentElement;
  return dataset.wallpaperActive === 'true' || dataset.desktopBackground === 'true';
}

function readIsDark(): boolean {
  if (typeof document === 'undefined') return false;
  return document.documentElement.classList.contains('dark');
}

function createEffectRenderer(
  effect: ActiveBackgroundEffect,
  glCanvas: HTMLCanvasElement | null,
  overlayCanvas: HTMLCanvasElement,
): CustomEffectRenderer {
  if (effect === 'rain') return createRainLightningRenderer(overlayCanvas);
  if (effect === 'galaxy') return createGalaxyOrbitRenderer(glCanvas ?? overlayCanvas, overlayCanvas);
  return createKerrBlackHoleRenderer(glCanvas ?? overlayCanvas, overlayCanvas);
}

function CustomEffectsBackgroundLayer({ effect }: { effect: ActiveBackgroundEffect }) {
  const reduced = useReducedMotion();
  const focused = useWindowVisible();
  const shown = useWindowShown();
  const glCanvasRef = useRef<HTMLCanvasElement>(null);
  const overlayCanvasRef = useRef<HTMLCanvasElement>(null);
  const [software, setSoftware] = useState(() => typeof window !== 'undefined' && window.electronAPI?.gpuFallback === true);
  const [wallpaperPlaying, setWallpaperPlaying] = useState(
    () => typeof document !== 'undefined' && document.documentElement.dataset.wallpaperPlaying === 'true',
  );
  const [wallpaperActive, setWallpaperActive] = useState(readWallpaperActive);
  const [isDark, setIsDark] = useState(readIsDark);

  useEffect(() => {
    const syncRootState = () => {
      setWallpaperPlaying(document.documentElement.dataset.wallpaperPlaying === 'true');
      setWallpaperActive(readWallpaperActive());
      setIsDark(readIsDark());
    };
    const offSoftware = window.electronAPI?.onSoftwareCompositingChanged?.((next) => setSoftware(next));
    setSoftware(window.electronAPI?.gpuFallback === true);
    const rootObserver = new MutationObserver(syncRootState);
    rootObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-wallpaper-playing', 'data-wallpaper-active', 'data-desktop-background', 'class'],
    });
    syncRootState();
    return () => {
      offSoftware?.();
      rootObserver.disconnect();
    };
  }, []);

  useLayoutEffect(() => {
    const root = document.documentElement;
    root.dataset.customEffectsActive = 'true';
    return () => {
      delete root.dataset.customEffectsActive;
    };
  }, []);

  const animate = customEffectsShouldAnimate(focused && shown, reduced, software, wallpaperPlaying);
  const optionsRef = useRef({ hasWallpaper: wallpaperActive, isDark, animate, software });
  optionsRef.current = { hasWallpaper: wallpaperActive, isDark, animate, software };

  const rendererRef = useRef<CustomEffectRenderer | null>(null);
  const secondsRef = useRef(0);

  useEffect(() => {
    const overlayCanvas = overlayCanvasRef.current;
    if (!overlayCanvas) return undefined;
    const glCanvas = effect === 'rain' ? null : glCanvasRef.current;
    const renderer = createEffectRenderer(effect, glCanvas, overlayCanvas);
    rendererRef.current = renderer;
    secondsRef.current = 0;

    const resizeAndPaint = () => {
      renderer.resize(window.innerWidth || 1, window.innerHeight || 1, window.devicePixelRatio || 1);
      renderer.render(secondsRef.current, optionsRef.current);
    };
    resizeAndPaint();

    window.addEventListener('resize', resizeAndPaint);
    return () => {
      window.removeEventListener('resize', resizeAndPaint);
      rendererRef.current = null;
      renderer.dispose();
    };
  }, [effect]);

  useEffect(() => {
    const renderer = rendererRef.current;
    if (!renderer) return undefined;
    if (!animate) {
      renderer.resetTransient?.();
      renderer.render(secondsRef.current, optionsRef.current);
      return undefined;
    }

    const frameIntervalMs = effect === 'kerr' ? 1000 / 31 : 1000 / 45;
    let frameId = 0;
    let lastTimestamp = 0;

    const step = (now: number) => {
      frameId = window.requestAnimationFrame(step);
      if (lastTimestamp > 0 && now - lastTimestamp < frameIntervalMs) return;
      const dt = lastTimestamp > 0 ? Math.min(0.12, (now - lastTimestamp) / 1000) : 0;
      lastTimestamp = now;
      secondsRef.current += dt;
      renderer.render(secondsRef.current, optionsRef.current);
    };

    renderer.render(secondsRef.current, optionsRef.current);
    frameId = window.requestAnimationFrame(step);
    return () => {
      window.cancelAnimationFrame(frameId);
      renderer.resetTransient?.();
    };
  }, [effect, animate, wallpaperActive, isDark, software]);

  return createPortal(
    <div
      className={`custom-effects-background custom-effects-background--${effect}`}
      data-custom-effects-background={effect}
      data-custom-effects-animated={animate ? 'true' : 'false'}
      data-custom-effects-wallpaper={wallpaperActive ? 'true' : 'false'}
      aria-hidden="true"
    >
      {effect !== 'rain' ? <canvas key={effect} ref={glCanvasRef} className="custom-effects-webgl" /> : null}
      <canvas key={`overlay-${effect}`} ref={overlayCanvasRef} className="custom-effects-canvas" />
    </div>,
    document.body,
  );
}

export function CustomEffectsBackground() {
  const { background } = useCustomEffectsPreferences();
  if (background === 'off' || typeof document === 'undefined' || !document.body) return null;
  return <CustomEffectsBackgroundLayer effect={background} />;
}
