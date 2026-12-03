/**
 * A small in-memory stand-in for the Prisma calls the social layer makes
 * (docs §189), so its tests hold real rows: what was written is what is
 * read back, filtered by the same `where` the service sends. It knows the
 * operators the service uses — equality, null, `in`, `not`, `gt`/`gte`/
 * `lte`, `AND`/`OR`, a JSON `path`/`equals` — and nothing more.
 */
/* eslint-disable @typescript-eslint/no-explicit-any */

type Row = Record<string, any>;

function cmp(a: any, b: any): number {
  const x = a instanceof Date ? a.getTime() : a;
  const y = b instanceof Date ? b.getTime() : b;
  return x < y ? -1 : x > y ? 1 : 0;
}

export function matches(row: Row, where: any): boolean {
  if (!where) return true;
  return Object.entries(where).every(([key, value]) => {
    if (key === 'AND') return (value as any[]).every((w) => matches(row, w));
    if (key === 'OR') return (value as any[]).some((w) => matches(row, w));
    const field = row[key];
    if (value === null) return field === null || field === undefined;
    if (value instanceof Date) return cmp(field, value) === 0;
    if (value && typeof value === 'object') {
      const v = value as Record<string, any>;
      if ('path' in v) return (field ?? {})[v.path[0]] === v.equals;
      if ('in' in v) return v.in.includes(field);
      if ('not' in v) return v.not === null ? field !== null && field !== undefined : field !== v.not;
      if ('gt' in v || 'gte' in v || 'lte' in v || 'lt' in v) {
        if (field === null || field === undefined) return false;
        if ('gt' in v && !(cmp(field, v.gt) > 0)) return false;
        if ('gte' in v && !(cmp(field, v.gte) >= 0)) return false;
        if ('lt' in v && !(cmp(field, v.lt) < 0)) return false;
        if ('lte' in v && !(cmp(field, v.lte) <= 0)) return false;
        return true;
      }
      return matches(field ?? {}, v);
    }
    return field === value;
  });
}

/** `{ kind_subjectId_userId: { … } }` and `{ postId_userId: { … } }` read as plain fields. */
function flatWhere(where: any): any {
  if (!where) return where;
  const out: Row = {};
  for (const [k, v] of Object.entries(where)) {
    if (k.includes('_') && v && typeof v === 'object' && !Array.isArray(v) && !(v instanceof Date) && !('in' in (v as object))) Object.assign(out, v);
    else out[k] = v;
  }
  return out;
}

let seq = 0;
const nextId = (prefix: string) => `${prefix}-${++seq}`;

function applyData(row: Row, data: Row) {
  for (const [k, v] of Object.entries(data)) {
    if (v && typeof v === 'object' && !(v instanceof Date) && !Array.isArray(v) && ('increment' in v || 'decrement' in v)) {
      row[k] = (row[k] ?? 0) + ((v as any).increment ?? 0) - ((v as any).decrement ?? 0);
    } else {
      row[k] = v;
    }
  }
  if ('updatedAt' in row) row.updatedAt = new Date();
}

function sortRows(rows: Row[], orderBy: any): Row[] {
  const orders = Array.isArray(orderBy) ? orderBy : orderBy ? [orderBy] : [];
  return [...rows].sort((a, b) => {
    for (const o of orders) {
      const [k, dir] = Object.entries(o)[0] as [string, string];
      const c = cmp(a[k], b[k]);
      if (c) return dir === 'desc' ? -c : c;
    }
    return 0;
  });
}

export type Joins = Record<string, (row: Row, include: any) => any>;

export function table(rows: Row[], prefix: string, joins: Joins = {}) {
  const shape = (row: Row, args: any) => {
    const out = { ...row };
    const inc = args?.include ?? args?.select;
    if (inc) for (const [k, v] of Object.entries(inc)) if (joins[k] && v) out[k] = joins[k](row, v);
    return out;
  };
  return {
    rows,
    findMany: async (args: any = {}) => {
      let found = rows.filter((r) => matches(r, args.where));
      found = sortRows(found, args.orderBy);
      if (args.skip) found = found.slice(args.skip);
      if (args.take !== undefined) found = found.slice(0, args.take);
      return found.map((r) => shape(r, args));
    },
    findFirst: async (args: any = {}) => {
      const found = sortRows(rows.filter((r) => matches(r, args.where)), args.orderBy)[0];
      return found ? shape(found, args) : null;
    },
    findUnique: async (args: any) => {
      const found = rows.find((r) => matches(r, flatWhere(args.where)));
      return found ? shape(found, args) : null;
    },
    create: async (args: any) => {
      const row: Row = { id: nextId(prefix), createdAt: new Date(), updatedAt: new Date(), ...args.data };
      rows.push(row);
      return shape(row, args);
    },
    update: async (args: any) => {
      const row = rows.find((r) => matches(r, flatWhere(args.where)));
      if (!row) throw new Error(`${prefix}: no row to update`);
      applyData(row, args.data);
      return shape(row, args);
    },
    upsert: async (args: any) => {
      const row = rows.find((r) => matches(r, flatWhere(args.where)));
      if (row) { applyData(row, args.update); return shape(row, args); }
      const created: Row = { id: nextId(prefix), createdAt: new Date(), ...args.create };
      rows.push(created);
      return shape(created, args);
    },
    delete: async (args: any) => {
      const i = rows.findIndex((r) => matches(r, flatWhere(args.where)));
      if (i < 0) throw new Error(`${prefix}: no row to delete`);
      return rows.splice(i, 1)[0];
    },
    deleteMany: async (args: any = {}) => {
      const gone = rows.filter((r) => matches(r, args.where));
      for (const g of gone) rows.splice(rows.indexOf(g), 1);
      return { count: gone.length };
    },
    count: async (args: any = {}) => rows.filter((r) => matches(r, args.where)).length,
    groupBy: async (args: any) => {
      const by = args.by[0] as string;
      const groups = new Map<any, number>();
      for (const r of rows.filter((x) => matches(x, args.where))) groups.set(r[by], (groups.get(r[by]) ?? 0) + 1);
      return [...groups.entries()].map(([k, n]) => ({ [by]: k, _count: { _all: n } }));
    },
  };
}

/** A person as the service selects them, from the fake's profiles. */
export function personJoin(people: Record<string, { name: string; role?: string }>, key: string) {
  return (row: Row) => {
    const id = row[key];
    const p = people[id];
    return { id, role: p?.role ?? 'founder', profile: p ? { displayName: p.name, avatarUrl: null, headline: null } : null };
  };
}
