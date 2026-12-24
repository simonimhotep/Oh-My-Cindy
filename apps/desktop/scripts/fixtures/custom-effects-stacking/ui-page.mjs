import assert from 'node:assert/strict';
import sharp from 'sharp';

const backgroundKey = 'appearance.customBackgroundEffect';

async function nextPaint(page) {
  await page.evaluate(() => new Promise((resolve) => {
    requestAnimationFrame(() => requestAnimationFrame(resolve));
  }));
}

async function visiblePixelDifference(page) {
  const layer = page.locator('[data-custom-effects-background]');
  const visible = await page.screenshot({ animations: 'disabled' });
  await layer.evaluate((element) => { element.style.display = 'none'; });
  await nextPaint(page);
  const hidden = await page.screenshot({ animations: 'disabled' });
  await layer.evaluate((element) => { element.style.removeProperty('display'); });
  await nextPaint(page);
  const [before, after] = await Promise.all([
    sharp(visible).removeAlpha().raw().toBuffer({ resolveWithObject: true }),
    sharp(hidden).removeAlpha().raw().toBuffer({ resolveWithObject: true }),
  ]);
  assert.equal(before.info.width, after.info.width);
  assert.equal(before.info.height, after.info.height);
  let changed = 0;
  for (let index = 0; index < before.data.length; index += before.info.channels) {
    const delta = Math.abs(before.data[index] - after.data[index])
      + Math.abs(before.data[index + 1] - after.data[index + 1])
      + Math.abs(before.data[index + 2] - after.data[index + 2]);
    if (delta > 12) changed += 1;
  }
  return changed;
}

export default {
  name: 'custom-effects-stacking',
  entry: './fixture.tsx',
  viewport: { width: 800, height: 600 },
  real: 'Real global CSS, nested bg-content-area and settings-bg containers, wallpaper hook, dynamic WallpaperVideo portal and custom background portal layer',
  notCovered: 'Native window lifecycle and software compositing',
  cases: {
    default: {
      about: 'The custom background is visibly painted over a real wallpaper without hiding the interface',
      storage: { [backgroundKey]: 'galaxy' },
    },
    'no-wallpaper': {
      about: 'The custom background remains visible through real nested containers when no wallpaper is active',
      storage: { [backgroundKey]: 'galaxy' },
    },
    'dynamic-video-remount': {
      about: 'The custom background stays above a dynamic WallpaperVideo portal even after a keyed remount',
      storage: { [backgroundKey]: 'galaxy' },
    },
    'kerr-with-wallpaper': {
      about: 'The Kerr black hole overlays a real wallpaper without hiding the interface',
      storage: { [backgroundKey]: 'kerr' },
    },
  },
  async check(page, ui) {
    assert.equal(await page.locator('[data-custom-effects-background]').count(), 1);
    if (ui.case === 'dynamic-video-remount') {
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      await page.waitForFunction(() => {
        const video = document.querySelector('.app-wallpaper-video');
        return Boolean(video && video.style.opacity === '1' && document.documentElement.dataset.wallpaperPlaying === 'true');
      });
      await page.evaluate(() => {
        window.__previousWallpaperVideo = document.querySelector('.app-wallpaper-video');
      });
      await page.getByTestId('remount-video').click();
      await page.waitForFunction(() => {
        const layer = document.querySelector('[data-custom-effects-background]');
        const video = document.querySelector('.app-wallpaper-video');
        return Boolean(
          layer
          && video
          && video !== window.__previousWallpaperVideo
          && video.style.opacity === '1'
          && (layer.compareDocumentPosition(video) & Node.DOCUMENT_POSITION_FOLLOWING),
        );
      });
      await nextPaint(page);
      const zIndexes = await page.evaluate(() => {
        const layer = document.querySelector('[data-custom-effects-background]');
        const video = document.querySelector('.app-wallpaper-video');
        return {
          layer: layer ? getComputedStyle(layer).zIndex : null,
          video: video ? getComputedStyle(video).zIndex : null,
        };
      });
      assert.deepEqual(zIndexes, { layer: '-1', video: '-2' });
    }
    const backgroundHit = await page.evaluate(() => {
      const layer = document.querySelector('[data-custom-effects-background]');
      const video = document.querySelector('.app-wallpaper-video');
      const root = document.getElementById('root');
      const subject = document.querySelector('[data-stacking-subject]');
      if (!layer || !root || !subject) return false;
      const elements = [layer, root, subject, ...(video ? [video] : [])];
      const previous = elements.map((element) => element.style.pointerEvents);
      try {
        layer.style.pointerEvents = 'auto';
        if (video) video.style.pointerEvents = 'auto';
        root.style.pointerEvents = 'none';
        subject.style.pointerEvents = 'none';
        const hit = document.elementFromPoint(innerWidth / 2, innerHeight / 2);
        return hit === layer || layer.contains(hit);
      } finally {
        elements.forEach((element, index) => { element.style.pointerEvents = previous[index]; });
      }
    });
    assert.ok(backgroundHit, `${ui.case}: the custom background must be above the wallpaper layer`);
    const changed = await visiblePixelDifference(page);
    assert.ok(
      changed > 100,
      `${ui.case}: custom background must be visibly painted; changed pixels=${changed}`,
    );
    const interfaceHit = await page.locator('[data-stacking-subject]').evaluate((element) => {
      const rect = element.getBoundingClientRect();
      const hit = document.elementFromPoint(rect.left + 20, rect.top + 20);
      return hit === element || element.contains(hit);
    });
    assert.ok(interfaceHit, 'the background layer must not cover the interface');
    await ui.capture(ui.case);
  },
};
