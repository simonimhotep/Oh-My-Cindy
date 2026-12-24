// @vitest-environment jsdom

import { act, cleanup, render, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AppearanceMotionContext } from '@/appearance/AppearanceMotionContext';
import {
  _resetCustomEffectsPreferencesForTests,
} from '../customEffectsPreferences';
import { CustomEffectsBackground } from '../CustomEffectsBackground';
import { nextLightningDelaySeconds } from '../rainLightningRenderer';

let originalElectronAPI: typeof window.electronAPI;
let originalMatchMedia: typeof window.matchMedia;

beforeEach(() => {
  localStorage.clear();
  _resetCustomEffectsPreferencesForTests();
  originalElectronAPI = window.electronAPI;
  originalMatchMedia = window.matchMedia;
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    writable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  });
  vi.spyOn(document, 'hasFocus').mockReturnValue(true);
});

afterEach(() => {
  cleanup();
  delete document.documentElement.dataset.customEffectsActive;
  delete document.documentElement.dataset.wallpaperPlaying;
  window.electronAPI = originalElectronAPI;
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    writable: true,
    value: originalMatchMedia,
  });
  vi.restoreAllMocks();
});

describe('CustomEffectsBackground', () => {
  it.each(['rain', 'galaxy', 'kerr'] as const)('renders the selected %s full-window layer and cleans it up', (effect) => {
    localStorage.setItem('appearance.customBackgroundEffect', effect);
    _resetCustomEffectsPreferencesForTests();
    const { unmount } = render(<CustomEffectsBackground />);

    const layer = document.body.querySelector(`[data-custom-effects-background="${effect}"]`);
    expect(layer).not.toBeNull();
    expect(layer?.querySelector('.custom-effects-canvas')).not.toBeNull();
    expect(Boolean(layer?.querySelector('.custom-effects-webgl'))).toBe(effect !== 'rain');
    expect(document.documentElement.dataset.customEffectsActive).toBe('true');

    unmount();
    expect(document.body.querySelector('[data-custom-effects-background]')).toBeNull();
    expect(document.documentElement.dataset.customEffectsActive).toBeUndefined();
  });

  it('schedules lightning intervals between 8 and 15 seconds', () => {
    expect(nextLightningDelaySeconds(() => 0)).toBe(8);
    expect(nextLightningDelaySeconds(() => 0.5)).toBe(11.5);
    expect(nextLightningDelaySeconds(() => 1)).toBe(15);
  });

  it('renders no layer when background effects are off', () => {
    render(<CustomEffectsBackground />);
    expect(document.body.querySelector('[data-custom-effects-background]')).toBeNull();
  });

  it('pauses animation when application reduced motion is enabled', () => {
    localStorage.setItem('appearance.customBackgroundEffect', 'rain');
    _resetCustomEffectsPreferencesForTests();
    const { rerender } = render(
      <AppearanceMotionContext.Provider value={true}>
        <CustomEffectsBackground />
      </AppearanceMotionContext.Provider>,
    );

    expect(
      document.body.querySelector('[data-custom-effects-background="rain"]')?.getAttribute('data-custom-effects-animated'),
    ).toBe('false');

    rerender(
      <AppearanceMotionContext.Provider value={false}>
        <CustomEffectsBackground />
      </AppearanceMotionContext.Provider>,
    );

    expect(
      document.body.querySelector('[data-custom-effects-background="rain"]')?.getAttribute('data-custom-effects-animated'),
    ).toBe('true');
  });

  it('pauses animation under software compositing and reacts to live changes', () => {
    let listener: ((next: boolean) => void) | undefined;
    const unsubscribe = vi.fn();
    window.electronAPI = {
      ...originalElectronAPI,
      gpuFallback: true,
      onSoftwareCompositingChanged: vi.fn((cb: (next: boolean) => void) => {
        listener = cb;
        return unsubscribe;
      }),
    };
    localStorage.setItem('appearance.customBackgroundEffect', 'galaxy');
    _resetCustomEffectsPreferencesForTests();
    const { unmount } = render(<CustomEffectsBackground />);

    const layer = () => document.body.querySelector('[data-custom-effects-background="galaxy"]');
    expect(layer()?.getAttribute('data-custom-effects-animated')).toBe('false');

    act(() => {
      listener?.(false);
    });
    expect(layer()?.getAttribute('data-custom-effects-animated')).toBe('true');

    act(() => {
      listener?.(true);
    });
    expect(layer()?.getAttribute('data-custom-effects-animated')).toBe('false');

    unmount();
    expect(unsubscribe).toHaveBeenCalledOnce();
  });

  it('pauses animation while a dynamic wallpaper is playing and resumes when stopped', async () => {
    document.documentElement.dataset.wallpaperPlaying = 'true';
    localStorage.setItem('appearance.customBackgroundEffect', 'galaxy');
    _resetCustomEffectsPreferencesForTests();
    render(<CustomEffectsBackground />);

    const layer = () => document.body.querySelector('[data-custom-effects-background="galaxy"]');
    expect(layer()?.getAttribute('data-custom-effects-animated')).toBe('false');

    delete document.documentElement.dataset.wallpaperPlaying;
    await waitFor(() => expect(layer()?.getAttribute('data-custom-effects-animated')).toBe('true'));

    document.documentElement.dataset.wallpaperPlaying = 'true';
    await waitFor(() => expect(layer()?.getAttribute('data-custom-effects-animated')).toBe('false'));
  });
});
