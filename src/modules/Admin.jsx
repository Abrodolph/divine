import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Lock, Unlock, Plus, Trash2, ArrowUp, ArrowDown,
} from 'lucide-react';
import { THEME } from '../lib/theme';
import { supabase } from '../lib/supabase';
import { PRORATION_LABEL, DEFAULT_RULES } from '../lib/payroll';
import { useAuth } from '../context/AuthContext';
import { useAppData } from '../context/AppDataContext';
import { useRecords } from '../hooks/useRecords';
import { MODULES, SCREENS, GROUPS, ADMIN } from '../config/modules';
import { AuditEntry } from '../components/AuditTrail';
import { PeoplePanel } from './People';
import {
  SectionHeader, Card, Loading, Banner, Input, TextArea, Select, SiteSelect, Btn, IconBtn, EmptyState, Tabs, Field,
  Toggle, FormError, Chip, SubHeading,
} from '../components/ui';


export default function Admin() {
  const [tab, setTab] = useState('people');
  return (
    <div>
      <SectionHeader title="Admin Control" subtitle="People, permissions, freeze, site areas, material categories, company and payroll settings, audit log" icon={ADMIN.icon} accent={ADMIN.accent} />
      <Tabs value={tab} onChange={setTab} accent={ADMIN.accent} tabs={[
        { value: 'people', label: 'People & logins' },
        { value: 'permissions', label: 'Role permissions' },
        { value: 'freeze', label: 'Freeze data' },
        { value: 'areas', label: 'Site areas' },
        { value: 'categories', label: 'Material categories' },
        { value: 'company', label: 'Company details' },
        { value: 'payroll', label: 'Payroll rules' },
        { value: 'audit', label: 'Audit log' },
      ]} />
      {tab === 'people' && <PeoplePanel />}
      {tab === 'permissions' && <Permissions />}
      {tab === 'freeze' && <Freeze />}
      {tab === 'areas' && <SiteAreas />}
      {tab === 'categories' && <ItemCategories />}
      {tab === 'company' && <Company />}
      {tab === 'payroll' && <PayrollRules />}
      {tab === 'audit' && <AuditLog />}
    </div>
  );
}

/* ------------------------------ permissions ------------------------------ */

