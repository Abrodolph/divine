import { useState } from 'react';
import { Building2, LogOut, Ban } from 'lucide-react';
import { THEME } from '../lib/theme';
import { useAuth } from '../context/AuthContext';
import { AuthCard, AuthField, SubmitBtn } from './Login';

/** Turn "Sharma Fire Safety Pvt Ltd" into a suggested code "sharma-fire". */
function suggestCode(name) {
  return name
    .toLowerCase()
    .replace(/\b(pvt|private|ltd|limited|llp|inc|co|company|services|the)\b/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .split('-')
    .slice(0, 2)
    .join('-')
    .slice(0, 30);
}

function SignOutLink() {
  const { signOut, user } = useAuth();
  return (
    <div className="text-[11px] text-center mt-6" style={{ color: THEME.textDim }}>
      Signed in as {user?.email}.{' '}
      <button type="button" onClick={signOut} className="underline underline-offset-2 inline-flex items-center gap-1"
        style={{ color: THEME.orange }}>
        <LogOut size={11} /> Sign out
      </button>
    </div>
  );
}

/** Step 2 of registration: a signed-in owner with no company yet. */
export default function CreateCompany() {
  const { createOrg, user } = useAuth();
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [codeTouched, setCodeTouched] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await createOrg({ name, code, ownerName: user?.user_metadata?.name });
      // AuthContext reloads the profile and the app opens.
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  return (
    <AuthCard subtitle="Register your company — step 2 of 2">
      <form onSubmit={submit} className="space-y-4">
        <AuthField
          label="Company name"
          required
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            if (!codeTouched) setCode(suggestCode(e.target.value));
            setError('');
          }}
          placeholder="e.g. Sharma Fire Safety"
          hint="Printed on challans, POs and salary sheets. You can change it later in Admin Control."
        />
        <AuthField
          label="Company code"
          required
          autoCapitalize="none"
          autoCorrect="off"
          value={code}
          onChange={(e) => {
            setCode(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ''));
            setCodeTouched(true);
            setError('');
          }}
          placeholder="e.g. sharma-fire"
          hint="Your staff type this to sign in. Short and easy — it can't be changed later."
        />

        {error && <div className="text-xs" style={{ color: THEME.red }}>{error}</div>}

        <SubmitBtn busy={busy} icon={Building2} busyLabel="Setting up…">Create company</SubmitBtn>
      </form>
      <SignOutLink />
    </AuthCard>
  );
}

/** Shown when the login is disabled or the company is suspended. */
export function Blocked({ reason }) {
  const msg = {
    disabled: 'Your login has been disabled. Ask your company Admin to re-enable it.',
    suspended: 'This company account is suspended. Contact Gridwatch support to restore access.',
  }[reason];
  return (
    <AuthCard subtitle="No access">
      <div className="flex justify-center mb-4"><Ban size={34} style={{ color: THEME.red }} /></div>
      <p className="text-sm text-center leading-relaxed" style={{ color: THEME.text }}>{msg}</p>
      <SignOutLink />
    </AuthCard>
  );
}
