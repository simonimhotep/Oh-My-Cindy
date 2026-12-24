// @vitest-environment jsdom

import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { CustomEffectsSettings } from '../CustomEffectsSettings';
import { _resetCustomEffectsPreferencesForTests } from '../customEffectsPreferences';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

beforeEach(() => {
  localStorage.clear();
  _resetCustomEffectsPreferencesForTests();
});

async function chooseEffect(trigger: HTMLElement, optionName: string): Promise<void> {
  Element.prototype.scrollIntoView = vi.fn();
  fireEvent.click(trigger);
  const option = await screen.findByRole('option', { name: optionName });
  await act(async () => {
    fireEvent.click(option);
  });
}

describe('CustomEffectsSettings', () => {
  it('offers independent single-choice composer and background selectors', async () => {
    render(<CustomEffectsSettings />);
    const composer = screen.getByRole('combobox', { name: 'settings.appearance.customEffects.composer.label' });
    const background = screen.getByRole('combobox', { name: 'settings.appearance.customEffects.background.label' });

    await chooseEffect(composer, 'settings.appearance.customEffects.composer.options.whale');
    await waitFor(() => expect(localStorage.getItem('appearance.customComposerEffect')).toBe('whale'));
    await chooseEffect(composer, 'settings.appearance.customEffects.composer.options.dario');
    await waitFor(() => expect(localStorage.getItem('appearance.customComposerEffect')).toBe('dario'));

    await chooseEffect(background, 'settings.appearance.customEffects.background.options.rain');
    await waitFor(() => expect(localStorage.getItem('appearance.customBackgroundEffect')).toBe('rain'));
    await chooseEffect(background, 'settings.appearance.customEffects.background.options.galaxy');
    await waitFor(() => expect(localStorage.getItem('appearance.customBackgroundEffect')).toBe('galaxy'));
    await chooseEffect(background, 'settings.appearance.customEffects.background.options.kerr');
    await waitFor(() => expect(localStorage.getItem('appearance.customBackgroundEffect')).toBe('kerr'));
  });
});
