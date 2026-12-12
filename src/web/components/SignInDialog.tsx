import { useEffect, useRef, useState, type FormEvent } from 'react';
import { authMessage, createAccount, resetPassword, signInWithEmail, signInWithGoogle } from '../firebase';
import { useSession } from '../session';

type Mode = 'signin' | 'create';

export function SignInDialog() {
  const { signInOpen, closeSignIn, refresh } = useSession();
  const ref = useRef<HTMLDialogElement>(null);
  const [mode, setMode] = useState<Mode>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (signInOpen && !d.open) { setError(''); setNotice(''); d.showModal(); }
    if (!signInOpen && d.open) d.close();
  }, [signInOpen]);

  const finish = async () => { await refresh(); closeSignIn(); setPassword(''); };
  const run = async (job: () => Promise<void>) => {
    setBusy(true); setError(''); setNotice('');
    try { await job(); } catch (e) { setError(authMessage(e)); } finally { setBusy(false); }
  };

  const google = () => run(async () => { await signInWithGoogle(); await finish(); });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    return run(async () => {
      if (mode === 'create') {
        if (password.length < 8) throw Object.assign(new Error(), { code: 'auth/weak-password' });
        await createAccount(email.trim(), password);
        setMode('signin');
        setNotice('Account created. We sent a confirmation link to your email. Open it, then sign in here.');
        return;
      }
      const r = await signInWithEmail(email.trim(), password);
      if ('needsConfirmation' in r) { setNotice('Please confirm your email first. We just sent the link again.'); return; }
      await finish();
    });
  };
  const forgot = () => run(async () => {
    if (!email.trim()) throw Object.assign(new Error(), { code: 'auth/invalid-email' });
    await resetPassword(email.trim());
    setNotice('If an account exists for that email, a reset link is on its way.');
  });

  return (
    <dialog ref={ref} className="dialog" aria-labelledby="signin-title" onClose={closeSignIn} onClick={(e) => { if (e.target === ref.current) closeSignIn(); }}>
      <div className="dialog-body">
        <h2 id="signin-title">{mode === 'signin' ? 'Sign in to SaloneX' : 'Create your account'}</h2>
        <p className="muted">An account lets you follow businesses, save places and manage a business you own. You never need one just to browse.</p>
        <button type="button" className="btn btn-block" onClick={google} disabled={busy}>Continue with Google</button>
        <p className="divider"><span>or use email</span></p>
        <form onSubmit={submit} noValidate>
          <label>Email
            <input type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
          </label>
          <label>Password
            <input type="password" autoComplete={mode === 'signin' ? 'current-password' : 'new-password'} minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} required />
          </label>
          <div aria-live="polite">
            {error && <p className="error">{error}</p>}
            {notice && <p className="notice">{notice}</p>}
          </div>
          <button type="submit" className="btn btn-primary btn-block" disabled={busy}>{busy ? 'Please wait…' : mode === 'signin' ? 'Sign in' : 'Create account'}</button>
        </form>
        <p className="small center">
          {mode === 'signin'
            ? <>New here? <button type="button" className="link" onClick={() => setMode('create')}>Create an account</button> · <button type="button" className="link" onClick={forgot}>Forgot password</button></>
            : <>Already have an account? <button type="button" className="link" onClick={() => setMode('signin')}>Sign in</button></>}
        </p>
        <p className="center"><button type="button" className="link" onClick={closeSignIn}>Close</button></p>
      </div>
    </dialog>
  );
}
