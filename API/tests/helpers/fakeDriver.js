// A small in-memory stand-in for the MongoDB driver's Collection, plugged in underneath Mongoose.
// Mongoose still does all casting, validation, defaults, hooks and document logic; only the
// wire-level storage is faked. Query / update semantics come from `mingo`.
// Set MONGO_TEST_URI to run the same suite against a real MongoDB instead.
import mongoose from "mongoose";
import mingo from "mingo";
import updater from "mingo/updater";
const { Query } = mingo;
const updateObject = (obj, expr, arrayFilters) => updater.update(obj, expr, arrayFilters, undefined, { cloneMode: "none" });

const OID = /^oid:[0-9a-f]{24}$/;
const isOid = (v) => v && typeof v === "object" && v._bsontype === "ObjectId";

const norm = (v) => {
  if (isOid(v)) return `oid:${v.toHexString()}`;
  if (v instanceof Date || v instanceof RegExp || v === null || typeof v !== "object") return v;
  if (Array.isArray(v)) return Array.from(v, (x) => norm(x?.toObject ? x.toObject() : x)); // Mongoose arrays override map()
  if (typeof v.toObject === "function") v = v.toObject(); // cast subdocuments inside $push/$set
  const out = {};
  for (const [k, x] of Object.entries(v)) if (x !== undefined) out[k] = norm(x);
  return out;
};
const denorm = (v) => {
  if (typeof v === "string") return OID.test(v) ? new mongoose.Types.ObjectId(v.slice(4)) : v;
  if (v instanceof Date || v === null || typeof v !== "object") return v;
  if (Array.isArray(v)) return v.map(denorm);
  const out = {};
  for (const [k, x] of Object.entries(v)) out[k] = denorm(x);
  return out;
};
const clone = (d) => structuredClone(d);
const get = (o, path) => path.split(".").reduce((a, k) => (a == null ? undefined : a[k]), o);

const cmp = (a, b) => {
  if (a === b) return 0;
  if (a === undefined || a === null) return -1;
  if (b === undefined || b === null) return 1;
  const A = a instanceof Date ? a.getTime() : a;
  const B = b instanceof Date ? b.getTime() : b;
  return A < B ? -1 : A > B ? 1 : 0;
};

function dupError(idx, doc) {
  const e = new Error(`E11000 duplicate key error collection index: ${idx.name}`);
  e.name = "MongoServerError";
  e.code = 11000;
  e.keyPattern = Object.fromEntries(idx.fields.map((f) => [f, 1]));
  e.keyValue = Object.fromEntries(idx.fields.map((f) => [f, get(doc, f)]));
  return e;
}

export class FakeCollection {
  constructor(name) {
    this.name = name;
    this.docs = [];
    this.uniques = [];
  }
  clear() {
    this.docs = [];
  }

  _checkUnique(candidate, ignoreId) {
    for (const idx of this.uniques) {
      if (idx.partial && !new Query(idx.partial).test(candidate)) continue;
      const vals = idx.fields.map((f) => get(candidate, f));
      if (idx.fields.length === 1 && vals[0] === undefined && idx.sparse) continue;
      for (const d of this.docs) {
        if (ignoreId && d._id === ignoreId) continue;
        if (idx.partial && !new Query(idx.partial).test(d)) continue;
        if (idx.fields.every((f, i) => cmp(get(d, f), vals[i]) === 0)) throw dupError(idx, candidate);
      }
    }
  }

  _match(filter) {
    const q = new Query(norm(filter ?? {}));
    return this.docs.filter((d) => q.test(d));
  }
  _sorted(list, sort) {
    if (!sort) return list;
    const spec = Array.isArray(sort) ? sort : Object.entries(sort);
    return [...list].sort((a, b) => {
      for (const [f, dir] of spec) {
        const c = cmp(get(a, f), get(b, f));
        if (c) return c * (dir === -1 || dir === "desc" ? -1 : 1);
      }
      return 0;
    });
  }
  _project(doc, proj) {
    const d = clone(doc);
    if (!proj || !Object.keys(proj).length) return d;
    const entries = Object.entries(proj).filter(([k]) => k !== "_id");
    const include = entries.some(([, v]) => v === 1 || v === true);
    if (include) {
      const out = {};
      if (proj._id !== 0) out._id = d._id;
      for (const [k] of entries) if (get(d, k) !== undefined) out[k] = get(d, k);
      return out;
    }
    for (const [k] of entries) delete d[k];
    if (proj._id === 0) delete d._id;
    return d;
  }
  _apply(doc, update, isInsert) {
    const next = clone(doc);
    const u = norm(update);
    if (Object.keys(u).some((k) => k.startsWith("$"))) {
      const { $setOnInsert, ...rest } = u;
      if (Object.keys(rest).length) updateObject(next, rest, []);
      if (isInsert && $setOnInsert) updateObject(next, { $set: $setOnInsert }, []);
    } else {
      const id = next._id;
      for (const k of Object.keys(next)) delete next[k];
      Object.assign(next, u, { _id: id });
    }
    return next;
  }
  _upsertBase(filter) {
    const base = {};
    for (const [k, v] of Object.entries(norm(filter ?? {}))) {
      if (!k.startsWith("$") && (v === null || typeof v !== "object" || v instanceof Date)) base[k] = v;
    }
    if (!base._id) base._id = `oid:${new mongoose.Types.ObjectId().toHexString()}`;
    return base;
  }

