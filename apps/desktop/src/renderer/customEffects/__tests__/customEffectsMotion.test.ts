import { describe, expect, it } from 'vitest';

import { customEffectsShouldAnimate } from '../customEffectsMotion';

describe('customEffectsShouldAnimate', () => {
  it('runs only while the window and motion settings allow animation', () => {
    expect(customEffectsShouldAnimate(true, false, false, false)).toBe(true);
    expect(customEffectsShouldAnimate(false, false, false, false)).toBe(false);
    expect(customEffectsShouldAnimate(true, true, false, false)).toBe(false);
    expect(customEffectsShouldAnimate(true, false, true, false)).toBe(false);
    expect(customEffectsShouldAnimate(true, false, false, true)).toBe(false);
  });
});
