// @vitest-environment jsdom

import { act, cleanup, render, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { _resetWinterPerchForTests, saveWinterPerch } from '@/components/xmas/watchWinterPerch';
import { ComposerEffects } from '../ComposerEffects';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

beforeEach(() => {
  localStorage.clear();
  _resetWinterPerchForTests();
});

afterEach(() => {
  cleanup();
  window.history.replaceState(window.history.state, '', '/');
  vi.restoreAllMocks();
});

describe('ComposerEffects', () => {
  it('renders nothing when no character is selected', () => {
    const { container } = render(<ComposerEffects effect="off" />);
    expect(container.firstChild).toBeNull();
  });

  it.each(['whale', 'dario'] as const)('renders only the selected %s character', (effect) => {
    const { container } = render(<ComposerEffects effect={effect} />);
    expect(container.querySelectorAll('img')).toHaveLength(1);
    expect(container.firstElementChild?.getAttribute('data-effect')).toBe(effect);
  });

  it('tracks the saved cat perch offset along the composer width', async () => {
    const { container } = render(
      <div style={{ width: '600px' }}>
        <ComposerEffects effect="whale" />
      </div>,
    );
    const parent = container.firstElementChild as HTMLElement;
    const badge = container.querySelector<HTMLElement>('[data-effect="whale"]')!;
    vi.spyOn(parent, 'getBoundingClientRect').mockReturnValue({
      left: 100,
      right: 700,
      top: 0,
      bottom: 80,
      width: 600,
      height: 80,
      x: 100,
      y: 0,
      toJSON: () => ({}),
    });
    Object.defineProperty(badge, 'offsetWidth', { configurable: true, value: 52 });

    act(() => {
      saveWinterPerch(0.5);
    });

    await waitFor(() => {
      expect(badge.style.getPropertyValue('--winter-perch-left')).toBe('272px');
    });
  });

  it('shows only one character when multiple composers are mounted', () => {
    const { container } = render(
      <>
        <ComposerEffects effect="whale" />
        <ComposerEffects effect="dario" />
      </>,
    );
    expect(container.querySelectorAll('img')).toHaveLength(1);
  });

  it('moves the character to the remaining composer when the owner unmounts', () => {
    const view = render(
      <>
        <ComposerEffects effect="whale" />
        <ComposerEffects effect="dario" />
      </>,
    );
    expect(view.container.querySelectorAll('img')).toHaveLength(1);
    view.rerender(<ComposerEffects effect="dario" />);
    expect(view.container.querySelectorAll('img')).toHaveLength(1);
    expect(view.container.firstElementChild?.getAttribute('data-effect')).toBe('dario');
  });

  it.each(['secondaryWindow=1', 'sidebarWindow=1'])('does not render a character in auxiliary window %s', (query) => {
    window.history.replaceState(window.history.state, '', `/?${query}`);
    const { container } = render(<ComposerEffects effect="whale" />);
    expect(container.firstChild).toBeNull();
  });
});
