import { useState } from 'react';
import { Flame, Zap, KeyRound, Loader2, Building2, MailCheck } from 'lucide-react';
import { THEME } from '../lib/theme';
import { useAuth } from '../context/AuthContext';
import { rememberedCode } from '../lib/login';

const inputCls = 'w-full bg-transparent border rounded-lg px-3 py-3 text-sm outline-none';
const inputStyle = { borderColor: THEME.border, color: THEME.text };

export function AuthCard({ subtitle, children }) {
  return (
    <div className="min-h-screen flex items-center justify-center p-4" style={{ background: THEME.bg }}>
      <div
        className="w-full max-w-sm p-6 rounded-2xl"
        style={{ background: THEME.panel, border: `1px solid ${THEME.border}` }}
      >
        <div className="flex items-center justify-center gap-1 mb-3">
          <Flame size={24} style={{ color: THEME.orange }} />
          <Zap size={20} style={{ color: THEME.amber, marginLeft: -5 }} />
        </div>
        <div
          className="text-center text-2xl mb-1"
          style={{ fontFamily: 'Oswald', letterSpacing: '0.05em', color: THEME.text }}
        >
          GRIDWATCH
        </div>
        <div className="text-center text-xs mb-7" style={{ color: THEME.textDim }}>{subtitle}</div>
        {children}
      </div>
    </div>
  );
}

export function AuthField({ label, hint, ...props }) {
  return (
    <div>
      <label className="text-xs uppercase tracking-wide block mb-1.5" style={{ color: THEME.textDim }}>
        {label}
      </label>
      <input className={inputCls} style={inputStyle} {...props} />
      {hint && <div className="text-[11px] mt-1" style={{ color: THEME.textDim }}>{hint}</div>}
    </div>
  );
}

export function SubmitBtn({ busy, icon: Icon, busyLabel, children }) {
  return (
    <button
      type="submit"
      disabled={busy}
      className="w-full py-3 rounded-lg text-sm font-semibold flex items-center justify-center gap-2 disabled:opacity-60"
      style={{ background: THEME.orange, color: '#111' }}
    >
      {busy ? <Loader2 size={16} className="animate-spin" /> : <Icon size={16} />}
      {busy ? busyLabel : children}
    </button>
  );
}

const linkBtn = 'underline underline-offset-2';

export default function Login() {
  const [mode, setMode] = useState('signin'); // signin | register
  return mode === 'signin'
    ? <SignIn onRegister={() => setMode('register')} />
    : <Register onSignIn={() => setMode('signin')} />;
}

/* ------------------------------- sign in ------------------------------- */
function SignIn({ onRegister }) {
  const { signIn } = useAuth();
  const [code, setCode] = useState(rememberedCode);
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const isEmail = identifier.includes('@');

  async function submit(e) {
    e.preventDefault();
    if (!isEmail && !code.trim()) {
      setError('Enter your company code (ask your office for it).');
      return;
    }
    setBusy(true);
    setError('');
    const { error } = await signIn({ code, identifier, password });
    if (error) {
      setError(
        /invalid login/i.test(error.message)
          ? isEmail
            ? 'Wrong email or password.'
            : 'Wrong company code, username or password.'
          : /not confirmed/i.test(error.message)
            ? 'Confirm your email first — open the link we sent you, then sign in.'
            : error.message
      );
      setBusy(false);
    }
    // On success the auth listener swaps this screen out.
  }

  const clear = (fn) => (e) => { fn(e.target.value); setError(''); };

  return (
    <AuthCard subtitle="Sign in to your company account">
      <form onSubmit={submit} className="space-y-4">
        {!isEmail && (
          <AuthField
            label="Company code"
            autoCapitalize="none"
            autoCorrect="off"
            value={code}
            onChange={clear(setCode)}
            placeholder="e.g. divine"
          />
        )}
        <AuthField
          label="Username or email"
          required
          autoComplete="username"
          autoCapitalize="none"
          autoCorrect="off"
          value={identifier}
          onChange={clear(setIdentifier)}
          placeholder="username"
          hint={isEmail ? 'Signing in with email — no company code needed.' : 'Have an email login? Type your email instead.'}
        />
        <AuthField
          label="Password"
          required
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={clear(setPassword)}
          placeholder="••••••••"
        />

        {error && <div className="text-xs" style={{ color: THEME.red }}>{error}</div>}

        <SubmitBtn busy={busy} icon={KeyRound} busyLabel="Signing in…">Sign In</SubmitBtn>
      </form>

      <div className="text-[11px] text-center mt-6 leading-relaxed" style={{ color: THEME.textDim }}>
        No login? Ask your office Admin to create one for you.
        <br />
        Setting up a new company?{' '}
        <button type="button" onClick={onRegister} className={linkBtn} style={{ color: THEME.orange }}>
          Register your company
        </button>
      </div>
    </AuthCard>
  );
}

