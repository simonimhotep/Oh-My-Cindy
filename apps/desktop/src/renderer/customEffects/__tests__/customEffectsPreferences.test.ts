// @vitest-environment jsdom

import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';

import {
  _resetCustomEffectsPreferencesForTests,
  useCustomEffectsPreferences,
} from '../customEffectsPreferences';

const COMPOSER_KEY = 'appearance.customComposerEffect';
const BACKGROUND_KEY = 'appearance.customBackgroundEffect';

describe('custom effects preferences', () => {
  beforeEach(() => {
    localStorage.clear();
    _resetCustomEffectsPreferencesForTests();
  });

  it('defaults both selections to off without writing storage', () => {
    const { result } = renderHook(() => useCustomEffectsPreferences());

    expect(result.current.composer).toBe('off');
    expect(result.current.background).toBe('off');
    expect(localStorage.getItem(COMPOSER_KEY)).toBeNull();
    expect(localStorage.getItem(BACKGROUND_KEY)).toBeNull();
  });

  it('keeps one composer character and one background effect selected', () => {
    const { result } = renderHook(() => useCustomEffectsPreferences());

    act(() => result.current.setComposer('whale'));
    expect(result.current.composer).toBe('whale');
    expect(result.current.background).toBe('off');
    expect(localStorage.getItem(COMPOSER_KEY)).toBe('whale');

    act(() => result.current.setComposer('dario'));
    expect(result.current.composer).toBe('dario');
    expect(localStorage.getItem(COMPOSER_KEY)).toBe('dario');

    act(() => result.current.setBackground('rain'));
    expect(result.current.background).toBe('rain');
    expect(result.current.composer).toBe('dario');
    expect(localStorage.getItem(BACKGROUND_KEY)).toBe('rain');

    act(() => result.current.setBackground('galaxy'));
    expect(result.current.background).toBe('galaxy');
    expect(localStorage.getItem(BACKGROUND_KEY)).toBe('galaxy');

    act(() => result.current.setBackground('kerr'));
    expect(result.current.background).toBe('kerr');
    expect(localStorage.getItem(BACKGROUND_KEY)).toBe('kerr');

    act(() => result.current.setComposer('off'));
    act(() => result.current.setBackground('off'));
    expect(result.current.composer).toBe('off');
    expect(result.current.background).toBe('off');
    expect(localStorage.getItem(COMPOSER_KEY)).toBeNull();
    expect(localStorage.getItem(BACKGROUND_KEY)).toBeNull();
  });

  it('syncs storage changes and restores defaults after a clear', () => {
    const { result } = renderHook(() => useCustomEffectsPreferences());

    act(() => {
      localStorage.setItem(COMPOSER_KEY, 'whale');
      localStorage.setItem(BACKGROUND_KEY, 'rain');
      window.dispatchEvent(new StorageEvent('storage', { key: COMPOSER_KEY, newValue: 'whale' }));
      window.dispatchEvent(new StorageEvent('storage', { key: BACKGROUND_KEY, newValue: 'rain' }));
    });
    expect(result.current.composer).toBe('whale');
    expect(result.current.background).toBe('rain');

    act(() => {
      localStorage.clear();
      window.dispatchEvent(new StorageEvent('storage', { key: null, newValue: null }));
    });
    expect(result.current.composer).toBe('off');
    expect(result.current.background).toBe('off');
  });

  it('ignores unknown stored values', () => {
    localStorage.setItem(COMPOSER_KEY, 'unknown');
    localStorage.setItem(BACKGROUND_KEY, 'unknown');
    _resetCustomEffectsPreferencesForTests();

    const { result } = renderHook(() => useCustomEffectsPreferences());
    expect(result.current.composer).toBe('off');
    expect(result.current.background).toBe('off');
  });

  it('restores persisted selections after the preference store is restarted', () => {
    const first = renderHook(() => useCustomEffectsPreferences());
    act(() => {
      first.result.current.setComposer('dario');
      first.result.current.setBackground('kerr');
    });
    first.unmount();
    _resetCustomEffectsPreferencesForTests();

    const restarted = renderHook(() => useCustomEffectsPreferences());
    expect(restarted.result.current.composer).toBe('dario');
    expect(restarted.result.current.background).toBe('kerr');
  });
});
