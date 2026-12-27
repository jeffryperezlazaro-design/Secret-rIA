import { useState } from 'react';
import { Download, Share, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'header' | 'card';
}

export function PWAInstallButton({ variant = 'header' }: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      await install();
      return;
    }
    setShowGuide(true);
  };

  return (
    <>
      {variant === 'header' ? (
        <button
          type="button"
          onClick={handleClick}
          aria-label="Instal·la al mòbil"
          title="Instal·la l'app"
          className="min-h-[40px] px-2.5 inline-flex items-center gap-1.5 rounded-lg text-sm font-medium text-indigo-700 dark:text-indigo-300 hover:bg-indigo-50 dark:hover:bg-indigo-950/50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Download className="w-4 h-4" />
          <span className="hidden sm:inline">Instal·la</span>
        </button>
      ) : (
        <button
          type="button"
          onClick={handleClick}
          className="min-h-[42px] px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-medium inline-flex items-center gap-2 transition-colors whitespace-nowrap cursor-pointer"
        >
          <Download className="w-4 h-4" />
          <span>{isInstallable ? "Instal·la l'app al dispositiu" : 'Com instal·lar-la al mòbil'}</span>
        </button>
      )}

      {showGuide && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-6"
          role="dialog"
          aria-modal="true"
          aria-labelledby="pwa-guide-title"
        >
          <div
            className="fixed inset-0 bg-slate-950/50 backdrop-blur-xs"
            onClick={() => setShowGuide(false)}
            aria-hidden="true"
          />
          <div className="relative w-full sm:max-w-md bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-t-3xl sm:rounded-2xl shadow-2xl p-6 space-y-4 animate-drawer-in">
            <div className="flex items-start justify-between gap-3">
              <h2
                id="pwa-guide-title"
                className="font-display text-lg font-bold text-slate-900 dark:text-slate-50"
              >
                Instal·la SecretàrIA al mòbil
              </h2>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="Tanca"
                className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {isIOS ? (
              <ol className="text-sm text-slate-700 dark:text-slate-300 space-y-2.5 list-decimal list-inside leading-relaxed">
                <li>
                  Obre l&apos;enllaç publicat de SecretàrIA amb <strong>Safari</strong>.
                </li>
                <li>
                  Prem el botó <strong>Compartir</strong>{' '}
                  <Share className="inline w-3.5 h-3.5 -mt-0.5 text-slate-500" /> a la barra inferior.
                </li>
                <li>
                  Baixa i toca <strong>Afegeix a la pantalla d&apos;inici</strong>.
                </li>
                <li>
                  Prem <strong>Afegeix</strong> i ja la tindràs com una app a pantalla completa.
                </li>
              </ol>
            ) : (
              <ol className="text-sm text-slate-700 dark:text-slate-300 space-y-2.5 list-decimal list-inside leading-relaxed">
                <li>
                  Obre l&apos;enllaç publicat de SecretàrIA amb <strong>Chrome</strong> al mòbil.
                </li>
                <li>
                  Toca el menú de <strong>tres punts (⋮)</strong> a dalt a la dreta.
                </li>
                <li>
                  Prem <strong>Instal·la l&apos;aplicació</strong> o <strong>Afegeix a la pantalla d&apos;inici</strong>.
                </li>
                <li>
                  Accepta i s&apos;obrirà com una app independent amb icona pròpia.
                </li>
              </ol>
            )}

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="w-full min-h-[42px] rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-sm font-medium cursor-pointer"
            >
              Entesos
            </button>
          </div>
        </div>
      )}
    </>
  );
}
