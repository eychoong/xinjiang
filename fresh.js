'use strict';
// A phone that saved the site before this plan existed still holds older scripts that only know the first plan.
// Swap those for the current ones and reload, instead of showing an error. lock.js waits for this before it starts the app.
window.FRESH = (async () => {
  const at = f => new URL(`../${f}`, location.href.replace(/[?#].*$/, '')).href;
  const text = async (f, o) => { const r = await fetch(at(f), o); return r.ok ? r.text() : ''; };
  const old = async o => { for (const f of ['lock.js', 'app.js']) if (!(await text(f, o)).includes('VAULT.sfx')) return true; return false; };
  try {
    if (!await old()) return;
    for (const k of await caches.keys()) { const c = await caches.open(k); for (const f of ['lock.js', 'app.js']) await c.delete(at(f)); }
    if (await old({cache:'reload'})) return; // no signal: leave the page as it is
    location.reload(); await new Promise(() => {});
  } catch {}
})();