function Permissions() {
  const { roles, refresh } = useAuth();
  const [error, setError] = useState(null);

  async function setPermission(role, moduleKey, value) {
    const permissions = { ...(role.permissions ?? {}), [moduleKey]: value };
    const { error: err } = await supabase.from('roles').update({ permissions }).eq('id', role.id);
    if (err) setError(err.message); else refresh();
  }

  return (
    <section>
      {error && <Banner tone="red">{error}</Banner>}
      <div className="space-y-4">
        {roles.filter((r) => !r.is_admin).map((role) => (
          <Card key={role.id} className="p-4">
            <div className="font-semibold mb-3" style={{ fontFamily: 'Oswald' }}>{role.name}</div>
            {GROUPS.map((g) => (
              <div key={g} className="mb-3">
                <div className="text-[10px] uppercase tracking-widest mb-1.5" style={{ color: THEME.textDim }}>{g}</div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                  {MODULES.filter((m) => m.group === g).map((m) => {
                    const v = role.permissions?.[m.key] ?? 'none';
                    return (
                      <div key={m.key} className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg" style={{ background: THEME.panel2 }}>
                        <span className="text-xs truncate" style={{ color: THEME.textDim }}>
                          {m.label}{m.permissionOnly && <span className="ml-1"><Chip>permission</Chip></span>}
                        </span>
                        <select value={v} onChange={(e) => setPermission(role, m.key, e.target.value)}
                          className="bg-transparent text-xs outline-none shrink-0"
                          style={{ color: v === 'edit' ? THEME.green : v === 'view' ? THEME.blue : THEME.textDim }}
                          aria-label={`${role.name} permission for ${m.label}`}>
                          <option value="none">None</option>
                          <option value="view">View</option>
                          <option value="edit">Edit</option>
                        </select>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </Card>
        ))}
      </div>
      <p className="text-xs mt-2" style={{ color: THEME.textDim }}>
        Admin always has full access. "Worker ID &amp; Aadhaar" controls who sees personal worker documents; "Approve Requests" controls who can approve site requests.
        These rules are enforced by the database itself, not just hidden in the app.
      </p>
    </section>
  );
}

function Freeze() {
  const { locks, refresh, profile } = useAuth();
  const [error, setError] = useState(null);
  async function toggleLock(moduleKey) {
    const { error: err } = await supabase.from('module_locks').upsert({ org_id: profile.org_id, module: moduleKey, locked: !locks[moduleKey] }, { onConflict: 'org_id,module' });
    if (err) setError(err.message); else refresh();
  }
  return (
    <section>
      {error && <Banner tone="red">{error}</Banner>}
      <p className="text-xs mb-3" style={{ color: THEME.textDim }}>
        Freezing blocks new entries, edits and deletes for everyone except Admin. For payroll months, prefer <b>Finalise month</b> in Payroll — it locks just that month.
      </p>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
        {SCREENS.map((m) => {
          const on = !!locks[m.key];
          return (
            <button key={m.key} type="button" onClick={() => toggleLock(m.key)} className="flex items-center justify-between px-3 py-3 rounded-lg text-sm"
              style={{ background: on ? 'rgba(215,38,61,0.12)' : THEME.panel, border: `1px solid ${on ? THEME.red : THEME.border}`, color: on ? THEME.red : THEME.text }}>
              <span>{m.label}</span>
              {on ? <Lock size={15} /> : <Unlock size={15} style={{ color: THEME.textDim }} />}
            </button>
          );
        })}
      </div>
    </section>
  );
}

/* --------------------- ordered lists: areas & categories ------------------ */

/** Renumbers `sort` so the saved order matches the order on screen. */
async function renumber(list, update) {
  for (const [i, row] of list.entries()) {
    if (row.sort !== i * 10) await update(row.id, { sort: i * 10 });
  }
}

/**
 * Add / rename / reorder / deactivate / remove editor for a small lookup table
 * (`site_areas`, `item_categories`). Loads through useRecords so the list stays
 * live and write errors come back readable.
 */
function OrderedList({ table, noun, placeholder, emptyLabel, addDefaults = {}, filters = [], enabled = true, confirmRemove }) {
  const { rows, loading, error, add, update, remove } = useRecords(table, {
    orderBy: 'sort', ascending: true, filters, enabled,
  });
  const ordered = useMemo(
    () => [...rows].sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0) || String(a.name).localeCompare(String(b.name))),
    [rows]
  );
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);

  async function run(fn) {
    setBusy(true);
    setErr(null);
    try { await fn(); } catch (e) { setErr(e.message); } finally { setBusy(false); }
  }

  function addOne(e) {
    e.preventDefault();
    const clean = name.trim();
    if (!clean) return;
    run(async () => { await add({ ...addDefaults, name: clean, sort: ordered.length * 10 }); setName(''); });
  }

  function rename(row, value) {
    const clean = value.trim();
    if (!clean || clean === row.name) return;
    run(() => update(row.id, { name: clean }));
  }

  function move(i, dir) {
    const j = i + dir;
    if (j < 0 || j >= ordered.length) return;
    const next = [...ordered];
    [next[i], next[j]] = [next[j], next[i]];
    run(() => renumber(next, update));
  }

  function removeOne(row) {
    run(async () => {
      if (confirmRemove && !(await confirmRemove(row))) return;
      await remove(row.id);
    });
  }

  if (!enabled) return null;

  return (
    <Card className="p-4">
      {error && <Banner tone="red">{error}</Banner>}
      {err && <Banner tone="red">{err}</Banner>}
      <form onSubmit={addOne} className="flex flex-wrap items-end gap-2 mb-4">
        <div className="flex-1 min-w-[200px]">
          <Field label={`Add ${noun}`} required>
            <Input required value={name} placeholder={placeholder} onChange={(e) => setName(e.target.value)} />
          </Field>
        </div>
        <Btn type="submit" accent={ADMIN.accent} icon={Plus} disabled={busy || !name.trim()}>Add</Btn>
      </form>

      {loading ? <Loading /> : ordered.length === 0 ? <EmptyState label={emptyLabel} /> : (
        <div className="space-y-2">
          {ordered.map((row, i) => (
            <div key={row.id} className="flex flex-wrap items-center gap-2 px-3 py-2 rounded-lg"
              style={{ background: THEME.panel2, opacity: row.active === false ? 0.55 : 1 }}>
              <span className="text-xs w-5 shrink-0" style={{ color: THEME.textDim }}>{i + 1}</span>
              <div className="flex-1 min-w-[160px]">
                <Input key={row.name} defaultValue={row.name} aria-label={`${noun} name`} onBlur={(e) => rename(row, e.target.value)} />
              </div>
              <Toggle checked={row.active !== false} label="Active" onChange={(v) => run(() => update(row.id, { active: v }))} />
              <IconBtn icon={ArrowUp} title="Move up" disabled={i === 0} onClick={() => move(i, -1)} style={{ color: THEME.textDim, opacity: i === 0 ? 0.35 : 1 }} />
              <IconBtn icon={ArrowDown} title="Move down" disabled={i === ordered.length - 1} onClick={() => move(i, 1)}
                style={{ color: THEME.textDim, opacity: i === ordered.length - 1 ? 0.35 : 1 }} />
              <IconBtn icon={Trash2} title={`Remove ${noun}`} onClick={() => removeOne(row)} style={{ color: THEME.red }} />
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}

function SiteAreas() {
  const { activeSites } = useAppData();
  const [siteId, setSiteId] = useState('');

  return (
    <section>
      <Card className="p-4 mb-4">
        <Field label="Site" required hint="The named locations inside this site — floors, blocks, shafts — offered by the Daily Progress Report's Location dropdown.">
          <SiteSelect required sites={activeSites} value={siteId} onChange={(e) => setSiteId(e.target.value)} placeholder="Pick a site…" />
        </Field>
      </Card>
      {!siteId ? (
        <Card><EmptyState label="Pick a site to see its areas." hint="Each site keeps its own list." /></Card>
      ) : (
        <OrderedList
          table="site_areas"
          noun="area"
          placeholder="e.g. 3rd floor, Block B, Shaft 2"
          emptyLabel="No areas yet for this site."
          addDefaults={{ site_id: siteId }}
          filters={[['site_id', 'eq', siteId]]}
          enabled={!!siteId}
        />
      )}
      <p className="text-xs mt-2" style={{ color: THEME.textDim }}>
        This list is a convenience, not a rule — a supervisor can still type a location that isn't on it. Turning an area off hides it from
        new reports without changing the reports that already used it.
      </p>
    </section>
  );
}

function ItemCategories() {
  const confirmRemove = useCallback(async (row) => {
    const { count } = await supabase.from('items').select('id', { count: 'exact', head: true }).eq('category', row.name);
    if (!count) return true;
    return window.confirm(
      `${count} item${count > 1 ? 's' : ''} still use the category "${row.name}". `
      + 'They keep the category name as typed text and stay exactly as they are — it just stops being offered on new items. Remove it?'
    );
  }, []);

  return (
    <section>
      <OrderedList
        table="item_categories"
        noun="category"
        placeholder="e.g. Fire alarm"
        emptyLabel="No categories yet."
        confirmRemove={confirmRemove}
      />
      <p className="text-xs mt-2" style={{ color: THEME.textDim }}>
        This is the pick-list behind the Category field on the Items screen. An item's category is stored as plain text, so removing a
        category here never orphans an item — existing items keep their category, it simply stops being offered for new ones.
      </p>
    </section>
  );
}

/* ---------------------------- company & rules ---------------------------- */

function Company() {
  const { orgSettings, reload } = useAppData();
  const { org } = useAuth();
  const [form, setForm] = useState(null);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState(null);
  useEffect(() => { if (orgSettings) setForm(orgSettings); }, [orgSettings]);
  if (!form) return <Loading />;
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  async function save(e) {
    e.preventDefault();
    const { org_id: orgId, ...rest } = form;
    const { error: err } = await supabase.from('org_settings').update(rest).eq('org_id', orgId);
    if (err) setError(err.message); else { setSaved(true); setError(null); reload(); setTimeout(() => setSaved(false), 2000); }
  }

  return (
    <Card className="p-4">
      <form onSubmit={save} className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
        {org?.code && (
          <div className="sm:col-span-2 p-3 rounded-lg flex flex-wrap items-center gap-x-3 gap-y-1" style={{ background: THEME.panel2 }}>
            <span className="text-xs" style={{ color: THEME.textDim }}>Company code</span>
            <span className="text-lg font-semibold tracking-wide" style={{ color: THEME.orange, fontFamily: 'Oswald' }}>{org.code}</span>
            <span className="text-[11px] w-full" style={{ color: THEME.textDim }}>
              Staff type this on the sign-in screen, with their username and password. It can't be changed — it's part of every login.
            </span>
          </div>
        )}
        <p className="sm:col-span-2 text-xs" style={{ color: THEME.textDim }}>Printed on challans, purchase orders, salary sheets and payslips.</p>
        <Field label="Company name" required><Input required value={form.name ?? ''} onChange={(e) => set('name', e.target.value)} /></Field>
        <Field label="Tagline"><Input value={form.tagline ?? ''} onChange={(e) => set('tagline', e.target.value)} /></Field>
        <Field label="Address" full><Input value={form.address ?? ''} onChange={(e) => set('address', e.target.value)} /></Field>
        <Field label="Phone"><Input value={form.phone ?? ''} onChange={(e) => set('phone', e.target.value)} /></Field>
        <Field label="Email"><Input type="email" value={form.email ?? ''} onChange={(e) => set('email', e.target.value)} /></Field>
        <Field label="GSTIN"><Input value={form.gstin ?? ''} onChange={(e) => set('gstin', e.target.value.toUpperCase())} /></Field>
        <Field label="Logo URL" hint="Optional — a link to a PNG/SVG."><Input value={form.logo_url ?? ''} onChange={(e) => set('logo_url', e.target.value)} /></Field>

        <div className="sm:col-span-2">
          <SubHeading className="mb-2">DELIVERY CHALLAN WORDING</SubHeading>
          <p className="text-xs" style={{ color: THEME.textDim }}>
            The fixed text printed on every delivery challan. The address, phone, email and GSTIN above are the challan letterhead.
          </p>
        </div>
        <Field label="Terms &amp; conditions" full hint="One condition per line — printed as the terms block on the challan.">
          <TextArea rows={5} value={form.challan_terms ?? ''} onChange={(e) => set('challan_terms', e.target.value)} />
        </Field>
        <Field label="Jurisdiction" hint={`Prints as: All Disputes are Subject TO "${(form.challan_jurisdiction ?? '').trim() || 'GHAZIABAD'}" Jurisdiction only`}>
          <Input value={form.challan_jurisdiction ?? ''} onChange={(e) => set('challan_jurisdiction', e.target.value.toUpperCase())} />
        </Field>
        <Field label="Footer line" hint="Optional — an extra line printed just above the signature.">
          <Input value={form.challan_footer ?? ''} onChange={(e) => set('challan_footer', e.target.value)} />
        </Field>
        <Field label="Tools &amp; tackles notice" full hint="Printed only on a tools-and-tackles transfer challan.">
          <TextArea rows={3} value={form.challan_tools_note ?? ''} onChange={(e) => set('challan_tools_note', e.target.value)} />
        </Field>

        <FormError error={error} />
        <div className="sm:col-span-2 flex items-center justify-end gap-3">
          {saved && <span className="text-xs" style={{ color: THEME.green }}>Saved</span>}
          <Btn type="submit">Save company details</Btn>
        </div>
      </form>
    </Card>
  );
}

function PayrollRules() {
  const { rulesRow, orgSettings, reload } = useAppData();
  const [form, setForm] = useState(null);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState(null);
  useEffect(() => { setForm({ ...DEFAULT_RULES, ...(rulesRow ?? {}) }); }, [rulesRow]);
  if (!form) return <Loading />;
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  async function save(e) {
    e.preventDefault();
    const row = {
      org_id: rulesRow?.org_id ?? orgSettings?.org_id,
      monthly_proration: form.monthly_proration,
      absent_threshold: Number(form.absent_threshold) || 0,
      default_working_days: Number(form.default_working_days) || 26,
      standard_hours: Number(form.standard_hours) || 9,
      ot_multiplier: Number(form.ot_multiplier) || 1,
      weekly_off_paid_daily: !!form.weekly_off_paid_daily,
      weekly_off_paid_monthly: !!form.weekly_off_paid_monthly,
      holiday_paid_daily: !!form.holiday_paid_daily,
      holiday_paid_monthly: !!form.holiday_paid_monthly,
      rounding: form.rounding,
      updated_at: new Date().toISOString(),
    };
    const { error: err } = await supabase.from('payroll_rules').upsert(row, { onConflict: 'org_id' });
    if (err) setError(err.message); else { setSaved(true); setError(null); reload(); setTimeout(() => setSaved(false), 2000); }
  }

  return (
    <Card className="p-4">
      <form onSubmit={save} className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
        <p className="sm:col-span-2 text-xs" style={{ color: THEME.textDim }}>
          How salaries are worked out, for everyone. Finalised months keep the rules they were calculated with.
        </p>
        <Field label="Monthly-wage workers are paid" full>
          <Select placeholder={null} value={form.monthly_proration} onChange={(e) => set('monthly_proration', e.target.value)}
            options={Object.entries(PRORATION_LABEL).map(([value, label]) => ({ value, label }))} />
        </Field>
        {form.monthly_proration === 'full_unless_absent' && (
          <Field label="Absences allowed before docking"><Input type="number" min="0" value={form.absent_threshold} onChange={(e) => set('absent_threshold', e.target.value)} /></Field>
        )}
        <Field label="Default working days per month" hint="Used when a site hasn't set its own in the Register.">
          <Input type="number" min="1" max="31" value={form.default_working_days} onChange={(e) => set('default_working_days', e.target.value)} />
        </Field>
        <Field label="Normal hours in a day" hint="Wage per day ÷ this = wage per hour, used for overtime.">
          <Input type="number" min="1" step="0.5" value={form.standard_hours} onChange={(e) => set('standard_hours', e.target.value)} />
        </Field>
        <Field label="Overtime pay multiplier" hint="1 = same as normal hours, 1.5 = time-and-a-half, 2 = double.">
          <Input type="number" min="0" step="0.25" value={form.ot_multiplier} onChange={(e) => set('ot_multiplier', e.target.value)} />
        </Field>
        <Field label="Round net salary">
          <Select placeholder={null} value={form.rounding} onChange={(e) => set('rounding', e.target.value)}
            options={[{ value: 'rupee', label: 'To the nearest rupee' }, { value: 'ten', label: 'To the nearest ₹10' }, { value: 'none', label: 'No rounding' }]} />
        </Field>
        <div className="sm:col-span-2">
          <SubHeading className="mb-2">PAID DAYS OFF</SubHeading>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <Toggle checked={form.weekly_off_paid_monthly} onChange={(v) => set('weekly_off_paid_monthly', v)} label="Weekly off is paid for monthly staff" />
            <Toggle checked={form.weekly_off_paid_daily} onChange={(v) => set('weekly_off_paid_daily', v)} label="Weekly off is paid for daily-wage workers" />
            <Toggle checked={form.holiday_paid_monthly} onChange={(v) => set('holiday_paid_monthly', v)} label="Holidays are paid for monthly staff" />
            <Toggle checked={form.holiday_paid_daily} onChange={(v) => set('holiday_paid_daily', v)} label="Holidays are paid for daily-wage workers" />
          </div>
        </div>
        <FormError error={error} />
        <div className="sm:col-span-2 flex items-center justify-end gap-3">
          {saved && <span className="text-xs" style={{ color: THEME.green }}>Saved</span>}
          <Btn type="submit">Save payroll rules</Btn>
        </div>
      </form>
    </Card>
  );
}

/* -------------------------------- audit log ------------------------------- */

const AUDITED = [
  'attendance_entries', 'musters', 'advances', 'salary_adjustments', 'payroll_runs', 'payroll_payments', 'working_days',
  'employees', 'employee_rates', 'sites', 'site_settings', 'profile_sites', 'profiles', 'roles', 'module_locks',
  'payroll_rules', 'org_settings', 'purchase_requests', 'purchase_request_items', 'quotes', 'purchase_orders',
  'goods_receipts', 'documents', 'vendors', 'items',
];

function AuditLog() {
  const [table, setTable] = useState('');
  const [who, setWho] = useState('');
  const [limit, setLimit] = useState(100);
  const [rows, setRows] = useState(null);
  const [names, setNames] = useState({});

  useEffect(() => {
    supabase.from('profiles').select('id,name').then(({ data }) => setNames(Object.fromEntries((data ?? []).map((p) => [p.id, p.name]))));
  }, []);

  useEffect(() => {
    let alive = true;
    let q = supabase.from('audit_log').select('*').order('changed_at', { ascending: false }).limit(limit);
    if (table) q = q.eq('table_name', table);
    if (who) q = q.eq('changed_by', who);
    q.then(({ data }) => alive && setRows(data ?? []));
    return () => { alive = false; };
  }, [table, who, limit]);

  return (
    <section>
      <Card className="p-4 mb-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Field label="Table"><Select placeholder="All" value={table} onChange={(e) => setTable(e.target.value)} options={AUDITED} /></Field>
        <Field label="Changed by">
          <Select placeholder="Anyone" value={who} onChange={(e) => setWho(e.target.value)} options={Object.entries(names).map(([value, label]) => ({ value, label }))} />
        </Field>
      </Card>
      {!rows ? <Loading /> : rows.length === 0 ? <Card><EmptyState label="No changes recorded yet." /></Card> : (
        <Card className="px-4">
          {rows.map((r) => (
            <div key={r.id}>
              <div className="text-[11px] pt-2 font-mono" style={{ color: THEME.textDim }}>{r.table_name} · {r.row_id}</div>
              <AuditEntry entry={r} names={names} />
            </div>
          ))}
          {rows.length === limit && (
            <div className="py-3 text-center"><Btn variant="ghost" onClick={() => setLimit((l) => l + 100)}>Load more</Btn></div>
          )}
        </Card>
      )}
    </section>
  );
}
