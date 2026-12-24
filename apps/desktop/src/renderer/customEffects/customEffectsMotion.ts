export function customEffectsShouldAnimate(
  shown: boolean,
  reduced: boolean,
  software: boolean,
  wallpaperPlaying: boolean,
): boolean {
  return shown && !reduced && !software && !wallpaperPlaying;
}
