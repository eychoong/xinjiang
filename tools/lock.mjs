// Opens and closes the locked trip content (data/locked*.txt), so it can be edited on a computer.
//   TRIP_PASSWORD='...' node tools/lock.mjs open    writes private/content*.json (never committed)
//   TRIP_PASSWORD='...' node tools/lock.mjs close   locks private/content*.json again with the same key
//   TRIP_PASSWORD='...' node tools/lock.mjs new     makes a new key and password; syncing must then be turned on again
import {readFileSync, writeFileSync, mkdirSync, readdirSync} from 'node:fs';
import {deflateRawSync, inflateRawSync} from 'node:zlib';
const root = new URL('../', import.meta.url), at = p => new URL(p, root), {subtle} = crypto, cmd = process.argv[2], pass = process.env.TRIP_PASSWORD;
if (!['open', 'close', 'new'].includes(cmd) || !pass) { console.error("Usage: TRIP_PASSWORD='...' node tools/lock.mjs open|close|new"); process.exit(1); }
const b64 = b => Buffer.from(b).toString('base64'), un = s => new Uint8Array(Buffer.from(s, 'base64'));
const aes = raw => subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
const enc = async (k, b) => { const iv = crypto.getRandomValues(new Uint8Array(12)); return b64(Buffer.concat([iv, Buffer.from(await subtle.encrypt({name:'AES-GCM', iv}, k, b))])); };
const dec = async (k, s) => { const b = un(s); return new Uint8Array(await subtle.decrypt({name:'AES-GCM', iv:b.slice(0, 12)}, k, b.slice(12))); };
const wrap = async (salt, n) => subtle.deriveKey({name:'PBKDF2', hash:'SHA-256', salt, iterations:n}, await subtle.importKey('raw', new TextEncoder().encode(pass.normalize('NFKC').trim()), 'PBKDF2', false, ['deriveKey']), {name:'AES-GCM', length:256}, false, ['encrypt', 'decrypt']);
let lock, raw;
if (cmd === 'new') {
  let old = {}; try { old = JSON.parse(readFileSync(at('lock.json'), 'utf8')); } catch {}
  const salt = crypto.getRandomValues(new Uint8Array(16)), n = 600000; raw = crypto.getRandomValues(new Uint8Array(32));
  lock = {rev:(old.rev || 0) + 1, id:Buffer.from(await subtle.digest('SHA-256', raw)).toString('hex').slice(0, 16), repo:old.repo || 'eychoong/xinjiang', n, salt:b64(salt), key:await enc(await wrap(salt, n), raw), sync:null};
  writeFileSync(at('lock.json'), JSON.stringify(lock, null, 1) + '\n');
} else {
  lock = JSON.parse(readFileSync(at('lock.json'), 'utf8'));
  try { raw = await dec(await wrap(un(lock.salt), lock.n), lock.key); } catch { console.error('That password does not open the trip.'); process.exit(1); }
}
const k = await aes(raw);
// data/locked.txt is the 11-day plan, data/locked-<name>.txt any other plan
const names = (dir, re) => { try { return readdirSync(at(dir)).map(f => f.match(re)?.[1]).filter(x => x !== undefined); } catch { return []; } };
if (cmd === 'open') { mkdirSync(at('private/'), {recursive:true}); for (const n of names('data/', /^locked([\w-]*)\.txt$/)) { writeFileSync(at(`private/content${n}.json`), JSON.stringify(JSON.parse(inflateRawSync(await dec(k, readFileSync(at(`data/locked${n}.txt`), 'utf8')))), null, 1)); console.log(`Opened: private/content${n}.json`); } }
else for (const n of names('private/', /^content([\w-]*)\.json$/)) { writeFileSync(at(`data/locked${n}.txt`), await enc(k, deflateRawSync(JSON.stringify(JSON.parse(readFileSync(at(`private/content${n}.json`), 'utf8')))))); console.log(`Locked: data/locked${n}.txt`); }