/* ------------------------- register (owner login) ------------------------ */
function Register({ onSignIn }) {
  const { signUp } = useAuth();
  const [form, setForm] = useState({ name: '', email: '', password: '', confirm: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [sentTo, setSentTo] = useState(null);

  const set = (k) => (e) => { setForm((f) => ({ ...f, [k]: e.target.value })); setError(''); };

  async function submit(e) {
    e.preventDefault();
    if (form.password.length < 8) { setError('Password must be at least 8 characters.'); return; }
    if (form.password !== form.confirm) { setError('Passwords don\'t match.'); return; }
    setBusy(true);
    setError('');
    const { data, error } = await signUp(form);
    setBusy(false);
    if (error) {
      setError(/already registered/i.test(error.message)
        ? 'That email already has an account — sign in instead.'
        : error.message);
      return;
    }
    // With email confirmation on, there's no session until they click the
    // link. With it off, the auth listener moves straight on to company setup.
    if (!data.session) setSentTo(form.email.trim());
  }

  if (sentTo) {
    return (
      <AuthCard subtitle="Check your inbox">
        <div className="flex justify-center mb-4"><MailCheck size={36} style={{ color: THEME.green }} /></div>
        <p className="text-sm text-center leading-relaxed" style={{ color: THEME.text }}>
          We sent a confirmation link to <b>{sentTo}</b>. Open it, then come back and sign in
          with your email to finish setting up your company.
        </p>
        <button type="button" onClick={onSignIn}
          className="w-full mt-6 py-3 rounded-lg text-sm font-semibold"
          style={{ background: THEME.orange, color: '#111' }}>
          Go to sign in
        </button>
      </AuthCard>
    );
  }

  return (
    <AuthCard subtitle="Register your company — step 1 of 2: your login">
      <form onSubmit={submit} className="space-y-4">
        <AuthField label="Your name" required value={form.name} onChange={set('name')} placeholder="Full name" />
        <AuthField label="Email" required type="email" autoComplete="email" autoCapitalize="none"
          value={form.email} onChange={set('email')} placeholder="you@company.com" />
        <AuthField label="Password" required type="password" autoComplete="new-password"
          value={form.password} onChange={set('password')} placeholder="At least 8 characters" />
        <AuthField label="Confirm password" required type="password" autoComplete="new-password"
          value={form.confirm} onChange={set('confirm')} placeholder="••••••••" />

        {error && <div className="text-xs" style={{ color: THEME.red }}>{error}</div>}

        <SubmitBtn busy={busy} icon={Building2} busyLabel="Creating account…">Continue</SubmitBtn>
      </form>

      <div className="text-[11px] text-center mt-6" style={{ color: THEME.textDim }}>
        Already registered?{' '}
        <button type="button" onClick={onSignIn} className={linkBtn} style={{ color: THEME.orange }}>
          Sign in
        </button>
      </div>
    </AuthCard>
  );
}
