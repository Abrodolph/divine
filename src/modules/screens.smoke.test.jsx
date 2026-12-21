// @vitest-environment jsdom
/**
 * Renders every screen against a fake Supabase that returns sample rows, as
 * an Admin, and fails on any render crash. It doesn't check behaviour — the
 * database tests and lib tests do that — it catches "undefined is not a
 * function" before a supervisor does.
 */
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';

const M = new Date().toISOString().slice(0, 7);
const D = `${M}-05`;
const FIXTURES = {
  sites: [{
    id: 's1', name: 'Hospital', active: true, lat: 19.07, lng: 72.87, radius_m: 200, location: 'Pune',
    client_name: 'Swami Vivekanand Health Mission Society', client_address: 'Dehradun 248001', client_gstin: '05AAAAA0000A1Z5',
    ship_to_name: 'Keshav Madhav Chikisalaya', ship_to_address: 'Vrindavan, Mathura - 281504', ship_to_gstin: 'N.A',
    po_no: '86/ SVHMS/ 2025-26', work_purpose: 'FIRE FIGHTING WORK',
  }, { id: 's2', name: 'Mall', active: false }],
  site_settings: [{ site_id: 's1', capture_mode: 'muster', shift_start: '09:00:00', shift_end: '18:00:00', grace_min: 15, weekly_off_day: 0, freeze_daily: true }],
  employees: [
    { id: 'e1', name: 'Ravi', trade: 'Fitter', site_id: 's1', wage_type: 'Daily', wage_rate: 700, active: true, aadhaar_last4: '9012', consent_at: '2026-09-01' },
    { id: 'e2', name: 'Sunil', site_id: null, wage_type: 'Monthly', wage_rate: 26000, active: true },
    { id: 'e3', name: 'Mohan', site_id: 's1', wage_type: 'Daily', wage_rate: 650, active: false, left_on: D },
  ],
  employee_rates: [{ id: 'r1', employee_id: 'e1', effective_from: '2000-01-01', wage_type: 'Daily', rate: 700 }],
  attendance_entries: [
    { id: 'a1', employee_id: 'e1', site_id: 's1', date: D, in_time: '09:40:00', out_time: '19:00:00', units: 1, status: 'present', ot_hours: 0.5, late_min: 40, flags: ['no_photo', 'outside_radius'], marked_at: new Date().toISOString(), source: 'muster', lat: 19, lng: 72, distance_m: 900 },
    { id: 'a2', employee_id: 'e2', site_id: 's1', date: D, units: 0, status: 'absent', flags: [], verified_at: '2026-09-06' },
  ],
  musters: [{ id: 'm1', site_id: 's1', date: D, group_photo: 'sb://private/org/attendance/x.jpg', photo_live: true, status: 'submitted', marked_at: new Date().toISOString(), marked_by_name: 'Sup', lat: 19, lng: 72, distance_m: 40 }],
  advances: [{ id: 'ad1', employee_id: 'e1', date: D, amount: 1000 }],
  salary_adjustments: [{ id: 'sa1', employee_id: 'e2', month: M, day_rate: 1200, days_present: null, ot_hours: 2, bonus: 500, penalty: 100, note: 'Raise' }],
  payroll_payments: [{ id: 'pp1', employee_id: 'e1', month: M, amount: 500, mode: 'upi', paid_on: D }],
  working_days: [{ id: 'w1', site_id: 's1', month: M, total_days: 26 }],
  payroll_runs: [{ id: 'run1', month: M, site_id: null, status: 'final', rows: [], totals: { net: 1000 }, generated_at: D, finalised_at: D }],
  items: [{ id: 'i1', name: 'M.S PIPE', category: 'Pipes', unit: 'MTR', sizes: ['50MM', '100MM'], active: true, last_price: 410 }],
  vendors: [{ id: 'v1', name: 'Shah Traders', active: true, categories: ['Pipes'] }],
  purchase_requests: [{
    id: 'pr1', doc_no: 'PR-0001-2026', site_id: 's1', date: D, needed_by: D, fulfilled_on: D, priority: 'High', status: 'approved', requested_by_name: 'Sup',
    photos: [], purchase_request_items: [{ id: 'pri1', item_id: 'i1', description: 'M.S PIPE', size: '100MM', qty: 30, unit: 'MTR', qty_ordered: 10, qty_received: 5, sort: 0 }],
  }],
  quotes: [{ id: 'q1', request_id: 'pr1', vendor_id: 'v1', items: [{ request_item_id: 'pri1', price: 410, gst_pct: 18 }], total: 14514, attachments: [] }],
  purchase_orders: [{
    id: 'po1', doc_no: 'PO-0001-2026', date: D, request_id: 'pr1', vendor_id: 'v1', deliver_to_site_id: 's1', status: 'sent', total: 4838,
    items: [{ request_item_id: 'pri1', description: 'M.S PIPE', size: '100MM', qty: 10, unit: 'MTR', price: 410, gst_pct: 18 }],
    vendors: { name: 'Shah Traders' }, purchase_requests: { doc_no: 'PR-0001-2026' },
  }],
  goods_receipts: [{ id: 'g1', doc_no: 'GRN-0001-2026', date: D, site_id: 's1', po_id: 'po1', request_id: 'pr1', status: 'submitted', items: [{ description: 'M.S PIPE', po_line: 0, pending_before: 10, qty_received: 5, qty_rejected: 1, reason: 'bent' }], photos: ['https://x/grn.jpg'], purchase_orders: { doc_no: 'PO-0001-2026' } }],
  documents: [
    { id: 'd1', scope: 'company', scope_id: null, category: 'wc_insurance', title: 'WC policy', expires_on: D, files: ['https://x/y.pdf'] },
    { id: 'd2', scope: 'employee', scope_id: 'e1', category: 'aadhaar', title: 'Aadhaar', number: '123456789012', files: [] },
  ],
  audit_log: [{ id: 1, table_name: 'sites', row_id: 's1', action: 'update', old_row: { name: 'A' }, new_row: { name: 'Hospital' }, changed_by: 'u1', changed_at: D }],
  profiles: [{ id: 'u1', name: 'Owner', role_id: 'admin', active: true, org_id: 'o1' }],
  profile_sites: [],
  dpr: [{
    id: 'dp1', date: D, site_id: 's1', work_done: 'Piping', weather: 'Sunny', manpower: 2, photos: [],
    dpr_tasks: [{
      id: 'dt1', dpr_id: 'dp1', description: 'Sprinkler Installation', size_spec: '15 mm', area: '2nd Floor',
      qty: 28, unit: 'NOS', sort: 0,
      goal_task_id: 'gt1', status: 'partial', planned_qty: 40,
      status_note: 'Risers done, heads pending', delay_reason: 'Material short on site',
      dpr_task_manpower: [
        { id: 'dm1', task_id: 'dt1', employee_id: 'e1', hours: 5, worked: true },
        { id: 'dm2', task_id: 'dt1', employee_id: 'e2', hours: null, worked: false },
      ],
    }],
  }],
  dpr_tasks: [{
    id: 'dt1', dpr_id: 'dp1', description: 'Sprinkler Installation', size_spec: '15 mm', area: '2nd Floor',
    qty: 28, unit: 'NOS', sort: 0, goal_task_id: 'gt1', status: 'partial', planned_qty: 40,
  }],
  dpr_task_manpower: [{ id: 'dm1', task_id: 'dt1', employee_id: 'e1', hours: 5, worked: true }],
  goals: [{
    id: 'g1', date: D, site_id: 's1', set_by: 'Vikram', note: 'Pump room must close today',
    goal_tasks: [
      {
        id: 'gt1', goal_id: 'g1', description: 'Sprinkler Installation', size_spec: '15 mm',
        area: '2nd Floor', qty: 40, unit: 'NOS', sort: 0,
        goal_task_manpower: [{ id: 'gm1', task_id: 'gt1', employee_id: 'e1', hours: 9 }],
      },
      {
        id: 'gt2', goal_id: 'g1', description: 'Hydrostatic Pressure Testing', size_spec: 'As Per Specification',
        area: 'Basement', qty: 1, unit: 'NOS', sort: 1,
        goal_task_manpower: [
          { id: 'gm2', task_id: 'gt2', employee_id: 'e1', hours: null },
          { id: 'gm3', task_id: 'gt2', employee_id: 'e2', hours: null },
        ],
      },
    ],
  }],
  goal_tasks: [{ id: 'gt1', goal_id: 'g1', description: 'Sprinkler Installation', qty: 40, unit: 'NOS', sort: 0 }],
  goal_task_manpower: [{ id: 'gm1', task_id: 'gt1', employee_id: 'e1', hours: 9 }],
  site_areas: [
    { id: 'ar1', site_id: 's1', name: 'Basement', sort: 10, active: true },
    { id: 'ar2', site_id: 's1', name: '2nd Floor', sort: 20, active: true },
  ],
  item_categories: [
    { id: 'ic1', name: 'Pipes, valves & steel', sort: 10, active: true },
    { id: 'ic2', name: 'Tools', sort: 50, active: true },
    { id: 'ic3', name: 'Machines', sort: 60, active: true },
  ],
  rework: [{ id: 'rw1', date: D, site_id: 's1', issue: 'Leak', status: 'Open', photos: [] }],
  challans: [{
    id: 'c1', doc_no: 'DC-0001-2026', date: D, site_id: 's1', kind: 'material',
    party: 'Swami Vivekanand Health Mission Society', party_gstin: '09AAAAA0000A1Z5',
    ship_to_name: 'Keshav Madhav Chikisalaya', ship_to_address: 'Vrindavan, Mathura', purpose: 'FIRE FIGHTING WORK',
    items: [{ name: 'Pipe', make: 'JINDAL', qty: 2, unit: 'NOS' }],
  }],
  approvals: [],
  price_history: [{ id: 'ph1', item_id: 'i1', vendor_id: 'v1', price: 410, source: 'po', recorded_at: D, vendors: { name: 'Shah Traders' } }],
};
const SINGLES = {
  org_settings: {
    org_id: 'o1', name: 'Divine Engineering', timezone: 'Asia/Kolkata', gstin: '09GTDPS9124P1ZP',
    address: 'Ghaziabad, Uttar Pradesh', challan_jurisdiction: 'GHAZIABAD',
    challan_terms: 'E. & O.E\nGoods Once Sold will not be taken back',
    challan_tools_note: 'Tools and Tackles TRANSFER are NOT FOR SALE.',
  },
  payroll_rules: { org_id: 'o1', monthly_proration: 'by_working_days' },
};

