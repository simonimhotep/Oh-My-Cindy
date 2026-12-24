import { useEffect, useId, useSyncExternalStore } from 'react';

const listeners = new Set<() => void>();
const owners: string[] = [];
let activeOwner: string | null = null;

function notify(): void {
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot(): string | null {
  return activeOwner;
}

function register(owner: string): () => void {
  owners.push(owner);
  if (activeOwner === null) activeOwner = owner;
  notify();
  return () => {
    const index = owners.indexOf(owner);
    if (index !== -1) owners.splice(index, 1);
    if (activeOwner === owner) activeOwner = owners[0] ?? null;
    notify();
  };
}

export function useComposerEffectOwner(enabled: boolean): boolean {
  const owner = useId();
  useEffect(() => {
    if (!enabled) return undefined;
    return register(owner);
  }, [enabled, owner]);
  const active = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  return enabled && active === owner;
}

export function _resetComposerEffectOwnersForTests(): void {
  owners.length = 0;
  activeOwner = null;
  listeners.clear();
}
