import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getAuth,
  setPersistence,
  browserLocalPersistence,
  signInWithPopup,
  GoogleAuthProvider,
  onAuthStateChanged,
  User,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';

export const CALENDAR_SCOPES = [
  'https://www.googleapis.com/auth/calendar.readonly',
  'https://www.googleapis.com/auth/calendar.events',
] as const;

const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
const auth = getAuth(app);

// Persistim la sessió de Firebase fins que l'usuari tanqui la sessió explícitament.
void setPersistence(auth, browserLocalPersistence).catch(() => {
  // En navegadors molt restrictius Firebase utilitza la persistència per defecte.
});

let isSigningIn = false;
// El token d'accés es desa exclusivament en memòria (mai a localStorage ni sessionStorage).
let cachedAccessToken: string | null = null;

function createGoogleProvider(options?: {
  forceAccountSelect?: boolean;
  forceConsent?: boolean;
  loginHint?: string | null;
}): GoogleAuthProvider {
  const provider = new GoogleAuthProvider();
  for (const scope of CALENDAR_SCOPES) {
    provider.addScope(scope);
  }

  const params: Record<string, string> = {};
  if (options?.forceConsent) {
    params.prompt = 'consent';
  } else if (options?.forceAccountSelect) {
    params.prompt = 'select_account';
  }
  const hint = options?.loginHint ?? auth.currentUser?.email;
  if (hint && !options?.forceAccountSelect) {
    params.login_hint = hint;
  }

  if (Object.keys(params).length > 0) {
    provider.setCustomParameters(params);
  }
  return provider;
}

export function getAuthErrorMessage(err: unknown): string {
  const errorObj = err as { code?: string; message?: string };
  const code = errorObj?.code;
  const host = typeof window !== 'undefined' ? window.location.hostname : '';

  switch (code) {
    case 'auth/popup-blocked':
      return "El navegador ha bloquejat la finestra emergent de Google. Permet les finestres emergents per a aquest lloc i torna-ho a provar.";
    case 'auth/popup-closed-by-user':
      return "S'ha tancat la finestra d'inici de sessió abans de completar-la.";
    case 'auth/cancelled-popup-request':
      return "Ja hi ha una finestra d'inici de sessió oberta. Tanca-la i torna-ho a provar.";
    case 'auth/unauthorized-domain':
      return `Aquest domini (${host}) no està autoritzat a Firebase Authentication per iniciar sessió amb Google. Cal afegir-lo a la llista de dominis autoritzats del projecte.`;
    case 'auth/operation-not-allowed':
      return "El mètode d'inici de sessió amb Google no està habilitat a Firebase Authentication per a aquest projecte.";
    case 'auth/network-request-failed':
      return "Error de xarxa en connectar amb Google. Comprova la connexió i torna-ho a provar.";
    default:
      if (errorObj?.message === 'NO_ACCESS_TOKEN') {
        return "Google no ha retornat el permís d'accés al calendari. Torna a provar-ho i accepta el permís de lectura.";
      }
      if (code) {
        return `No s'ha pogut completar la connexió amb Google (${code}). ${errorObj?.message ?? ''}`.trim();
      }
      return "No s'ha pogut completar la connexió amb Google Calendar. Revisa els permisos i torna-ho a provar.";
  }
}

export const initAuth = (
  onAuthSuccess: (user: User, token: string) => void,
  onAuthNeedsToken: (rememberedUser: User | null) => void
) => {
  return onAuthStateChanged(auth, (user: User | null) => {
    if (user) {
      if (cachedAccessToken) {
        onAuthSuccess(user, cachedAccessToken);
      } else if (!isSigningIn) {
        cachedAccessToken = null;
        // Conservem l'usuari recordat perquè no calgui tornar-lo a triar mentre no tanqui sessió.
        onAuthNeedsToken(user);
      }
    } else {
      cachedAccessToken = null;
      onAuthNeedsToken(null);
    }
  });
};

export interface GoogleSignInOptions {
  forceAccountSelect?: boolean;
  forceConsent?: boolean;
  loginHint?: string | null;
}

export const googleSignIn = async (
  options?: GoogleSignInOptions
): Promise<{
  user: User;
  accessToken: string;
} | null> => {
  try {
    isSigningIn = true;
    const provider = createGoogleProvider(options);
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('NO_ACCESS_TOKEN');
    }
    cachedAccessToken = credential.accessToken;
    return { user: result.user, accessToken: cachedAccessToken };
  } finally {
    isSigningIn = false;
  }
};

export const getAccessToken = (): string | null => {
  return cachedAccessToken;
};

export const clearAccessToken = (): void => {
  cachedAccessToken = null;
};

export const logout = async (): Promise<void> => {
  cachedAccessToken = null;
  await auth.signOut();
};
