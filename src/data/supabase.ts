const KASIR_BRIDGE_URL =
  import.meta.env.VITE_KASIR_BRIDGE_URL || 'https://ayamgoreng.donattour.com/api/kasir-bridge/query.php';
const KASIR_BRIDGE_SECRET =
  import.meta.env.VITE_KASIR_BRIDGE_SECRET || 'donattour-kasir-2026-rahasia';

async function bridgeQuery(
  sql: string,
  params: unknown[] = [],
  mode: 'select' | 'execute' = 'select',
): Promise<{ data: any; error: any }> {
  try {
    const res = await fetch(KASIR_BRIDGE_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${KASIR_BRIDGE_SECRET}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({ sql, params, mode }),
    });
    const json = await res.json().catch(() => null);
    if (!res.ok || !json?.ok) {
      return {
        data: null,
        error: { message: json?.message || `HTTP ${res.status}`, code: String(res.status) },
      };
    }
    return { data: mode === 'select' ? json.rows || [] : json, error: null };
  } catch (err: any) {
    return { data: null, error: { message: err?.message || 'Network error' } };
  }
}

function serializeVal(v: unknown): unknown {
  if (v === undefined) return null;
  if (typeof v === 'boolean') return v ? 1 : 0;
  if (v !== null && typeof v === 'object') return JSON.stringify(v);
  return v;
}

function createTableBuilder(table: string) {
  let op: 'select' | 'insert' | 'upsert' | 'update' | 'delete' = 'select';
  let selectCols = '*';
  let payload: any = null;
  const wheres: Array<{ sql: string; params: unknown[] }> = [];
  const orders: string[] = [];
  let limitVal: number | null = null;
  let singleMode: 'none' | 'single' | 'maybe' = 'none';

  const execute = async (): Promise<{ data: any; error: any }> => {
    const whereSql = wheres.length > 0 ? ` WHERE ${wheres.map((w) => w.sql).join(' AND ')}` : '';
    const whereParams = wheres.flatMap((w) => w.params);

    if (op === 'select') {
      const cols = selectCols.trim() === '*' ? '*' : selectCols;
      const orderSql = orders.length > 0 ? ` ORDER BY ${orders.join(', ')}` : '';
      const limitSql = limitVal !== null ? ` LIMIT ${limitVal}` : '';
      const sql = `SELECT ${cols} FROM \`${table}\`${whereSql}${orderSql}${limitSql}`;
      const res = await bridgeQuery(sql, whereParams, 'select');
      if (res.error) return res;
      const rows = Array.isArray(res.data) ? res.data : [];
      if (singleMode === 'maybe') return { data: rows[0] ?? null, error: null };
      if (singleMode === 'single') {
        if (rows.length === 0) return { data: null, error: { message: 'Row not found' } };
        return { data: rows[0], error: null };
      }
      return { data: rows, error: null };
    }

    if (op === 'delete') {
      const sql = `DELETE FROM \`${table}\`${whereSql}`;
      return bridgeQuery(sql, whereParams, 'execute');
    }

    if (op === 'update') {
      const keys = Object.keys(payload || {});
      if (keys.length === 0) return { data: [], error: null };
      const setSql = keys.map((k) => `\`${k}\` = ?`).join(', ');
      const setParams = keys.map((k) => serializeVal(payload[k]));
      const sql = `UPDATE \`${table}\` SET ${setSql}${whereSql}`;
      return bridgeQuery(sql, [...setParams, ...whereParams], 'execute');
    }

    // insert / upsert
    const rows = Array.isArray(payload) ? payload : [payload];
    for (const row of rows) {
      if (!row || typeof row !== 'object') continue;
      const keys = Object.keys(row);
      if (keys.length === 0) continue;
      const colList = keys.map((k) => `\`${k}\``).join(', ');
      const placeholders = keys.map(() => '?').join(', ');
      const vals = keys.map((k) => serializeVal(row[k]));
      const updateList = keys
        .filter((k) => k !== 'id')
        .map((k) => `\`${k}\` = VALUES(\`${k}\`)`)
        .join(', ');
      const sql =
        op === 'upsert' && updateList
          ? `INSERT INTO \`${table}\` (${colList}) VALUES (${placeholders}) ON DUPLICATE KEY UPDATE ${updateList}`
          : `INSERT IGNORE INTO \`${table}\` (${colList}) VALUES (${placeholders})`;
      const res = await bridgeQuery(sql, vals, 'execute');
      if (res.error) return res;
    }
    return { data: rows, error: null };
  };

  const builder: any = {
    select(cols = '*') {
      if (op === 'select') selectCols = cols;
      return builder;
    },
    insert(data: any) {
      op = 'insert';
      payload = data;
      return builder;
    },
    upsert(data: any) {
      op = 'upsert';
      payload = data;
      return builder;
    },
    update(data: any) {
      op = 'update';
      payload = data;
      return builder;
    },
    delete() {
      op = 'delete';
      return builder;
    },
    eq(col: string, val: unknown) {
      wheres.push({ sql: `\`${col}\` = ?`, params: [serializeVal(val)] });
      return builder;
    },
    in(col: string, vals: unknown[]) {
      if (!Array.isArray(vals) || vals.length === 0) {
        wheres.push({ sql: '1 = 0', params: [] });
      } else {
        wheres.push({
          sql: `\`${col}\` IN (${vals.map(() => '?').join(', ')})`,
          params: vals.map(serializeVal),
        });
      }
      return builder;
    },
    gte(col: string, val: unknown) {
      wheres.push({ sql: `\`${col}\` >= ?`, params: [serializeVal(val)] });
      return builder;
    },
    lte(col: string, val: unknown) {
      wheres.push({ sql: `\`${col}\` <= ?`, params: [serializeVal(val)] });
      return builder;
    },
    order(col: string, opts?: { ascending?: boolean }) {
      orders.push(`\`${col}\` ${opts?.ascending === false ? 'DESC' : 'ASC'}`);
      return builder;
    },
    limit(n: number) {
      limitVal = n;
      return builder;
    },
    single() {
      singleMode = 'single';
      return builder;
    },
    maybeSingle() {
      singleMode = 'maybe';
      return builder;
    },
    then(resolve: any, reject: any) {
      return execute().then(resolve, reject);
    },
  };

  return builder;
}

const kasirBridgeClient: any = {
  from(table: string) {
    return createTableBuilder(table);
  },
  async rpc(fn: string, args: Record<string, any>) {
    if (fn === 'batalkan_pesanan') {
      return bridgeQuery(
        "UPDATE `pesanan` SET `status` = 'batal', `alasan_batal` = ? WHERE `id` = ?",
        [args?.p_alasan || null, args?.p_id],
        'execute',
      );
    }
    return { data: null, error: { message: `RPC ${fn} tidak didukung` } };
  },
  channel() {
    const ch: any = {
      on() {
        return ch;
      },
      subscribe() {
        return ch;
      },
    };
    return ch;
  },
  async removeChannel() {},
};

/**
 * Mengembalikan client MariaDB Bridge (donattou_ayam) untuk database Kasir Mitarasa
 */
export async function getSupabase(): Promise<any> {
  return kasirBridgeClient;
}
