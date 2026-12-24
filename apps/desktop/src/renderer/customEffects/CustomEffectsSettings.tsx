import { useTranslation } from 'react-i18next';
import { Select } from '@/components/ui/select';
import { SettingsRow } from '@/components/ui/settings-rows';
import {
  useCustomEffectsPreferences,
  type CustomBackgroundEffect,
  type CustomComposerEffect,
} from './customEffectsPreferences';

export function CustomEffectsSettings() {
  const { t } = useTranslation();
  const { composer, background, setComposer, setBackground } = useCustomEffectsPreferences();
  const composerLabel = t('settings.appearance.customEffects.composer.label');
  const backgroundLabel = t('settings.appearance.customEffects.background.label');

  return (
    <>
      <SettingsRow
        title={<span id="settings-search-settings-appearance-customComposerEffects-label">{composerLabel}</span>}
        trailing={
          <Select
            data-setting-id="settings.appearance.customEffects.composer.label"
            label={composerLabel}
            value={composer}
            className="w-max min-w-[140px] shrink-0"
            contentClassName="w-max min-w-[var(--radix-select-trigger-width)]"
            options={[
              { value: 'off', label: t('settings.appearance.customEffects.composer.options.off') },
              { value: 'whale', label: t('settings.appearance.customEffects.composer.options.whale') },
              { value: 'dario', label: t('settings.appearance.customEffects.composer.options.dario') },
            ]}
            onValueChange={(value) => setComposer(value as CustomComposerEffect)}
          />
        }
      />
      <SettingsRow
        title={<span id="settings-search-settings-appearance-customBackgroundEffects-label">{backgroundLabel}</span>}
        trailing={
          <Select
            data-setting-id="settings.appearance.customEffects.background.label"
            label={backgroundLabel}
            value={background}
            className="w-max min-w-[140px] shrink-0"
            contentClassName="w-max min-w-[var(--radix-select-trigger-width)]"
            options={[
              { value: 'off', label: t('settings.appearance.customEffects.background.options.off') },
              { value: 'rain', label: t('settings.appearance.customEffects.background.options.rain') },
              { value: 'galaxy', label: t('settings.appearance.customEffects.background.options.galaxy') },
              { value: 'kerr', label: t('settings.appearance.customEffects.background.options.kerr') },
            ]}
            onValueChange={(value) => setBackground(value as CustomBackgroundEffect)}
          />
        }
      />
    </>
  );
}
