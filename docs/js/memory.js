// The same as firebase.js, but only in this page's memory. Used by ?demo: nothing is saved anywhere.
export function memory(start) {
  const data = new Map([...['settings', 'boxes', 'moves', 'rules'].map((c) => [c, new Map()]), ...Object.entries(start).map(([col, list]) => [col, new Map(list.map(({ id, ...d }) => [id, d]))])]);
  const watchers = [];
  const tell = (w) => w.cb({ docs: [...data.get(w.col)].map(([id, d]) => ({ id, data: { ...d } })), fromServer: true, pending: false });
  return {
    onUser: (cb) => cb({ email: 'demo' }),
    signIn: async () => {}, signOut: async () => {},
    watch(col, cb) { const w = { col, cb }; watchers.push(w); tell(w); return () => watchers.splice(watchers.indexOf(w), 1); },
    async write(ops) {
      for (const o of ops) {
        const col = data.get(o.col);
        if (o.do === 'delete') col.delete(o.id); else col.set(o.id, o.do === 'update' ? { ...col.get(o.id), ...o.data } : { ...o.data });
      }
      const touched = new Set(ops.map((o) => o.col));
      watchers.filter((w) => touched.has(w.col)).forEach(tell);
    },
  };
}
