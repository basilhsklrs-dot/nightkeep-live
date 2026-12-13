// Ζωή της εφαρμογής: παρασκήνιο (visibilitychange + @capacitor/app), κουμπί «πίσω», resize.
import { Capacitor } from '@capacitor/core';
import { App } from '@capacitor/app';

export function setupLifecycle({ onBackground, onBack, onResize }) {
  document.addEventListener('visibilitychange', () => onBackground(document.visibilityState === 'hidden'));
  window.addEventListener('pagehide', () => onBackground(true));
  let resizeT = null;
  const resize = () => { clearTimeout(resizeT); onResize(); resizeT = setTimeout(onResize, 250); };
  window.addEventListener('resize', resize);
  window.addEventListener('orientationchange', resize);
  window.visualViewport?.addEventListener('resize', resize);

  const native = (() => { try { return Capacitor.isNativePlatform(); } catch { return false; } })();
  if (native) {
    try {
      App.addListener('appStateChange', ({ isActive }) => onBackground(!isActive));
      App.addListener('pause', () => onBackground(true));
      App.addListener('backButton', () => onBack());
    } catch (e) { console.warn('[frostbound] capacitor app', e?.message); }
  }
  return {
    native,
    exit() { if (native) { try { App.exitApp(); } catch { /* */ } } },
  };
}
