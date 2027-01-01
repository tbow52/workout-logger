/**
 * A stand-in for the private page's services, for tests. It follows the documented rules that the
 * app depends on: update needs an existing document, merges nested objects and replaces arrays,
 * documents are capped at 256 KiB, snapshots are frozen, and unchanged documents keep their identity.
 */
export function makeFakeClaude({ docs = {}, answers, canEdit = true, latency = 0, images = 4 } = {}) {
  const store = new Map();
  const files = new Map();
  const listeners = new Set();
  const log = { sets: 0, updates: 0, samples: [], saved: [], biggest: 0, fail: null };
  const freeze = (x) => {
    if (x && typeof x === 'object') {
      Object.values(x).forEach(freeze);
      Object.freeze(x);
    }
    return x;
  };
  const wait = () => new Promise((r) => setTimeout(r, latency));
  const put = (path, body) => {
    const text = JSON.stringify(body);
    if (text.length > 262144) throw { code: 'invalid_argument', message: 'document over 256 KiB' };
    log.biggest = Math.max(log.biggest, text.length);
    const data = freeze(JSON.parse(text));
    const id = path.split('/').pop();
    store.set(path, { id, exists: true, data: () => data, metadata: { fromCache: false, hasPendingWrites: false } });
  };
  const plainObject = (x) => x && typeof x === 'object' && !Array.isArray(x);
  const merge = (a, b) => {
    const out = { ...a };
    for (const k in b) out[k] = plainObject(a?.[k]) && plainObject(b[k]) ? merge(a[k], b[k]) : b[k];
    return out;
  };
  for (const [p, d] of Object.entries(docs)) put(p, d);
  const tell = (collection) => {
    for (const l of listeners) if (l.path === collection) queueMicrotask(() => listeners.has(l) && l.send());
  };
  const guard = () => {
    if (log.fail) throw { code: log.fail, message: log.fail };
    if (!canEdit) throw { code: 'invalid_argument', message: 'not allowed' };
  };
  const db = {
    doc(path) {
      if (path.split('/').length % 2) throw new TypeError(`${path} is not a document path`);
      const collection = path.split('/').slice(0, -1).join('/');
      return {
        id: path.split('/').pop(), path,
        async get() {
          await wait();
          return store.get(path) ?? { id: path.split('/').pop(), exists: false, data: () => undefined, metadata: { fromCache: false, hasPendingWrites: false } };
        },
        async set(body) {
          await wait();
          guard();
          log.sets++;
          put(path, body);
          tell(collection);
        },
        async update(body) {
          await wait();
          guard();
          if (!store.has(path)) throw { code: 'invalid_argument', message: `${path} does not exist` };
          log.updates++;
          put(path, merge(store.get(path).data(), body));
          tell(collection);
        },
        async delete() {
          await wait();
          guard();
          store.delete(path);
          tell(collection);
        },
      };
    },
    collection(path) {
      if (path.split('/').length % 2 === 0) throw new TypeError(`${path} is not a collection path`);
      const read = () => [...store].filter(([p]) => p.split('/').slice(0, -1).join('/') === path).sort(([a], [b]) => (a < b ? -1 : 1)).map(([, s]) => s);
      return {
        path,
        onSnapshot(next) {
          const l = { path, send: () => next({ docs: read(), size: read().length, empty: !read().length, metadata: { fromCache: false, hasPendingWrites: false } }) };
          listeners.add(l);
          setTimeout(() => listeners.has(l) && l.send(), latency);
          return () => listeners.delete(l);
        },
      };
    },
  };
  const assets = canEdit ? {
    async upload(blob, options) {
      await wait();
      const type = options?.type ?? blob.type;
      if (!/^(image\/(png|jpeg|gif|webp|svg\+xml)|application\/(pdf|json)|text\/plain|text\/csv)$/.test(type)) throw { code: 'unsupported_type', message: `${type} is not accepted` };
      const id = Array.from({ length: 32 }, () => 'abcdefghijklmnopqrstuvwxyz234567'[Math.floor(Math.random() * 32)]).join('');
      files.set(id, blob);
      return { id, url: `/_blob/${id}`, sizeBytes: blob.size, contentType: type };
    },
    async delete(id) {
      return { deleted: files.delete(id) };
    },
    async list() {
      const bytes = [...files.values()].reduce((s, b) => s + b.size, 0);
      return { assets: [], usage: { files: files.size, bytes, maxFiles: 1000, maxBytes: 1 << 30 } };
    },
  } : null;
  const answer = async (input, options = {}) => {
    await wait();
    log.samples.push({ input, images: options.images ? [...options.images].length : 0 });
    if (options.signal?.aborted) throw { code: 'cancelled', message: 'cancelled' };
    const reply = answers ? await answers(input, options, log.samples.length) : { code: 'not_granted', message: 'not allowed' };
    if (reply && typeof reply === 'object' && 'code' in reply) throw reply;
    return reply;
  };
  const sample = Object.assign(async (input, options) => {
    const text = String(await answer(input, options));
    options?.onText?.({ text, delta: text });
    return { text, truncated: false, modelTierApplied: 'default' };
  }, {
    json: async (input, options) => {
      const reply = await answer(input, options);
      return typeof reply === 'string' ? JSON.parse(reply) : reply;
    },
    limits: async () => ({ maxPromptBytes: 262144, ...(images && { images: { maxCount: images, maxInputBytes: 20 << 20, mediaTypes: ['image/jpeg', 'image/png', 'image/webp', 'image/gif'] } }) }),
  });
  const downloads = {
    async save({ filename, data }) {
      if (!/\.(gif|png|jpe?g|webp|txt|json|md|csv|html|svg|pdf|zip)$/i.test(filename)) throw { code: 'rejected_extension', message: filename };
      log.saved.push({ filename, data });
      return { status: 'saved' };
    },
  };
  // The answer comes after the tree, as it does for real. Nothing is said about what a guest may write.
  const later = (x) => new Promise((r) => setTimeout(r, 250, x));
  const user = { isOwner: () => later(canEdit), canEdit: () => later(canEdit), can: () => later(canEdit || null) };
  const all = { db, assets, sample, downloads, user };
  return { claude: { use: async (name) => all[name] ?? null }, log, store, files, db };
}
