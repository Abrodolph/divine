/**
 * Read-only JSON backup of the linked Supabase project: every public table,
 * auth users/identities and storage metadata, one file per table, plus
 * _summary.json with row counts. Uses the Supabase CLI (`db query --remote
 * --read-only`), so it needs no Docker and no database password — just
 * `npx supabase login` and `npx supabase link` once.
 *
 *   node scripts/backup-json.mjs backups/2026-12-21-json
 *
 * Output contains personal data (Aadhaar, wages, password hashes): keep it in
 * backups/, which is gitignored. Photo files themselves are not downloaded.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import console from 'node:console';

const dir = process.argv[2];
if (!dir) {
  console.error('Usage: node scripts/backup-json.mjs <output-folder>');
  process.exit(1);
}
fs.mkdirSync(dir, { recursive: true });
const tmp = path.join(dir, '_query.sql');

function query(sql) {
  fs.writeFileSync(tmp, sql);
  const out = execFileSync('npx', ['supabase', 'db', 'query', '--remote', '--read-only', '--output-format', 'json', '-f', `"${tmp}"`], {
    encoding: 'utf8', maxBuffer: 512 * 1024 * 1024, stdio: ['ignore', 'pipe', 'inherit'], shell: true,
  });
  return JSON.parse(out).rows;
}

const tables = query(`select table_schema s, table_name t from information_schema.tables
  where table_type = 'BASE TABLE' and (table_schema = 'public'
    or (table_schema = 'auth' and table_name in ('users', 'identities'))
    or (table_schema = 'storage' and table_name in ('buckets', 'objects')))
  order by 1, 2`);
const counts = {};
for (const { s, t } of tables) {
  const data = query(`select coalesce(json_agg(x), '[]'::json) as data from "${s}"."${t}" x`)[0].data;
  fs.writeFileSync(path.join(dir, `${s}.${t}.json`), JSON.stringify(data, null, 2));
  counts[`${s}.${t}`] = data.length;
  console.log(`${s}.${t}: ${data.length}`);
}
fs.unlinkSync(tmp);
fs.writeFileSync(path.join(dir, '_summary.json'), JSON.stringify({ exported_at: new Date().toISOString(), counts }, null, 2));
console.log(`\n${tables.length} tables written to ${dir}`);