function builder(table) {
  let mode = 'many';
  const b = new Proxy({}, {
    get(_t, prop) {
      if (prop === 'then') {
        const data = mode === 'one' ? (SINGLES[table] ?? FIXTURES[table]?.[0] ?? null) : (FIXTURES[table] ?? []);
        return (res, rej) => Promise.resolve({ data, error: null, count: (FIXTURES[table] ?? []).length }).then(res, rej);
      }
      if (prop === 'single' || prop === 'maybeSingle') return () => { mode = 'one'; return b; };
      return () => b;
    },
  });
  return b;
}

vi.mock('../lib/supabase', () => {
  const channel = { on: () => channel, subscribe: () => channel };
  return {
    supabase: {
      from: (t) => builder(t),
      rpc: () => Promise.resolve({ data: 'DOC-0001', error: null }),
      channel: () => channel,
      removeChannel: () => {},
      storage: { from: () => ({ createSignedUrl: () => Promise.resolve({ data: { signedUrl: 'https://signed' }, error: null }), upload: () => Promise.resolve({}), getPublicUrl: () => ({ data: { publicUrl: '' } }) }) },
      functions: { invoke: () => Promise.resolve({ data: {}, error: null }) },
    },
  };
});

vi.mock('../context/AuthContext', () => {
  const role = { id: 'admin', name: 'Admin', is_admin: true, permissions: {} };
  const auth = {
    session: { user: { id: 'u1' } }, user: { id: 'u1' }, profile: { id: 'u1', name: 'Owner', org_id: 'o1', role_id: 'admin' },
    org: { id: 'o1', name: 'Acme Fire', code: 'acme', active: true },
    role, roles: [role, { id: 'site', name: 'Site Team', is_admin: false, permissions: { attendance: 'edit' } }], locks: {},
    loading: false, isAdmin: true, canView: () => true, canEdit: () => true, canChangeRow: () => true, refresh: () => {}, signOut: () => {},
  };
  return { useAuth: () => auth, AuthProvider: ({ children }) => children };
});

