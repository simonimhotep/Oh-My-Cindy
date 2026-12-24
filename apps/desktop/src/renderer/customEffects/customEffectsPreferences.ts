import { useSyncExternalStore } from 'react';

export const CUSTOM_COMPOSER_EFFECT_KEY = 'appearance.customComposerEffect';
export const CUSTOM_BACKGROUND_EFFECT_KEY = 'appearance.customBackgroundEffect';

export type CustomComposerEffect = 'off' | 'whale' | 'dario';
export type CustomBackgroundEffect = 'off' | 'rain' | 'galaxy' | 'kerr';

let composer: CustomComposerEffect | null = null;
let background: CustomBackgroundEffect | null = null;
const listeners = new Set<() => void>();

function parseComposer(value: string | null): CustomComposerEffect {
  return value === 'whale' || value === 'dario' ? value : 'off';
}

function parseBackground(value: string | null): CustomBackgroundEffect {
  return value === 'rain' || value === 'galaxy' || value === 'kerr' ? value : 'off';
}

function readComposer(): CustomComposerEffect {
  try {
    return parseComposer(localStorage.getItem(CUSTOM_COMPOSER_EFFECT_KEY));
  } catch {
    return 'off';
  }
}

function readBackground(): CustomBackgroundEffect {
  try {
    return parseBackground(localStorage.getItem(CUSTOM_BACKGROUND_EFFECT_KEY));
  } catch {
    return 'off';
  }
}

function persist(key: string, value: string | null): void {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
  }
}

function emit(): void {
  listeners.forEach((listener) => listener());
}

function onStorage(event: StorageEvent): void {
  if (event.key === null) {
    composer = 'off';
    background = 'off';
  } else if (event.key === CUSTOM_COMPOSER_EFFECT_KEY) {
    composer = parseComposer(event.newValue);
  } else if (event.key === CUSTOM_BACKGROUND_EFFECT_KEY) {
    background = parseBackground(event.newValue);
  } else {
    return;
  }
  emit();
}

function stopWatching(): void {
  if (typeof window !== 'undefined') window.removeEventListener('storage', onStorage);
}

function subscribe(listener: () => void): () => void {
  if (!listeners.size) {
    composer = readComposer();
    background = readBackground();
    if (typeof window !== 'undefined') window.addEventListener('storage', onStorage);
  }
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (!listeners.size) stopWatching();
  };
}

function getComposer(): CustomComposerEffect {
  return (composer ??= readComposer());
}

function getBackground(): CustomBackgroundEffect {
  return (background ??= readBackground());
}

export function setCustomComposerEffect(next: CustomComposerEffect): void {
  composer = next;
  persist(CUSTOM_COMPOSER_EFFECT_KEY, next === 'off' ? null : next);
  emit();
}

export function setCustomBackgroundEffect(next: CustomBackgroundEffect): void {
  background = next;
  persist(CUSTOM_BACKGROUND_EFFECT_KEY, next === 'off' ? null : next);
  emit();
}

export function useCustomEffectsPreferences() {
  const currentComposer = useSyncExternalStore(subscribe, getComposer, getComposer);
  const currentBackground = useSyncExternalStore(subscribe, getBackground, getBackground);
  return {
    composer: currentComposer,
    background: currentBackground,
    setComposer: setCustomComposerEffect,
    setBackground: setCustomBackgroundEffect,
  };
}

export function _resetCustomEffectsPreferencesForTests(): void {
  composer = null;
  background = null;
  listeners.clear();
  stopWatching();
}
