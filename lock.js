'use strict';
// The front door. The trip content is stored encrypted; the group password opens it.
// The group's edits live, also encrypted, in trip.txt (or trip-<plan>.txt) on the trip-data branch of the repository.
{
const $ = s => document.querySelector(s), {subtle} = crypto, API = 'https://api.github.com/repos/', BRANCH = 'trip-data';
// Each plan has its own page, locked content, road network and saved edits. All share one password and one GitHub key.
const root = new URL('.', document.currentScript.src).href, plan = document.documentElement.dataset.plan || '', sfx = plan && '-' + plan, FILE = `trip${sfx}.txt`;
const mem = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch {} } };
const b64 = b => { let s = ''; for (const x of new Uint8Array(b)) s += String.fromCharCode(x); return btoa(s); };
const un = s => Uint8Array.from(atob(s.replace(/\s/g, '')), c => c.charCodeAt(0));
const T = new TextEncoder(), U = new TextDecoder(), rnd = n => crypto.getRandomValues(new Uint8Array(n));
const aes = raw => subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
const enc = async (k, b) => { const iv = rnd(12), c = new Uint8Array(await subtle.encrypt({name:'AES-GCM', iv}, k, b)), o = new Uint8Array(12 + c.length); o.set(iv); o.set(c, 12); return b64(o); };
const dec = async (k, s) => { const b = un(s); return new Uint8Array(await subtle.decrypt({name:'AES-GCM', iv:b.slice(0, 12)}, k, b.slice(12))); };
const wrap = async (pass, salt, n) => subtle.deriveKey({name:'PBKDF2', hash:'SHA-256', salt, iterations:n}, await subtle.importKey('raw', T.encode(pass.normalize('NFKC').trim()), 'PBKDF2', false, ['deriveKey']), {name:'AES-GCM', length:256}, false, ['encrypt', 'decrypt']);
const inflate = b => new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).json();

let lock = null, raw = null, key = null, token = null;
const newest = l => { const m = JSON.parse(mem.get('xj-lock') || 'null'); return !l || (m && m.rev > l.rev && m.repo === l.repo) ? m : l; }; // GitHub Pages takes a minute to serve a new lock file
const getLock = async () => { let l = null; try { const r = await fetch(root + 'lock.json', {cache:'no-cache'}); if (r.ok) l = await r.json(); } catch {} return newest(l); };
const readToken = async () => { token = lock.sync ? U.decode(await dec(key, lock.sync)) : null; };
const err = (code, m) => Object.assign(new Error(m || code), {code});
const api = async (path, o = {}, t = token) => {
  let r; try { r = await fetch(API + lock.repo + path, {method:o.method, cache:'no-store', headers:{Authorization:'Bearer ' + t, Accept:'application/vnd.github+json', ...(o.etag ? {'If-None-Match':o.etag} : {}), ...(o.body ? {'Content-Type':'application/json'} : {})}, body:o.body && JSON.stringify(o.body), signal:AbortSignal.timeout?.(20000)}); } catch { throw err('offline'); }
  if (r.status === 304) return {same:true};
  if (r.ok) return {etag:r.headers.get('etag'), ...await r.json()};
  const m = (await r.json().catch(() => ({}))).message || '';
  throw err(r.status === 401 ? 'key' : r.status === 429 || (r.status === 403 && /rate limit/i.test(m)) ? 'busy' : r.status === 403 ? 'denied' : r.status === 409 || (r.status === 422 && /sha|exist/i.test(m)) ? 'clash' : r.status === 404 ? 'none' : 'server', m);
};
const trip = `/contents/${FILE}`;
const VAULT = window.VAULT = {
  root, sfx /* VAULT.sfx */, get on() { return !!token; }, get repo() { return lock.repo; },
  // A friend may have unlocked before syncing was turned on, or the key may have been replaced since.
  async refresh() { const l = await getLock(); if (l && l.rev > lock.rev) { const was = lock; lock = l; try { await readToken(); mem.set('xj-lock', JSON.stringify(l)); } catch { lock = was; } } return !!token; },
  async pull(etag, fresh) { let r; try { r = await api(`${trip}?ref=${BRANCH}`, {etag}); } catch (e) { if (e.code === 'none' && fresh) return {data:{}, sha:null}; throw e; } return r.same ? r : {etag:r.etag, sha:r.sha, data:JSON.parse(U.decode(await dec(key, U.decode(un(r.content)))))}; },
  async push(data, sha) { const r = await api(trip, {method:'PUT', body:{message:'Update the trip', branch:BRANCH, content:b64(T.encode(await enc(key, T.encode(JSON.stringify(data))))), ...(sha ? {sha} : {})}}); return r.content.sha; },
  // Checks a GitHub key, prepares the storage branch, then saves the key (encrypted) and any new password in lock.json.
  async setup(t, pass, data) {
    if (t) {
      if (!/^github_pat_\w{20,}$/.test(t)) throw err('wrongkind');
      let own = []; try { const r = await fetch('https://api.github.com/user/repos?visibility=private&per_page=5', {cache:'no-store', headers:{Authorization:'Bearer ' + t}}); if (r.ok) own = await r.json(); } catch {}
      own = own.filter(r => r.full_name.toLowerCase() !== lock.repo.toLowerCase()); if (own.length) throw err('toowide', own[0].full_name);
      let old = null; try { old = await api(`${trip}?ref=${BRANCH}`, {}, t); } catch (e) { if (e.code !== 'none') throw e; }
      let mine = false; if (old) try { await dec(key, U.decode(un(old.content))); mine = true; } catch {}
      if (!mine) {
        const body = await enc(key, T.encode(JSON.stringify(data)));
        if (old) await api(trip, {method:'PUT', body:{message:'Start the trip again', branch:BRANCH, content:b64(T.encode(body)), sha:old.sha}}, t);
        else try { await api(trip, {method:'PUT', body:{message:'Start the shared trip', branch:BRANCH, content:b64(T.encode(body))}}, t); } catch (e) { // no such branch yet
          if (e.code !== 'none') throw e;
          const tree = await api('/git/trees', {method:'POST', body:{tree:[{path:FILE, mode:'100644', type:'blob', content:body}]}}, t);
          const c = await api('/git/commits', {method:'POST', body:{message:'Start the shared trip', tree:tree.sha, parents:[]}}, t);
          await api('/git/refs', {method:'POST', body:{ref:'refs/heads/' + BRANCH, sha:c.sha}}, t);
        }
      }
    }
    const use = t || token, cur = await api('/contents/lock.json', {}, use), l = JSON.parse(U.decode(un(cur.content)));
    if (l.id !== lock.id) throw err('relocked');
    l.rev++; if (t) l.sync = await enc(key, T.encode(t));
    if (pass) { const salt = rnd(16); l.n = 600000; l.salt = b64(salt); l.key = await enc(await wrap(pass, salt, l.n), raw); }
    await api('/contents/lock.json', {method:'PUT', body:{message:t ? 'Turn on syncing' : 'Change the group password', branch:'main', content:b64(T.encode(JSON.stringify(l, null, 1) + '\n')), sha:cur.sha}}, use);
    lock = l; mem.set('xj-lock', JSON.stringify(l)); await readToken();
  },
  forget() { try { for (const k of Object.keys(localStorage)) if (k.startsWith('xj-')) mem.set(k, null); } catch {} location.href = location.pathname; }
};

