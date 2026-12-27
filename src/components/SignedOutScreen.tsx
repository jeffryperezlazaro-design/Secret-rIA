import { Calendar, Clock, Moon, ShieldCheck, Sun } from 'lucide-react';
import { ThemeMode } from '../types/calendar';
import { GoogleSignInButton } from './GoogleSignInButton';

interface SignedOutScreenProps {
  onSignIn: () => void;
  isSigningIn: boolean;
  notice: string | null;
  theme: ThemeMode;
  onToggleTheme: () => void;
  timeZone: string;
}

export function SignedOutScreen({
  onSignIn,
  isSigningIn,
  notice,
  theme,
  onToggleTheme,
  timeZone,
}: SignedOutScreenProps) {
  return (
    <div className="min-h-screen bg-slate-50 dark:bg-[#090D16] text-slate-900 dark:text-slate-100 flex flex-col">
      <header className="w-full max-w-6xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
        <span className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap shrink-0">
          SecretàrIA
        </span>
        <button
          type="button"
          onClick={onToggleTheme}
          aria-label={theme === 'dark' ? 'Activa mode clar' : 'Activa mode fosc'}
          className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800 transition-colors cursor-pointer"
        >
          {theme === 'dark' ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
        </button>
      </header>

      <main className="flex-1 w-full max-w-6xl mx-auto px-6 py-12 md:py-20 flex items-center">
        <div className="w-full grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-16 items-start">
          <div className="lg:col-span-7 space-y-8">
            <div className="space-y-4">
              <p className="text-sm font-medium text-blue-600 dark:text-blue-400">
                Agenda universitària · Només lectura
              </p>
              <h1
                className="font-display font-bold tracking-tight text-slate-900 dark:text-slate-50 leading-[1.12]"
                style={{ fontSize: 'clamp(2.2rem, 4.2vw, 3.5rem)', textWrap: 'balance' }}
              >
                Les teves classes d&apos;avui i de la setmana, clares en segons.
              </h1>
              <p className="text-base md:text-lg text-slate-600 dark:text-slate-300 max-w-xl leading-relaxed">
                Connecta el teu Google Calendar per veure la classe en curs amb compte enrere,
                la propera aula i la setmana completa prioritzant el calendari de la universitat.
              </p>
            </div>

            <div className="space-y-4">
              <GoogleSignInButton
                onClick={onSignIn}
                disabled={isSigningIn}
                label={isSigningIn ? 'Connectant amb Google…' : 'Connecta Google Calendar'}
              />

              {notice && (
                <p
                  role="alert"
                  className="text-sm text-red-700 dark:text-red-400 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 rounded-lg px-4 py-3 max-w-lg"
                >
                  {notice}
                </p>
              )}

              <p className="text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-x-2 gap-y-1">
                <span>Accés de només lectura</span>
                <span aria-hidden="true">·</span>
                <span>Zona horària detectada: {timeZone}</span>
              </p>
            </div>
          </div>

          <div className="lg:col-span-5 border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] rounded-2xl p-6 md:p-8 space-y-6">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              Què desbloqueja la connexió
            </h2>

            <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
              <div className="py-4 first:pt-0 flex items-start gap-4">
                <div className="w-9 h-9 rounded-lg bg-slate-100 dark:bg-slate-800 flex items-center justify-center shrink-0 text-blue-600 dark:text-blue-400">
                  <Clock className="w-4.5 h-4.5" />
                </div>
                <div className="space-y-1">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Ara i Avui en temps real
                  </h3>
                  <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                    Classe actual amb compte enrere, ubicació o aula de la següent sessió i resum del dia.
                  </p>
                </div>
              </div>

              <div className="py-4 flex items-start gap-4">
                <div className="w-9 h-9 rounded-lg bg-slate-100 dark:bg-slate-800 flex items-center justify-center shrink-0 text-blue-600 dark:text-blue-400">
                  <Calendar className="w-4.5 h-4.5" />
                </div>
                <div className="space-y-1">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Vista setmanal filtrable
                  </h3>
                  <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                    Graella compacta de dilluns a diumenge amb selecció de calendaris i detalls en un clic.
                  </p>
                </div>
              </div>

              <div className="py-4 last:pb-0 flex items-start gap-4">
                <div className="w-9 h-9 rounded-lg bg-slate-100 dark:bg-slate-800 flex items-center justify-center shrink-0 text-blue-600 dark:text-blue-400">
                  <ShieldCheck className="w-4.5 h-4.5" />
                </div>
                <div className="space-y-1">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Privacitat i control
                  </h3>
                  <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                    Només llegeix els teus calendaris mentre la sessió és oberta; no modifica ni esborra res.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