  // ---- driver API used by Mongoose ----
  async insertOne(doc) {
    const d = norm(doc);
    if (!d._id) d._id = `oid:${new mongoose.Types.ObjectId().toHexString()}`;
    this._checkUnique(d);
    this.docs.push(d);
    return { acknowledged: true, insertedId: denorm(d._id) };
  }
  async insertMany(docs) {
    const ids = {};
    for (const [i, doc] of docs.entries()) ids[i] = (await this.insertOne(doc)).insertedId;
    return { acknowledged: true, insertedCount: docs.length, insertedIds: ids };
  }
  find(filter, options = {}) {
    const run = () => {
      let list = this._sorted(this._match(filter), options.sort);
      if (options.skip) list = list.slice(options.skip);
      if (options.limit) list = list.slice(0, options.limit);
      return list.map((d) => denorm(this._project(d, options.projection)));
    };
    return {
      toArray: async () => run(),
      close: async () => {},
      async *[Symbol.asyncIterator]() {
        for (const d of run()) yield d;
      },
    };
  }
  async findOne(filter, options = {}) {
    const [d] = this._sorted(this._match(filter), options.sort);
    return d ? denorm(this._project(d, options.projection)) : null;
  }
  async countDocuments(filter) {
    return this._match(filter).length;
  }
  async estimatedDocumentCount() {
    return this.docs.length;
  }
  async distinct(field, filter) {
    const set = new Set();
    for (const d of this._match(filter)) {
      const v = get(d, field);
      if (Array.isArray(v)) v.forEach((x) => set.add(x));
      else if (v !== undefined) set.add(v);
    }
    return [...set].map(denorm);
  }
  async _updateOne(filter, update, options = {}) {
    const [found] = this._sorted(this._match(filter), options.sort);
    let target = found;
    let upserted = false;
    if (!target) {
      if (!options.upsert) return { matched: 0, modified: 0 };
      target = this._upsertBase(filter);
      upserted = true;
    }
    const before = JSON.stringify(target);
    const next = this._apply(target, update, upserted);
    this._checkUnique(next, upserted ? null : target._id);
    if (upserted) this.docs.push(next);
    else this.docs[this.docs.indexOf(target)] = next;
    return { matched: upserted ? 0 : 1, modified: upserted || JSON.stringify(next) !== before ? 1 : 0, before: found, after: next, upsertedId: upserted ? next._id : undefined };
  }
  async updateOne(filter, update, options) {
    const r = await this._updateOne(filter, update, options);
    return {
      acknowledged: true,
      matchedCount: r.matched,
      modifiedCount: r.modified,
      upsertedCount: r.upsertedId ? 1 : 0,
      upsertedId: r.upsertedId ? denorm(r.upsertedId) : null,
    };
  }
  async updateMany(filter, update) {
    const targets = this._match(filter);
    let modified = 0;
    for (const t of targets) {
      const before = JSON.stringify(t);
      const next = this._apply(t, update, false);
      this._checkUnique(next, t._id);
      this.docs[this.docs.indexOf(t)] = next;
      if (JSON.stringify(next) !== before) modified++;
    }
    return { acknowledged: true, matchedCount: targets.length, modifiedCount: modified, upsertedCount: 0 };
  }
  async findOneAndUpdate(filter, update, options = {}) {
    const r = await this._updateOne(filter, update, options);
    const doc = r.matched === 0 && !r.upsertedId ? null : options.returnDocument === "after" || options.new ? r.after : r.before ?? null;
    const value = doc ? denorm(this._project(doc, options.projection)) : null;
    return options.includeResultMetadata ? { value, ok: 1, lastErrorObject: { updatedExisting: !!r.matched } } : value;
  }
  async findOneAndDelete(filter, options = {}) {
    const [d] = this._sorted(this._match(filter), options.sort);
    if (d) this.docs.splice(this.docs.indexOf(d), 1);
    const value = d ? denorm(d) : null;
    return options.includeResultMetadata ? { value, ok: 1 } : value;
  }
  async deleteOne(filter) {
    const [d] = this._match(filter);
    if (d) this.docs.splice(this.docs.indexOf(d), 1);
    return { acknowledged: true, deletedCount: d ? 1 : 0 };
  }
  async deleteMany(filter) {
    const hit = new Set(this._match(filter));
    const before = this.docs.length;
    this.docs = this.docs.filter((d) => !hit.has(d));
    return { acknowledged: true, deletedCount: before - this.docs.length };
  }
  async createIndex(fields, options = {}) {
    const names = Object.keys(fields);
    if (options.unique) {
      this.uniques.push({ name: options.name || names.join("_"), fields: names, partial: options.partialFilterExpression, sparse: !!options.sparse });
    }
    return options.name || names.join("_");
  }
}

const store = [];

/** Plug fake collections under every registered Mongoose model. */
export function installFakeDb() {
  mongoose.set("autoCreate", false);
  for (const model of Object.values(mongoose.models)) {
    const fake = new FakeCollection(model.collection.name);
    for (const [fields, opts] of model.schema.indexes()) if (opts?.unique) fake.createIndex(fields, opts);
    model.collection.collection = fake;
    model.collection.buffer = false;
    store.push(fake);
  }
}
export const resetFakeDb = () => store.forEach((c) => c.clear());
