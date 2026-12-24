import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { watchWinterPerch } from '@/components/xmas/watchWinterPerch';
import { isSecondaryWindow } from '@/lib/secondaryWindow';
import { isSidebarWindow } from '@/lib/sidebarWindow';
import { useComposerEffectOwner } from './composerEffectOwnership';
import type { CustomComposerEffect } from './customEffectsPreferences';
import whaleGirl from './assets/whale-girl.png';
import darioAmodei from './assets/dario-amodei.png';
import './customEffects.css';

const CHARACTER_SOURCES = {
  whale: whaleGirl,
  dario: darioAmodei,
} as const;

export function ComposerEffects({ effect, hidden = false }: { effect: CustomComposerEffect; hidden?: boolean }) {
  const { t } = useTranslation();
  const waitingLabel = t('ccAgent.agentStatus.waitingRemoteResponse');
  const perchRef = useRef<HTMLSpanElement>(null);
  const auxiliaryWindow = isSecondaryWindow() || isSidebarWindow();
  const ownsCharacter = useComposerEffectOwner(effect !== 'off' && !hidden && !auxiliaryWindow);
  const visible = effect !== 'off' && !hidden && !auxiliaryWindow && ownsCharacter;

  useEffect(() => {
    const element = perchRef.current;
    if (!visible || !element) return undefined;
    const perch = watchWinterPerch(element, waitingLabel, () => {});
    return () => {
      perch.dispose();
    };
  }, [visible, waitingLabel, effect]);

  if (!visible) return null;
  return (
    <span
      ref={perchRef}
      className={`custom-composer-effect custom-composer-effect--${effect}`}
      data-effect={effect}
      aria-hidden="true"
    >
      <img src={CHARACTER_SOURCES[effect]} alt="" draggable={false} />
    </span>
  );
}
