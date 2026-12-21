import { useCallback, useEffect, useState } from 'react';
import { Check, Copy, KeyRound, UserPlus, Building2 } from 'lucide-react';
import { THEME } from '../lib/theme';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import { useAppData } from '../context/AppDataContext';
import { moduleByKey } from '../config/modules';
import {
  SectionHeader, Card, Loading, Banner, Input, Select, Btn, EmptyState, Field, Toggle, Modal, FormError,
} from '../components/ui';

const MOD = moduleByKey('people');
const ACCENT = MOD.accent;

/** People & Logins as its own screen, for whoever has the `people` permission. */
export default function People() {
  return (
    <div>
      <SectionHeader title={MOD.label} subtitle="Logins for your staff: username and password, no email needed" icon={MOD.icon} accent={ACCENT} />
      <PeoplePanel />
    </div>
  );
}

const genPassword = () => {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
  const a = new Uint32Array(10);
  crypto.getRandomValues(a);
  return [...a].map((n) => chars[n % chars.length]).join('');
};

/** Calls the admin-users Edge Function (service key stays on the server). */
async function adminUsers(body) {
  const { data, error } = await supabase.functions.invoke('admin-users', { body });
  if (error) {
    let msg = error.message;
    try { msg = (await error.context?.json())?.error ?? msg; } catch { /* not JSON */ }
    if (/Failed to send|not found|FunctionsFetchError|FunctionsRelayError/i.test(msg)) {
      msg = 'The login service (admin-users function) is not deployed yet — see README.';
    }
    throw new Error(msg);
  }
  if (data?.error) throw new Error(data.error);
  return data;
}


/**
 * The list of logins, used both as Admin Control's first tab and as the
 * People & Logins screen for anyone the owner gives the `people` permission.
 * Only Admin can change roles, names or site access here (RLS); a delegated
 * manager can add logins, reset passwords and disable/enable — never for an
 * Admin login, and never create one (enforced by the admin-users function).
 */