const { AppDataProvider } = await import('../context/AppDataContext');
const { moduleByKey } = await import('../config/modules');
const F = await import('../config/fields');
const RecordManager = (await import('../components/RecordManager')).default;

const SCREENS = {
  Dashboard: [() => import('./Dashboard'), /Good (morning|afternoon|evening)/],
  Attendance: [() => import('./Attendance'), /Attendance/],
  AttendanceVerify: [() => import('./AttendanceVerify'), /Verify Attendance/],
  AttendanceRegister: [() => import('./AttendanceRegister'), /Attendance Register/],
  Requests: [() => import('./Requests'), /Site Requests/],
  Procurement: [() => import('./Procurement'), /Procurement/],
  GoodsReceived: [() => import('./GoodsReceived'), /Goods Received/],
  Challans: [() => import('./Challans'), /Delivery Challan/],
  Sites: [() => import('./Sites'), /Sites/],
  Team: [() => import('./Team'), /Workers on the roll/],
  TeamArchive: [() => import('./TeamArchive'), /Team Archive/],
  Payroll: [() => import('./Payroll'), /Monthly salary from attendance/],
  Documents: [() => import('./Documents'), /Documents/],
  Goals: [() => import('./Goals'), /Goals/],
  DPR: [() => import('./DPR'), /Daily Progress/],
  Reports: [() => import('./Reports'), /Reports/],
  Admin: [() => import('./Admin'), /Admin Control/],
  People: [() => import('./People'), /People & Logins/],
};

