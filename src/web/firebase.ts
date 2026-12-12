// Sign-in with Firebase. The SDK loads only when someone opens the sign-in box, so it costs nobody else any data.
import { getConfig, send, type SessionUser } from './api';

type Auth = import('firebase/auth').Auth;
let ready: Promise<{ auth: Auth; sdk: typeof import('firebase/auth') }> | null = null;

async function start() {
  const cfg = (await getConfig()).firebase;
  if (!cfg) throw new Error('Sign-in is not switched on yet.');
  const [{ initializeApp, getApps }, sdk] = await Promise.all([import('firebase/app'), import('firebase/auth')]);
  const app = getApps()[0] ?? initializeApp(cfg);
  return { auth: sdk.getAuth(app), sdk };
}
const load = () => (ready ??= start().catch((e) => { ready = null; throw e; }));

/** Trades Firebase's proof of identity for our own session cookie, then forgets the Firebase session. */
async function exchange(auth: Auth, sdk: typeof import('firebase/auth')): Promise<SessionUser> {
  const idToken = await auth.currentUser!.getIdToken(true);
  try { return (await send<{ user: SessionUser }>('POST', '/api/auth/session', { idToken })).user; }
  finally { await sdk.signOut(auth).catch(() => undefined); }
}

export async function signInWithGoogle(): Promise<SessionUser> {
  const { auth, sdk } = await load();
  await sdk.signInWithPopup(auth, new sdk.GoogleAuthProvider());
  return exchange(auth, sdk);
}

/** Creates the account and sends the confirmation email. The server refuses unconfirmed addresses. */
export async function createAccount(email: string, password: string): Promise<void> {
  const { auth, sdk } = await load();
  const cred = await sdk.createUserWithEmailAndPassword(auth, email, password);
  await sdk.sendEmailVerification(cred.user);
  await sdk.signOut(auth);
}

export type EmailResult = { user: SessionUser } | { needsConfirmation: true };
export async function signInWithEmail(email: string, password: string): Promise<EmailResult> {
  const { auth, sdk } = await load();
  const cred = await sdk.signInWithEmailAndPassword(auth, email, password);
  if (!cred.user.emailVerified) {
    await sdk.sendEmailVerification(cred.user).catch(() => undefined);
    await sdk.signOut(auth);
    return { needsConfirmation: true };
  }
  return { user: await exchange(auth, sdk) };
}

export async function resetPassword(email: string): Promise<void> {
  const { auth, sdk } = await load();
  await sdk.sendPasswordResetEmail(auth, email);
}

/** Turns Firebase's error codes into sentences a person can act on. */
export function authMessage(e: unknown): string {
  const code = (e as { code?: string }).code ?? '';
  const map: Record<string, string> = {
    'auth/invalid-credential': 'That email or password is not right.', 'auth/wrong-password': 'That email or password is not right.',
    'auth/user-not-found': 'That email or password is not right.', 'auth/invalid-email': 'Enter a valid email address.',
    'auth/email-already-in-use': 'An account with that email already exists. Try signing in.',
    'auth/weak-password': 'Choose a password with at least 8 characters.', 'auth/too-many-requests': 'Too many attempts. Please wait a few minutes.',
    'auth/popup-closed-by-user': 'The Google window was closed before finishing.', 'auth/network-request-failed': 'You seem to be offline.',
    'auth/unauthorized-domain': 'This website address is not approved for sign-in yet. The site owner needs to add it in Firebase under Authorized domains.',
    'auth/operation-not-allowed': 'This sign-in method is not switched on yet in Firebase.',
    'auth/popup-blocked': 'Your browser blocked the Google window. Allow pop-ups and try again.',
  };
  if (map[code]) return map[code];
  if (e instanceof Error && !code) return e.message;
  return `Something went wrong (${code || 'unknown'}). Please try again.`;
}
