// One small database interface for the server code, so the same functions run on
// Neon (Cloudflare Worker), node-postgres (CI) and PGlite (unit tests, in memory).
//   db.query(sql, params) -> rows
//   db.tx(async (t) => ...) -> runs in one transaction; t has the same query()

const rowsOf = (r) => r.rows;

/** Any pg-compatible pool: `pg.Pool` or `@neondatabase/serverless` Pool. */
export function fromPool(pool) {
  return {
    query: (sql, params) => pool.query(sql, params).then(rowsOf),
    async tx(fn) {
      const c = await pool.connect();
      try {
        await c.query('BEGIN');
        const out = await fn({ query: (sql, params) => c.query(sql, params).then(rowsOf) });
        await c.query('COMMIT');
        return out;
      } catch (e) {
        await c.query('ROLLBACK').catch(() => {});
        throw e;
      } finally {
        c.release();
      }
    },
  };
}

/** An in-memory PGlite database (tests). */
export function fromPglite(pg) {
  return {
    query: (sql, params) => pg.query(sql, params).then(rowsOf),
    tx: (fn) => pg.transaction((t) => fn({ query: (sql, params) => t.query(sql, params).then(rowsOf) })),
  };
}

/** An error the API turns into a 4xx with a stable code the pages can explain. */
export class ClubError extends Error {
  constructor(code, status = 400) {
    super(code);
    this.code = code;
    this.status = status;
  }
}

export const one = (rows) => rows[0] || null;
export const num = (v) => (v == null ? v : Number(v));
