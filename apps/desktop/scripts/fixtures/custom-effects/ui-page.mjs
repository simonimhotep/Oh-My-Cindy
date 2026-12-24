import assert from 'node:assert/strict';
import sharp from 'sharp';

const composerKey = 'appearance.customComposerEffect';
const backgroundKey = 'appearance.customBackgroundEffect';
const staticFallbackCases = new Set(['application-reduced-motion', 'software-compositing', 'wallpaper-playing']);

async function nextPaint(page) {
  await page.evaluate(() => new Promise((resolve) => {
    requestAnimationFrame(() => requestAnimationFrame(resolve));
  }));
}

async function selectBackground(page, ui, effect) {
  await page.locator('[data-setting-id="settings.appearance.customEffects.background.label"]').click();
  await page.getByRole('option', {
    name: await ui.t(`settings.appearance.customEffects.background.options.${effect}`),
    exact: true,
  }).click();
  await page.waitForFunction(({ key, effect }) => {
    const layer = document.querySelector('[data-custom-effects-background]');
    return localStorage.getItem(key) === effect
      && layer?.getAttribute('data-custom-effects-background') === effect;
  }, { key: backgroundKey, effect });
  await nextPaint(page);
}

async function visibleBackgroundPixels(page) {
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
  name: 'custom-effects',
  entry: './fixture.tsx',
  viewport: { width: 1040, height: 760 },
  real: 'ComposerEffects, CustomEffectsBackground, CustomEffectsSettings, local character assets, WebGL2/Canvas renderers, theme tokens and translations',
  notCovered: 'Full ChatInput, BotGroupComposer and App integration; native window lifecycle and wallpaper playback',
  cases: {
    default: {
      about: 'Whale Girl (52px at cat perch) with night rain, then switch to Dario Amodei with rotating galaxy and Kerr black hole',
      storage: { [composerKey]: 'whale', [backgroundKey]: 'rain' },
    },
    off: {
      about: 'No character or background effect when both selectors are off',
      storage: {},
    },
    'seasonal-snow': {
      about: 'A custom background is the only active background motion when seasonal snow is enabled',
      storage: { [backgroundKey]: 'rain', 'appearance.limitedAppearancePreference': 'christmas' },
    },
    'application-reduced-motion': {
      about: 'Application reduced motion keeps visible static galaxy, Kerr black hole, and rain without relying on the OS preference',
      storage: { [backgroundKey]: 'galaxy' },
    },
    'software-compositing': {
      about: 'Software compositing keeps custom backgrounds visible as static effects',
      storage: { [backgroundKey]: 'galaxy' },
    },
    'wallpaper-playing': {
      about: 'Dynamic wallpaper playback keeps custom backgrounds visible as static effects',
      storage: { [backgroundKey]: 'kerr' },
    },
  },
  async check(page, ui) {
    const characters = page.locator('[data-effect]');
    const backgrounds = page.locator('[data-custom-effects-background]');
    if (staticFallbackCases.has(ui.case)) {
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      await page.waitForFunction(() => !matchMedia('(prefers-reduced-motion: reduce)').matches);
      await nextPaint(page);
      assert.equal(await backgrounds.getAttribute('data-custom-effects-animated'), 'false');
      const initialChanged = await visibleBackgroundPixels(page);
      assert.ok(initialChanged > 100, `${ui.case}: initial paused background must remain visible; changed=${initialChanged}`);
      await selectBackground(page, ui, 'rain');
      assert.equal(await backgrounds.getAttribute('data-custom-effects-animated'), 'false');
      const rainChanged = await visibleBackgroundPixels(page);
      assert.ok(rainChanged > 100, `${ui.case}: paused rain must remain visible; changed=${rainChanged}`);
      await ui.capture(`${ui.case}-static`);
      return;
    }
    if (ui.case === 'seasonal-snow') {
      const snow = page.locator('.winter-field');
      assert.equal(
        await snow.count(),
        0,
        'a custom background should unmount seasonal snow instead of running it alongside the custom effect',
      );
      assert.equal(await backgrounds.count(), 1);
      await ui.capture('seasonal-snow-suppressed');
      return;
    }
    if (ui.case === 'off') {
      assert.equal(await characters.count(), 0);
      assert.equal(await backgrounds.count(), 0);
      return;
    }

    assert.equal(await characters.count(), 1);
    assert.equal(await backgrounds.count(), 1);
    assert.equal(await characters.first().getAttribute('data-effect'), 'whale');
    assert.equal(await backgrounds.first().getAttribute('data-custom-effects-background'), 'rain');
    assert.ok(await characters.locator('img').evaluate((image) => image.complete && image.naturalWidth > 0));
    const characterBox = await characters.first().evaluate((element) => {
      const style = getComputedStyle(element);
      return {
        width: style.width,
        height: style.height,
        perch: element.style.getPropertyValue('--winter-perch-left'),
      };
    });
    assert.equal(characterBox.width, '52px');
    assert.equal(characterBox.height, '52px');
    assert.ok(characterBox.perch.endsWith('px'), `character should follow cat perch; got ${characterBox.perch}`);
    const layer = await backgrounds.first().evaluate((element) => {
      const style = getComputedStyle(element);
      const box = element.getBoundingClientRect();
      return { position: style.position, width: box.width, height: box.height };
    });
    assert.equal(layer.position, 'fixed');
    assert.equal(layer.width, ui.viewport.width);
    assert.equal(layer.height, ui.viewport.height);
    const rainPixels = await visibleBackgroundPixels(page);
    assert.ok(rainPixels > 100, `rain should paint visible pixels; changed=${rainPixels}`);

    await page.locator('[data-setting-id="settings.appearance.customEffects.composer.label"]').click();
    await page.getByRole('option', { name: await ui.t('settings.appearance.customEffects.composer.options.dario'), exact: true }).click();
    await page.waitForFunction((key) => localStorage.getItem(key) === 'dario', composerKey);
    await selectBackground(page, ui, 'galaxy');

    assert.equal(await characters.count(), 1);
    assert.equal(await backgrounds.count(), 1);
    assert.equal(await characters.first().getAttribute('data-effect'), 'dario');
    assert.equal(await backgrounds.first().getAttribute('data-custom-effects-background'), 'galaxy');
    const galaxyPixels = await visibleBackgroundPixels(page);
    assert.ok(galaxyPixels > 1000, `galaxy should paint visible pixels; changed=${galaxyPixels}`);
    await ui.capture('galaxy');

    await selectBackground(page, ui, 'kerr');
    assert.equal(await backgrounds.first().getAttribute('data-custom-effects-background'), 'kerr');
    const kerrWebglReady = await page.locator('.custom-effects-webgl').evaluate((canvas) => {
      const gl = canvas.getContext('webgl2');
      return Boolean(gl && !gl.isContextLost() && canvas.width > 100 && canvas.height > 100);
    });
    assert.ok(kerrWebglReady, 'switching from galaxy to kerr must mount a fresh non-lost WebGL2 context');
    const kerrPixels = await visibleBackgroundPixels(page);
    assert.ok(kerrPixels > 1000, `kerr black hole should paint visible pixels; changed=${kerrPixels}`);
    await ui.capture('kerr');
  },
};
