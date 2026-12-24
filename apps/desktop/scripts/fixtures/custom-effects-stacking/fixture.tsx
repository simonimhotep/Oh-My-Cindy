import { useEffect, useState } from 'react';
import { ctx, mountPage } from '../../ui-page/harness';
import { WallpaperVideo } from '../../../src/renderer/components/layout/WallpaperVideo';
import { CustomEffectsBackground } from '../../../src/renderer/customEffects/CustomEffectsBackground';
import { useWallpaperBackground } from '../../../src/renderer/hooks/useWallpaperBackground';
import wallpaper from '../../../src/renderer/assets/wallpapers/cindy-window.webp';
import '../../../src/renderer/styles/globals.css';

function useSyntheticVideoUrl(enabled: boolean): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!enabled) return undefined;
    let active = true;
    let createdUrl: string | null = null;
    let frameId = 0;
    let stopTimer = 0;
    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 64;
    const context = canvas.getContext('2d');
    if (!context || typeof canvas.captureStream !== 'function' || typeof MediaRecorder === 'undefined') {
      return undefined;
    }
    let frame = 0;
    const draw = () => {
      context.fillStyle = '#1b4f72';
      context.fillRect(0, 0, canvas.width, canvas.height);
      const offset = (frame * 4) % (canvas.width - 16);
      context.fillStyle = '#2e86c1';
      context.fillRect(offset, offset, 16, 16);
      frame += 1;
      if (active) frameId = window.requestAnimationFrame(draw);
    };
    draw();
    const stream = canvas.captureStream(30);
    const mimeType = ['video/webm;codecs=vp8', 'video/webm'].find((candidate) => MediaRecorder.isTypeSupported(candidate));
    const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
    const chunks: BlobPart[] = [];
    const stopRecorder = () => {
      if (recorder.state !== 'inactive') recorder.stop();
    };
    recorder.ondataavailable = (event) => {
      if (event.data.size > 0) chunks.push(event.data);
      if (chunks.length >= 2) stopRecorder();
    };
    recorder.onstop = () => {
      window.cancelAnimationFrame(frameId);
      window.clearTimeout(stopTimer);
      stream.getTracks().forEach((track) => track.stop());
      if (!active || chunks.length === 0) return;
      const blob = new Blob(chunks, { type: mimeType ?? 'video/webm' });
      if (blob.size === 0) return;
      createdUrl = URL.createObjectURL(blob);
      setUrl(createdUrl);
    };
    recorder.start(50);
    stopTimer = window.setTimeout(() => {
      if (chunks.length >= 1) stopRecorder();
    }, 600);
    return () => {
      active = false;
      window.cancelAnimationFrame(frameId);
      window.clearTimeout(stopTimer);
      stopRecorder();
      stream.getTracks().forEach((track) => track.stop());
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [enabled]);
  return url;
}

function StackingScene({ wallpaperEnabled, dynamicVideo }: { wallpaperEnabled: boolean; dynamicVideo: boolean }) {
  const [wallpaperId, setWallpaperId] = useState<'cindy-window' | 'cindy-studio'>('cindy-window');
  const videoUrl = useSyntheticVideoUrl(dynamicVideo);
  useWallpaperBackground({
    background: wallpaperEnabled ? `url("${wallpaper}")` : undefined,
    visibility: wallpaperEnabled ? 1 : 0,
    blur: 0,
    reducedMotion: !dynamicVideo,
  });
  return (
    <>
      <CustomEffectsBackground />
      {dynamicVideo && videoUrl ? (
        <WallpaperVideo
          wallpaperId={wallpaperId}
          motion="dynamic"
          officialVideoUrl={videoUrl}
        />
      ) : null}
      <div className="relative flex h-screen bg-content-area text-[var(--text-primary)]">
        <main
          className="relative flex flex-1 flex-col overflow-hidden bg-content-area p-6"
          data-stacking-subject
        >
          <div className="bg-[var(--settings-bg)] p-4">
            <p>Stacking probe</p>
            {dynamicVideo ? (
              <button
                type="button"
                data-testid="remount-video"
                onClick={() => setWallpaperId((current) => (current === 'cindy-window' ? 'cindy-studio' : 'cindy-window'))}
              >
                Remount video
              </button>
            ) : null}
          </div>
        </main>
      </div>
    </>
  );
}

mountPage({
  host: {
    gpuFallback: false,
    onSoftwareCompositingChanged: () => () => {},
  },
  render: () => (
    <StackingScene
      wallpaperEnabled={ctx.case !== 'no-wallpaper'}
      dynamicVideo={ctx.case === 'dynamic-video-remount'}
    />
  ),
});
