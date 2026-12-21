/**
 * Staff logins made in Admin Control have no real email: they sign in with
 * company code + username, which maps to username@<code>.<LOGIN_DOMAIN>
 * behind the scenes (nothing is ever mailed there). Must match LOGIN_DOMAIN
 * in supabase/functions/admin-users/index.ts.
 */
export const LOGIN_DOMAIN = 'gridwatch.local';

export const normCode = (code) => (code ?? '').trim().toLowerCase();
export const normUsername = (u) => (u ?? '').trim().toLowerCase();

export const loginEmail = (code, username) =>
  `${normUsername(username)}@${normCode(code)}.${LOGIN_DOMAIN}`;

/** Remembered on the device so staff type the company code only once. */
const CODE_KEY = 'gw.companyCode';
export const rememberedCode = () => {
  try { return localStorage.getItem(CODE_KEY) || ''; } catch { return ''; }
};
export const rememberCode = (code) => {
  try { localStorage.setItem(CODE_KEY, normCode(code)); } catch { /* private mode */ }
};
