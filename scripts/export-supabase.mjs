import fs from 'node:fs';

const BASE = 'https://dkkgncgioenbrkzqqekn.supabase.co/rest/v1';
const KEY = 'sb_publishable_dBGwaMxyCffekjt6YDVJww_pQApMkMK';
const headers = { apikey: KEY, Authorization: 'Bearer ' + KEY };

async function fetchAll(table) {
  const all = [];
  let offset = 0;
  while (true) {
    const res = await fetch(`${BASE}/${table}?select=*&limit=1000&offset=${offset}`, { headers });
    if (!res.ok) {
      console.log('Skip/err', table, res.status);
      break;
    }
    const rows = await res.json();
    if (!Array.isArray(rows) || rows.length === 0) break;
    all.push(...rows);
    if (rows.length < 1000) break;
    offset += 1000;
  }
  console.log(`${table}: ${all.length} rows`);
  return all;
}

function esc(v) {
  if (v === null || v === undefined) return 'NULL';
  if (typeof v === 'boolean') return v ? '1' : '0';
  if (typeof v === 'number') return String(v);
  if (typeof v === 'object') v = JSON.stringify(v);
  return "'" + String(v).replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/\n/g, '\\n').replace(/\r/g, '\\r') + "'";
}

function inferColType(key, rows) {
  if (key === 'id') return 'VARCHAR(64) PRIMARY KEY';
  for (const r of rows) {
    const v = r[key];
    if (v === null || v === undefined) continue;
    if (typeof v === 'boolean') return 'TINYINT(1) NULL';
    if (typeof v === 'number') return Number.isInteger(v) ? 'INT NULL' : 'DOUBLE NULL';
    if (typeof v === 'string' && v.length > 250) return 'LONGTEXT NULL';
  }
  return 'TEXT NULL';
}

let out = 'SET NAMES utf8mb4;\nSET FOREIGN_KEY_CHECKS = 0;\n\n';

for (const t of ['outlet', 'produk', 'uang_awal', 'pengeluaran', 'pesanan', 'item_pesanan']) {
  const rows = await fetchAll(t);
  if (rows.length === 0) {
    out += `CREATE TABLE IF NOT EXISTS \`${t}\` (\`id\` VARCHAR(64) PRIMARY KEY) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;\n\n`;
    continue;
  }

  // Kumpulkan semua kolom unik dari seluruh baris
  const colSet = new Set();
  for (const r of rows) {
    for (const k of Object.keys(r)) colSet.add(k);
  }
  const cols = Array.from(colSet);

  out += `DROP TABLE IF EXISTS \`${t}\`;\n`;
  out += `CREATE TABLE \`${t}\` (\n`;
  out += cols.map((c) => `  \`${c}\` ${inferColType(c, rows)}`).join(',\n');
  out += `\n) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;\n\n`;

  for (const r of rows) {
    const colList = Object.keys(r).map((k) => '`' + k + '`').join(', ');
    const valList = Object.values(r).map(esc).join(', ');
    out += `INSERT IGNORE INTO \`${t}\` (${colList}) VALUES (${valList});\n`;
  }
  out += '\n';
}

out += 'SET FOREIGN_KEY_CHECKS = 1;\n';
fs.writeFileSync('kasir_migrasi.sql', out, 'utf8');
console.log(`Saved kasir_migrasi.sql (${Math.round(out.length / 1024)} KB)`);