export function PeoplePanel() {
  const { roles, profile: me, org, isAdmin, canEdit } = useAuth();
  const manage = canEdit('people');
  const isAdminRole = (id) => !!roles.find((r) => r.id === id)?.is_admin;
  const assignable = isAdmin ? roles : roles.filter((r) => !r.is_admin);
  const { activeSites, siteName } = useAppData();
  const [profiles, setProfiles] = useState([]);
  const [scopes, setScopes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [flash, setFlash] = useState(null);
  const [adding, setAdding] = useState(false);
  const [scoping, setScoping] = useState(null);
  const [secret, setSecret] = useState(null);

  const load = useCallback(async () => {
    const [p, s] = await Promise.all([
      supabase.from('profiles').select('*').order('name'),
      supabase.from('profile_sites').select('*'),
    ]);
    if (p.error) setError(p.error.message);
    setProfiles(p.data ?? []);
    setScopes(s.data ?? []);
    setLoading(false);
  }, []);
  useEffect(() => { load(); }, [load]);

  const say = (m) => { setFlash(m); setTimeout(() => setFlash(null), 2500); };

  async function updateProfile(id, patch) {
    const { error: err } = await supabase.from('profiles').update(patch).eq('id', id);
    if (err) setError(err.message); else { await load(); say('Saved'); }
  }

  async function setActive(p, active) {
    setError(null);
    try {
      await adminUsers({ action: active ? 'enable' : 'disable', user_id: p.id });
    } catch (err) {
      // Without the function, still block their data access via the profile flag.
      if (!/not deployed/.test(err.message)) { setError(err.message); return; }
      await updateProfile(p.id, { active });
      setError(`${err.message} Their data access was ${active ? 'restored' : 'blocked'}, but their login itself was not ${active ? 'unbanned' : 'banned'}.`);
      return;
    }
    await load();
    say(active ? 'Login enabled' : 'Login disabled');
  }

  async function resetPassword(p) {
    if (!window.confirm(`Set a new password for ${p.name}?`)) return;
    setError(null);
    try {
      const password = genPassword();
      await adminUsers({ action: 'reset_password', user_id: p.id, password });
      setSecret({ name: p.name, password, username: p.username, code: p.username ? org?.code : null });
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <section>
      {error && <Banner tone="red">{error}</Banner>}
      {flash && <Banner tone="green" icon={Check}>{flash}</Banner>}

      <div className="flex flex-wrap items-center gap-2 mb-4">
        {manage && <Btn accent={ACCENT} icon={UserPlus} onClick={() => setAdding(true)}>Add person</Btn>}
        {org?.code && (
          <span className="text-xs" style={{ color: THEME.textDim }}>
            Staff sign in with company code <b style={{ color: THEME.orange }}>{org.code}</b>, their username and password.
          </span>
        )}
      </div>

      {loading ? <Loading /> : profiles.length === 0 ? <Card><EmptyState label="No accounts yet." /></Card> : (
        <div className="space-y-2">
          {profiles.map((p) => {
            const mine = scopes.filter((s) => s.profile_id === p.id);
            return (
              <Card key={p.id} className="p-3" style={{ opacity: p.active === false ? 0.6 : 1 }}>
                <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto] gap-3 items-end">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="text-[11px] uppercase tracking-wide block mb-1" style={{ color: THEME.textDim }}>
                        Name {p.id === me?.id && <span style={{ color: THEME.orange }}>(you)</span>}
                      </label>
                      <Input defaultValue={p.name} disabled={!isAdmin && p.id !== me?.id} onBlur={(e) => e.target.value !== p.name && updateProfile(p.id, { name: e.target.value })} />
                      <div className="text-[11px] mt-1" style={{ color: THEME.textDim }}>
                        {p.username ? <>Username: <b style={{ color: THEME.text }}>{p.username}</b></> : 'Signs in with email'}
                      </div>
                    </div>
                    <div>
                      <label className="text-[11px] uppercase tracking-wide block mb-1" style={{ color: THEME.textDim }}>Role</label>
                      <Select value={p.role_id ?? ''} placeholder="Unassigned" disabled={!isAdmin || p.id === me?.id} onChange={(e) => updateProfile(p.id, { role_id: e.target.value })}>
                        {roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
                      </Select>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {isAdmin && (
                      <Btn variant="subtle" icon={Building2} onClick={() => setScoping(p)} title="Which sites this person can see">
                        {mine.length ? `${mine.length} site${mine.length > 1 ? 's' : ''}` : 'All sites'}
                      </Btn>
                    )}
                    {manage && (isAdmin || !isAdminRole(p.role_id)) && (
                      <>
                        <Btn variant="ghost" icon={KeyRound} disabled={p.id === me?.id} onClick={() => resetPassword(p)}>Password</Btn>
                        <Btn variant={p.active === false ? 'primary' : 'ghost'} accent={THEME.green} disabled={p.id === me?.id} onClick={() => setActive(p, p.active === false)}>
                          {p.active === false ? 'Enable' : 'Disable'}
                        </Btn>
                      </>
                    )}
                  </div>
                </div>
                {mine.length > 0 && <div className="text-xs mt-2" style={{ color: THEME.textDim }}>Sees only: {mine.map((s) => siteName(s.site_id)).join(', ')}</div>}
              </Card>
            );
          })}
        </div>
      )}
      <p className="text-xs mt-2" style={{ color: THEME.textDim }}>
        {!isAdmin && 'Only the Admin can change roles, names and site access, or manage Admin logins. '}
        You can't change your own role or disable yourself — that stops you locking yourself out. Disabling someone blocks all their reads and writes immediately.
        A person restricted to sites sees only those sites everywhere in the app, enforced by the database.
      </p>

      <Modal open={adding} onClose={() => setAdding(false)} title="Add a person" accent={ACCENT}>
        {adding && <AddPerson roles={assignable} sites={activeSites} onDone={(res) => { setAdding(false); setSecret({ ...res, code: res.username ? org?.code : null }); load(); }} />}
      </Modal>
      <Modal open={!!scoping} onClose={() => setScoping(null)} title={`Sites for ${scoping?.name ?? ''}`} accent={ACCENT}>
        {scoping && (
          <SiteScope profile={scoping} sites={activeSites} current={scopes.filter((s) => s.profile_id === scoping.id).map((s) => s.site_id)}
            onDone={() => { setScoping(null); load(); say('Site access updated'); }} />
        )}
      </Modal>
      <Modal open={!!secret} onClose={() => setSecret(null)} title="Share these login details once" accent={THEME.green}>
        {secret && (
          <div className="space-y-3 text-sm">
            <p>Send these to {secret.name} privately. The password isn't shown again — use "Password" to set a new one later.</p>
            <div className="p-3 rounded-lg font-mono space-y-1" style={{ background: THEME.panel2 }}>
              {secretLines(secret).map((l) => <div key={l}>{l}</div>)}
            </div>
            <Btn variant="subtle" icon={Copy} onClick={() => navigator.clipboard?.writeText([...secretLines(secret), window.location.origin].join('\n'))}>Copy</Btn>
          </div>
        )}
      </Modal>
    </section>
  );
}

/** The login details shown once after creating a login or resetting a password. */
function secretLines(s) {
  return [
    s.code && `Company code: ${s.code}`,
    s.username && `Username: ${s.username}`,
    `Password: ${s.password}`,
  ].filter(Boolean);
}

function AddPerson({ roles, sites, onDone }) {
  const [form, setForm] = useState({
    name: '', username: '', password: genPassword(),
    role_id: roles.some((r) => r.id === 'site') ? 'site' : roles[0]?.id ?? '', site_ids: [],
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  async function save(e) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const res = await adminUsers({ action: 'create', ...form, username: form.username.trim().toLowerCase() });
      onDone({ name: form.name, username: res.username, password: form.password });
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={save} className="space-y-3 text-sm">
      <Field label="Name" required><Input required value={form.name} onChange={(e) => set('name', e.target.value)} /></Field>
      <Field label="Username (login)" required hint="Lowercase, no spaces — a phone number works well. No email needed: they sign in with your company code + this.">
        <Input required autoCapitalize="none" autoCorrect="off" value={form.username}
          onChange={(e) => set('username', e.target.value.toLowerCase().replace(/\s/g, ''))} placeholder="e.g. ravi or 9876543210" />
      </Field>
      <Field label="Password" required>
        <div className="flex gap-2">
          <Input required minLength={8} value={form.password} onChange={(e) => set('password', e.target.value)} />
          <Btn type="button" variant="subtle" onClick={() => set('password', genPassword())}>New</Btn>
        </div>
      </Field>
      <Field label="Role">
        <Select placeholder={null} value={form.role_id} onChange={(e) => set('role_id', e.target.value)} options={roles.map((r) => ({ value: r.id, label: r.name }))} />
      </Field>
      <div>
        <div className="text-xs uppercase tracking-wide mb-1.5" style={{ color: THEME.textDim }}>Sites (none ticked = all sites)</div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
          {sites.map((s) => (
            <Toggle key={s.id} label={s.name} checked={form.site_ids.includes(s.id)}
              onChange={(v) => set('site_ids', v ? [...form.site_ids, s.id] : form.site_ids.filter((x) => x !== s.id))} />
          ))}
        </div>
      </div>
      <FormError error={error} />
      <div className="flex justify-end"><Btn type="submit" accent={ACCENT} disabled={saving}>{saving ? 'Creating…' : 'Create login'}</Btn></div>
    </form>
  );
}

function SiteScope({ profile, sites, current, onDone }) {
  const [picked, setPicked] = useState(current);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);

  async function save() {
    setSaving(true);
    setError(null);
    const remove = current.filter((id) => !picked.includes(id));
    const add = picked.filter((id) => !current.includes(id));
    const r1 = remove.length ? await supabase.from('profile_sites').delete().eq('profile_id', profile.id).in('site_id', remove) : { error: null };
    const r2 = add.length ? await supabase.from('profile_sites').insert(add.map((site_id) => ({ profile_id: profile.id, site_id }))) : { error: null };
    setSaving(false);
    if (r1.error || r2.error) setError((r1.error || r2.error).message);
    else onDone();
  }

  return (
    <div className="space-y-3 text-sm">
      <p style={{ color: THEME.textDim }}>Tick the sites {profile.name} works on. Leave everything unticked for office staff who need every site.</p>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
        {sites.map((s) => (
          <Toggle key={s.id} label={s.name} checked={picked.includes(s.id)} onChange={(v) => setPicked((p) => (v ? [...p, s.id] : p.filter((x) => x !== s.id)))} />
        ))}
      </div>
      <FormError error={error} />
      <div className="flex justify-between">
        <Btn variant="ghost" onClick={() => setPicked([])}>All sites</Btn>
        <Btn onClick={save} disabled={saving}>{saving ? 'Saving…' : 'Save'}</Btn>
      </div>
    </div>
  );
}

