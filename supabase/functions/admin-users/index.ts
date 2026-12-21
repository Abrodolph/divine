// Supabase Edge Function: create / disable / enable logins and reset
// passwords from Admin Control, so nobody needs the Supabase dashboard.
//
// Deploy:  supabase functions deploy admin-users
// Local:   supabase functions serve admin-users
// SUPABASE_URL, SUPABASE_ANON_KEY and SUPABASE_SERVICE_ROLE_KEY are provided
// to Edge Functions automatically. The service key never leaves the server.
//
// Every call must come from a signed-in, active login of an active company
// that is Admin or holds the `people` permission (edit), and only ever
// touches logins in that same company. Only an Admin may create, reset or
// disable an Admin login — a delegated manager can't make themselves one.
// Staff logins are always username + password; email logins exist only for
// company owners, who register themselves.
import { createClient } from 'npm:@supabase/supabase-js@2';

// Staff sign in with company code + username. Their auth
// email is username@<company code>.<LOGIN_DOMAIN> — never mailed. Must match
// LOGIN_DOMAIN in src/lib/login.js.
const LOGIN_DOMAIN = 'gridwatch.local';
const USERNAME_RE = /^[a-z0-9][a-z0-9._-]{1,39}$/;

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

// Simple per-caller rate limit (per warm instance): 30 calls a minute.
const calls = new Map<string, number[]>();
function limited(id: string) {
  const now = Date.now();
  const recent = (calls.get(id) ?? []).filter((t) => now - t < 60_000);
  recent.push(now);
  calls.set(id, recent);
  return recent.length > 30;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405);

  const url = Deno.env.get('SUPABASE_URL')!;
  const anon = Deno.env.get('SUPABASE_ANON_KEY')!;
  const service = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
  const authHeader = req.headers.get('Authorization') ?? '';

  const asCaller = createClient(url, anon, { global: { headers: { Authorization: authHeader } } });
  const { data: { user } } = await asCaller.auth.getUser();
  if (!user) return json({ error: 'Not signed in.' }, 401);
  if (limited(user.id)) return json({ error: 'Too many requests — wait a minute.' }, 429);

  // Ask the database, as the caller — the same helpers RLS uses, so a
  // disabled login or a suspended company is refused here too.
  const [{ data: isAdmin }, { data: canManage }, { data: orgId }] = await Promise.all([
    asCaller.rpc('is_admin'),
    asCaller.rpc('can_edit', { module_key: 'people' }),
    asCaller.rpc('current_org'),
  ]);
  if (!orgId || !(isAdmin || canManage)) {
    return json({ error: 'Only the Admin, or someone given the People & Logins permission, can manage logins.' }, 403);
  }
  const me = { org_id: orgId as string };

  const admin = createClient(url, service, { auth: { persistSession: false } });

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return json({ error: 'Bad request.' }, 400);
  }
  const action = String(body.action ?? '');

  async function isAdminRole(roleId: unknown) {
    const { data } = await admin.from('roles').select('is_admin').eq('org_id', me.org_id).eq('id', String(roleId ?? '')).maybeSingle();
    return !!data?.is_admin;
  }
  const ADMIN_ONLY = 'Only the Admin can manage Admin logins.';

  // Actions on an existing person must stay inside the caller's company.
  async function target(id: unknown) {
    if (typeof id !== 'string') return null;
    const { data } = await admin.from('profiles').select('id, org_id, role_id').eq('id', id).single();
    return data && data.org_id === me.org_id ? data : null;
  }

  if (action === 'create') {
    const username = String(body.username ?? '').trim().toLowerCase();
    const password = String(body.password ?? '');
    const name = String(body.name ?? '').trim();
    const roleId = String(body.role_id ?? 'viewer');
    const siteIds = Array.isArray(body.site_ids) ? body.site_ids.map(String) : [];
    if (!name) return json({ error: 'Name is required.' }, 400);
    if (password.length < 8) return json({ error: 'Password must be at least 8 characters.' }, 400);

    if (!USERNAME_RE.test(username)) {
      return json({ error: 'Username must be 2–40 characters: lowercase letters, numbers, dot, dash or underscore. A phone number works.' }, 400);
    }
    const { data: role } = await admin.from('roles').select('id, is_admin').eq('org_id', me.org_id).eq('id', roleId).maybeSingle();
    if (!role) return json({ error: 'Unknown role.' }, 400);
    if (role.is_admin && !isAdmin) return json({ error: ADMIN_ONLY }, 403);

    const { data: org } = await admin.from('orgs').select('code').eq('id', me.org_id).single();
    if (!org?.code) return json({ error: 'Your company has no login code yet.' }, 400);
    const { data: taken } = await admin.from('profiles').select('id').eq('org_id', me.org_id).eq('username', username).maybeSingle();
    if (taken) return json({ error: `The username "${username}" is already in use.` }, 400);
    const email = `${username}@${org.code}.${LOGIN_DOMAIN}`;

    // app_metadata is service-only: the signup trigger reads the company (and
    // username) from it to create the profile in the right place.
    const { data: created, error } = await admin.auth.admin.createUser({
      email, password, email_confirm: true, user_metadata: { name },
      app_metadata: { org_id: me.org_id, username },
    });
    if (error || !created.user) {
      return json({ error: /already/i.test(error?.message ?? '')
        ? `The username "${username}" is already in use.`
        : error?.message ?? 'Could not create the login.' }, 400);
    }
    const id = created.user.id;
    // Set the real role (the trigger starts everyone as Viewer).
    const { error: pErr } = await admin.from('profiles').upsert({
      id, org_id: me.org_id, name, role_id: roleId, active: true, username,
    }, { onConflict: 'id' });
    if (pErr) {
      await admin.auth.admin.deleteUser(id); // don't leave a login with no usable profile
      return json({ error: pErr.message }, 500);
    }
    // The service key skips RLS, so keep only this company's sites.
    const { data: own } = siteIds.length
      ? await admin.from('sites').select('id').eq('org_id', me.org_id).in('id', siteIds)
      : { data: [] };
    const ownIds = (own ?? []).map((s: { id: string }) => s.id);
    if (ownIds.length) {
      const { error: sErr } = await admin.from('profile_sites').insert(ownIds.map((site_id: string) => ({ profile_id: id, site_id, org_id: me.org_id })));
      if (sErr) return json({ error: sErr.message }, 500);
    }
    return json({ id, username });
  }

  if (action === 'disable' || action === 'enable') {
    const t = await target(body.user_id);
    if (!t) return json({ error: 'No such person in your company.' }, 404);
    if (t.id === user.id) return json({ error: "You can't disable yourself." }, 400);
    if (!isAdmin && await isAdminRole(t.role_id)) return json({ error: ADMIN_ONLY }, 403);
    const { error } = await admin.auth.admin.updateUserById(t.id, { ban_duration: action === 'disable' ? '876000h' : 'none' });
    if (error) return json({ error: error.message }, 500);
    await admin.from('profiles').update({ active: action === 'enable' }).eq('id', t.id);
    return json({ ok: true });
  }

  if (action === 'reset_password') {
    const t = await target(body.user_id);
    if (!t) return json({ error: 'No such person in your company.' }, 404);
    if (!isAdmin && await isAdminRole(t.role_id)) return json({ error: ADMIN_ONLY }, 403);
    const password = String(body.password ?? '');
    if (password.length < 8) return json({ error: 'Password must be at least 8 characters.' }, 400);
    const { error } = await admin.auth.admin.updateUserById(t.id, { password });
    if (error) return json({ error: error.message }, 500);
    return json({ ok: true });
  }

  return json({ error: `Unknown action "${action}".` }, 400);
});
