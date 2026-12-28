// Lets the page run outside Claude: records come from tree-data.js, and edits are kept in this browser only.
(() => {
  const KEY = 'family-tree-edits', subs = {};
  const mine = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
  const docs = c => Object.entries(c === 'archive' ? window.TREE : mine()[c] || {}).map(([id, v]) => ({ id, data: () => v }));
  const send = c => (subs[c] || []).forEach(f => { const d = docs(c); f({ docs: d, empty: !d.length, metadata: { fromCache: false } }); });
  const put = async (path, v) => { const [c, id] = path.split('/'), all = mine(); all[c] ??= {}; if (v) all[c][id] = v; else delete all[c][id]; localStorage.setItem(KEY, JSON.stringify(all)); send(c); };
  const db = {
    collection: c => ({ limit: () => ({ onSnapshot: f => { (subs[c] ??= []).push(f); setTimeout(() => send(c)); } }) }),
    doc: path => ({ set: v => put(path, v), delete: () => put(path, null) })
  };
  const downloads = { save: async ({ filename, data }) => { const a = document.createElement('a'); a.href = URL.createObjectURL(data instanceof Blob ? data : new Blob([data], { type: 'text/plain' })); a.download = filename; a.click(); } };
  window.claude = { use: async n => ({ db, downloads })[n] ?? null };
})();