const content = async k => inflate(await dec(k, await (await fetch(`${root}data/locked${sfx}.txt`, {cache:'no-cache'})).text()));
const start = async c => {
  Object.assign(window, c); try { await readToken(); } catch { token = null; }
  mem.set('xj-key', b64(raw)); mem.set('xj-lock', JSON.stringify(lock));
  $('#gate').remove(); document.body.classList.remove('locked');
  await window.FRESH; // set by fresh.js on pages other than the first plan
  const s = document.createElement('script'); s.src = root + 'app.js'; document.body.append(s);
};
const say = t => { const e = $('#g-err'); e.textContent = t; e.hidden = !t; };
const ask = () => {
  $('#gate').hidden = false; $('#g-pass').focus();
  $('#gate form').addEventListener('submit', async e => {
    e.preventDefault(); const p = $('#g-pass').value, b = $('#gate button'); if (!p.trim()) return say('Enter the group password.');
    b.disabled = true; b.textContent = 'Opening'; say('');
    const fail = m => { b.disabled = false; b.textContent = 'Open the trip'; say(m); $('#g-pass').select(); };
    lock = await getLock(); if (!lock) return fail('The site could not be reached. Check your connection and try again.');
    try { raw = await dec(await wrap(p, un(lock.salt), lock.n), lock.key); } catch { return fail('That password does not open this trip. Check it and try again.'); }
    try { key = await aes(raw); const c = await content(key); await start(c); } catch { fail('The trip could not be loaded. Check your connection and try again.'); }
  });
};
(async () => {
  if (!subtle || !window.DecompressionStream) { $('#gate').hidden = false; $('#gate form').hidden = true; $('#g-old').hidden = false; return; }
  const saved = mem.get('xj-key');
  if (saved) try { raw = un(saved); key = await aes(raw); lock = await getLock(); const c = await content(key); return await start(c); } catch { raw = key = null; }
  ask();
})();
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register(root + 'sw.js').catch(() => {});
}
