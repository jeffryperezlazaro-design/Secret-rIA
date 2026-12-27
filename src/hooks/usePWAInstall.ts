import { useEffect, useState } from 'react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

const DISPLAY_MODE_QUERIES = [
  '(display-mode: standalone)',
  '(display-mode: fullscreen)',
  '(display-mode: minimal-ui)',
  '(display-mode: window-controls-overlay)',
];

function detectIsInstalled(): boolean {
  if (typeof window === 'undefined') return false;

  const matchesDisplayMode = DISPLAY_MODE_QUERIES.some((query) => {
    try {
      return window.matchMedia(query).matches;
    } catch {
      return false;
    }
  });

  const isIOSStandalone =
    (window.navigator as unknown as { standalone?: boolean }).standalone === true;

  const isAndroidTWA =
    typeof document !== 'undefined' && document.referrer.startsWith('android-app://');

  return matchesDisplayMode || isIOSStandalone || isAndroidTWA;
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState<boolean>(() => detectIsInstalled());
  const [isIOS, setIsIOS] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return /iphone|ipad|ipod/.test(window.navigator.userAgent.toLowerCase());
  });

  useEffect(() => {
    const checkInstalled = () => {
      const installed = detectIsInstalled();
      setIsInstalled(installed);
      if (installed) {
        setDeferredPrompt(null);
      }
    };

    checkInstalled();
    setIsIOS(/iphone|ipad|ipod/.test(window.navigator.userAgent.toLowerCase()));

    const mediaQueries = DISPLAY_MODE_QUERIES.map((query) => {
      try {
        return window.matchMedia(query);
      } catch {
        return null;
      }
    }).filter((mq): mq is MediaQueryList => mq !== null);

    mediaQueries.forEach((mq) => mq.addEventListener?.('change', checkInstalled));

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      if (detectIsInstalled()) return;
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);
    window.addEventListener('pageshow', checkInstalled);

    return () => {
      mediaQueries.forEach((mq) => mq.removeEventListener?.('change', checkInstalled));
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
      window.removeEventListener('pageshow', checkInstalled);
    };
  }, []);

  const install = async () => {
    if (!deferredPrompt) return false;
    await deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') {
      setIsInstalled(true);
      setDeferredPrompt(null);
      return true;
    }
    return false;
  };

  return {
    isInstallable: Boolean(deferredPrompt),
    isInstalled,
    isIOS,
    install,
  };
}