let container;
let root;
const errors = [];

beforeAll(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  const orig = console.error;
  vi.spyOn(console, 'error').mockImplementation((...args) => { errors.push(args.join(' ')); orig(...args); });
});

afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
  errors.length = 0;
});

async function render(element) {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => {
    root.render(<MemoryRouter><AppDataProvider>{element}</AppDataProvider></MemoryRouter>);
  });
  // let effects fetch the fixture data and re-render
  await act(async () => { await new Promise((r) => setTimeout(r, 50)); });
  return container;
}

describe('every screen renders with data', () => {
  Object.entries(SCREENS).forEach(([name, [load, title]]) => {
    it(name, async () => {
      const Screen = (await load()).default;
      const el = await render(<Screen />);
      expect(el.textContent).toMatch(title);
      expect(errors.filter((e) => !/not wrapped in act/.test(e))).toEqual([]);
    });
  });

  it('RecordManager (Items)', async () => {
    const el = await render(
      <RecordManager module={moduleByKey('items')} table="items" title="Items" fields={F.ITEMS.fields} columns={F.ITEMS.columns} filterField={null} />
    );
    expect(el.textContent).toMatch(/M\.S PIPE/);
  });
});

describe('interactive paths render', () => {
  it('Team lists only workers on the roll; the archive lists who left', async () => {
    const Team = (await import('./Team')).default;
    let el = await render(<Team />);
    expect(el.textContent).toMatch(/Ravi/);
    expect(el.textContent).toMatch(/1234 5678 9012/);
    expect(el.textContent).not.toMatch(/Mohan/);
    expect([...el.querySelectorAll('a')].some((a) => a.getAttribute('href') === '/team/archive')).toBe(true);
    act(() => root.unmount());
    container.remove();
    const TeamArchive = (await import('./TeamArchive')).default;
    el = await render(<TeamArchive />);
    expect(el.textContent).toMatch(/Mohan/);
    expect(el.textContent).not.toMatch(/Ravi/);
  });

  it('Team "Left" asks for the leaving date', async () => {
    const Team = (await import('./Team')).default;
    const el = await render(<Team />);
    const left = [...el.querySelectorAll('button')].find((b) => b.textContent === 'Left');
    await act(async () => { left.click(); await new Promise((r) => setTimeout(r, 20)); });
    expect(document.body.textContent).toMatch(/Last day with the company/);
    expect(errors.filter((e) => !/not wrapped in act/.test(e))).toEqual([]);
  });

  it('Payroll computes rows and opens the pay editor', async () => {
    const P = (await import('./Payroll')).default;
    const el = await render(<P />);
    expect(el.textContent).toMatch(/Ravi/);
    expect(el.textContent).toMatch(/Finalised/);
    const edit = el.querySelector('button[title="Edit pay"]');
    await act(async () => { edit.click(); await new Promise((r) => setTimeout(r, 20)); });
    expect(document.body.textContent).toMatch(/Wage per day/);
    expect(document.body.textContent).toMatch(/Net payable/);
    expect(errors.filter((e) => !/not wrapped in act/.test(e))).toEqual([]);
  });

  it('Payroll "Log advance" lists workers by site and totals the ticks', async () => {
    const P = (await import('./Payroll')).default;
    const el = await render(<P />);
    const log = [...el.querySelectorAll('button')].find((b) => b.textContent === 'Log advance');
    await act(async () => { log.click(); await new Promise((r) => setTimeout(r, 20)); });
    expect(document.body.textContent).toMatch(/HOSPITAL/);
    expect(document.body.textContent).toMatch(/FLOATING/);
    const ravi = [...document.body.querySelectorAll('button')].find((b) => /^Ravi/.test(b.textContent));
    await act(async () => { ravi.click(); });
    expect(document.body.textContent).toMatch(/1 ticked · ₹1,000/);
    expect(errors.filter((e) => !/not wrapped in act/.test(e))).toEqual([]);
  });

  it('Procurement request desk opens with comparison', async () => {
    const P = (await import('./Procurement')).default;
    const el = await render(<P />);
    const order = [...el.querySelectorAll('button')].find((b) => b.textContent === 'To quote & order');
    await act(async () => { order.click(); await new Promise((r) => setTimeout(r, 50)); });
    const open = [...el.querySelectorAll('button')].find((b) => b.textContent === 'Open');
    await act(async () => { open.click(); await new Promise((r) => setTimeout(r, 50)); });
    expect(document.body.textContent).toMatch(/QUOTES & COMPARISON/);
    expect(document.body.textContent).toMatch(/Order from this/);
    expect(errors.filter((e) => !/not wrapped in act/.test(e))).toEqual([]);
  });

  it('Attendance muster form opens and asks for a live crew photo', async () => {
    const A = (await import('./Attendance')).default;
    const el = await render(<A />);
    const edit = [...el.querySelectorAll('button')].find((b) => /Edit this muster|Mark attendance/.test(b.textContent));
    await act(async () => { edit.click(); await new Promise((r) => setTimeout(r, 20)); });
    expect(el.textContent).toMatch(/Save muster/);
    expect(el.textContent).toMatch(/Take crew photo/);
    expect(el.textContent).not.toMatch(/Group photo/);
    expect(errors.filter((e) => !/not wrapped in act/.test(e))).toEqual([]);
  });

  it('Goals shows each goal with how the DPR answered it', async () => {
    const G = (await import('./Goals')).default;
    const el = await render(<G />);
    expect(el.textContent).toMatch(/Sprinkler Installation/);
    expect(el.textContent).toMatch(/target 40 NOS/);
    expect(el.textContent).toMatch(/Part done/);        // from the dpr_tasks answer
    expect(el.textContent).toMatch(/Ravi \(9 h\)/);     // planned crew and hours
    expect(el.textContent).toMatch(/set by Vikram/);
    expect(errors.filter((e) => !/not wrapped in act/.test(e))).toEqual([]);
  });

  it('Goals editor shows the crew chips, the day strip and the task picker', async () => {
    const G = (await import('./Goals')).default;
    const el = await render(<G />);
    const edit = el.querySelector('button[title="Edit goals"]');
    await act(async () => { edit.click(); await new Promise((r) => setTimeout(r, 30)); });
    expect(document.body.textContent).toMatch(/Standard day/);
    expect(document.body.textContent).toMatch(/2 tasks/);
    // Both goals' crews roll up into one per-worker view of the day.
    expect(document.body.textContent).toMatch(/The day, per worker — 2 on site/);
    const add = [...document.body.querySelectorAll('button')].find((b) => /Add tasks/.test(b.textContent));
    await act(async () => { add.click(); await new Promise((r) => setTimeout(r, 20)); });
    expect([...document.body.querySelectorAll('input')].some(
      (i) => /Search the task list/.test(i.placeholder)
    )).toBe(true);
    expect(document.body.textContent).toMatch(/Not on the list\?/);
    expect(document.body.textContent).toMatch(/Nothing picked yet/);
    expect(errors.filter((e) => !/not wrapped in act/.test(e))).toEqual([]);
  });

  it('DPR card reports the goal outcome, the reason and who did not work', async () => {
    const D_ = (await import('./DPR')).default;
    const el = await render(<D_ />);
    expect(el.textContent).toMatch(/1 of 1 goals met|0 of 1 goals met/);
    expect(el.textContent).toMatch(/Part done/);
    expect(el.textContent).toMatch(/28 of 40 NOS/);
    expect(el.textContent).toMatch(/Now: Risers done, heads pending/);
    expect(el.textContent).toMatch(/Why: Material short on site/);
    expect(el.textContent).toMatch(/Did not work on this: Sunil/);
    expect(errors.filter((e) => !/not wrapped in act/.test(e))).toEqual([]);
  });

  it('DPR raises a pending request from the goals, with no "add" click', async () => {
    const D_ = (await import('./DPR')).default;
    const el = await render(<D_ />);
    expect(el.textContent).toMatch(/AWAITING CONFIRMATION/);
    expect(el.textContent).toMatch(/1 waiting/);
    // gt1 was answered by the filed report; gt2 was added to the sheet after.
    expect(el.textContent).toMatch(/1 goal added after the report/);
    expect(el.textContent).toMatch(/Hydrostatic Pressure Testing/);
    expect(errors.filter((e) => !/not wrapped in act/.test(e))).toEqual([]);
  });

  it('a pending request is answered in place, and "Mark all done" clears it', async () => {
    const D_ = (await import('./DPR')).default;
    const el = await render(<D_ />);
    const answer = [...el.querySelectorAll('button')].find((b) => /Update report|Answer goals/.test(b.textContent));
    await act(async () => { answer.click(); await new Promise((r) => setTimeout(r, 50)); });
    // The form opens inside the card: no date or site to pick, detail tucked away.
    expect(el.textContent).toMatch(/Against the day’s goals/);
    expect(el.textContent).toMatch(/Weather, material, issues & photos/);
    expect(el.textContent).toMatch(/1 goal still to answer/);
    const all = [...el.querySelectorAll('button')].find((b) => b.textContent === 'Mark all done');
    await act(async () => { all.click(); await new Promise((r) => setTimeout(r, 20)); });
    expect(el.textContent).not.toMatch(/still to answer/);
    expect(errors.filter((e) => !/not wrapped in act/.test(e))).toEqual([]);
  });

  it('DPR form seeds today\'s goals and will not file until each is answered', async () => {
    const D_ = (await import('./DPR')).default;
    const el = await render(<D_ />);
    const add = [...el.querySelectorAll('button')].find((b) => b.textContent === 'Report without goals');
    await act(async () => { add.click(); await new Promise((r) => setTimeout(r, 50)); });
    // The goal sheet is only fetched once the form knows which site it is for.
    const site = [...document.body.querySelectorAll('select')].find((s) => /Hospital/.test(s.textContent));
    await act(async () => {
      site.value = 's1';
      site.dispatchEvent(new Event('change', { bubbles: true }));
      await new Promise((r) => setTimeout(r, 60));
    });
    expect(document.body.textContent).toMatch(/Against the day’s goals/);
    expect(document.body.textContent).toMatch(/Hydrostatic Pressure Testing/);
    expect(document.body.textContent).toMatch(/Pump room must close today/);
    expect(document.body.textContent).toMatch(/Unplanned work/);
    expect(document.body.textContent).toMatch(/2 goals still to answer/);
    const file = [...document.body.querySelectorAll('button')].find((b) => b.textContent === 'File report');
    await act(async () => { file.click(); await new Promise((r) => setTimeout(r, 20)); });
    expect(document.body.textContent).toMatch(/Answer every goal first/);
    expect(errors.filter((e) => !/not wrapped in act/.test(e))).toEqual([]);
  });

  it('Verify Attendance lists crew photos with the marked workers ticked', async () => {
    const V = (await import('./AttendanceVerify')).default;
    const el = await render(<V />);
    const tab = [...el.querySelectorAll('button')].find((b) => b.textContent === 'Crew photos');
    await act(async () => { tab.click(); await new Promise((r) => setTimeout(r, 50)); });
    expect(el.textContent).toMatch(/Taken in the app/);
    expect(el.textContent).toMatch(/Ravi/);
    expect(el.textContent).toMatch(/Approve all 1/);
    const ravi = [...el.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Ravi');
    await act(async () => { ravi.click(); });
    expect(el.textContent).toMatch(/Approve 0, mark 1 absent/);
    expect(errors.filter((e) => !/not wrapped in act/.test(e))).toEqual([]);
  });
});

describe('sign-in and company setup screens render', () => {
  it('Login (sign in, then register)', async () => {
    const Login = (await import('../pages/Login')).default;
    const el = await render(<Login />);
    expect(el.textContent).toMatch(/Company code/);
    expect(el.textContent).toMatch(/Register your company/);
    const register = [...el.querySelectorAll('button')].find((b) => /Register your company/.test(b.textContent));
    await act(async () => { register.click(); });
    expect(el.textContent).toMatch(/step 1 of 2/);
  });

  it('Create company, and the disabled / suspended screens', async () => {
    const { default: CreateCompany, Blocked } = await import('../pages/Onboarding');
    let el = await render(<CreateCompany />);
    expect(el.textContent).toMatch(/step 2 of 2/);
    act(() => root.unmount());
    el = await render(<Blocked reason="suspended" />);
    expect(el.textContent).toMatch(/suspended/);
  });

  it('Admin shows the company code staff sign in with', async () => {
    const Admin = (await import('./Admin')).default;
    const el = await render(<Admin />);
    expect(el.textContent).toMatch(/company code acme/i);
  });
});
