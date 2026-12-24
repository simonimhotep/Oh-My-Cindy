import { ctx, mountPage } from '../../ui-page/harness';
import { ComposerEffects } from '../../../src/renderer/customEffects/ComposerEffects';
import { CustomEffectsBackground } from '../../../src/renderer/customEffects/CustomEffectsBackground';
import { CustomEffectsSettings } from '../../../src/renderer/customEffects/CustomEffectsSettings';
import { useCustomEffectsPreferences } from '../../../src/renderer/customEffects/customEffectsPreferences';
import { SettingsCard } from '../../../src/renderer/components/ui/settings-rows';
import { WinterSnow } from '../../../src/renderer/components/xmas/WinterDecor';
import { useActiveLimitedAppearance } from '../../../src/renderer/hooks/useLimitedAppearancePreference';
import { AppearanceMotionContext } from '../../../src/renderer/appearance/AppearanceMotionContext';

function SeasonalSnowPreview() {
  const active = useActiveLimitedAppearance() === 'christmas';
  return active ? <WinterSnow /> : null;
}

function ComposerPreview() {
  const { composer } = useCustomEffectsPreferences();
  return (
    <div className="relative mx-auto mt-36 w-[min(560px,90vw)]" data-composer-preview>
      <ComposerEffects effect={composer} />
      <div className="rounded-2xl border border-[var(--border-default)] bg-[var(--chat-input-bg)] p-5 text-13 text-[var(--text-primary)]">
        输入一个问题，开始新的对话
      </div>
    </div>
  );
}

mountPage({
  host: (ctx) => ({
    gpuFallback: ctx.case === 'software-compositing',
    onSoftwareCompositingChanged: () => () => {},
  }),
  render: (ctx) => {
    if (ctx.case === 'wallpaper-playing') document.documentElement.dataset.wallpaperPlaying = 'true';
    return (
      <AppearanceMotionContext.Provider value={ctx.case === 'application-reduced-motion'}>
        {ctx.case === 'seasonal-snow' ? <SeasonalSnowPreview /> : null}
        <CustomEffectsBackground />
        <div className="relative flex h-screen bg-content-area text-[var(--text-primary)]">
          <main className="relative flex-1 overflow-hidden bg-content-area p-6">
            <ComposerPreview />
            <SettingsCard className="mx-auto mt-16 w-[min(560px,90vw)]">
              <CustomEffectsSettings />
            </SettingsCard>
          </main>
        </div>
      </AppearanceMotionContext.Provider>
    );
  },
});
