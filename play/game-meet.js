// How two pages find each other over the internet when all they have is a join code. Public meeting places pass on one question of
// the guest ("here I am") and one answer of the host, both locked with a key that comes out of the code. After that the two talk
// directly, and the meeting place is left (game-peer.js). There are two kinds: trackers, which people use to find the others who
// share a file, and Nostr relays, which pass on short notes. Whoever is there first is enough, so all of them are asked.
export const TRACKERS = ['wss://tracker.openwebtorrent.com', 'wss://tracker.webtorrent.dev'];
export const NOTES = ['wss://nos.lol', 'wss://relay.primal.net', 'wss://nostr.mom', 'wss://offchain.pub', 'wss://relay.snort.social'];
export const PLACES = [...TRACKERS, ...NOTES];

const enc = new TextEncoder(), dec = new TextDecoder(), hex = (bytes) => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join(''), random = (n) => crypto.getRandomValues(new Uint8Array(n));
const base64 = (bytes) => { let s = ''; for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode(...bytes.subarray(i, i + 8192)); return btoa(s); }, unbase = (text) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
export const newId = (n = 20) => Array.from(random(n), (b) => 'abcdefghijkmnpqrstuvwxyz23456789'[b & 31]).join('');

// ---- The code ------------------------------------------------------------------------------------------------------------
// What the meeting is called, and what locks the messages. It takes a moment on purpose, so that nobody tries out all the codes.
export async function secretOf(code) {
  const from = await crypto.subtle.importKey('raw', enc.encode(String(code).toUpperCase()), 'PBKDF2', false, ['deriveBits']), bits = new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode('Alcor: play together'), iterations: 400_000 }, from, 512));
  return { name: hex(bits.subarray(0, 10)), key: await crypto.subtle.importKey('raw', bits.slice(32), 'AES-GCM', false, ['encrypt', 'decrypt']) };
}
export async function lock(key, what) { const iv = random(12), shut = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(JSON.stringify(what)))), all = new Uint8Array(12 + shut.length); all.set(iv); all.set(shut, 12); return base64(all); }
export async function unlock(key, text) { try { if (typeof text !== 'string' || text.length > 40_000) return null; const all = unbase(text); return JSON.parse(dec.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: all.subarray(0, 12) }, key, all.subarray(12)))); } catch { return null; } }

// ---- Signing notes ---------------------------------------------------------------------------------------------------------
// A relay only passes on what is signed (BIP 340). The key is made up for each meeting and is thrown away after it.
const P = 2n ** 256n - 2n ** 32n - 977n, N = 0xfffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141n, G = [0x79be667ef9dcbbac55a06295ce870b07029bfcdb2dce28d959f2815b16f81798n, 0x483ada7726a3c4655da4fbfc0e1108a8fd17b448a68554199c47d08ffb10d4b8n, 1n];
const mod = (a, m = P) => { const r = a % m; return r < 0n ? r + m : r; }, power = (a, e) => { let r = 1n; for (a = mod(a); e > 0n; e >>= 1n) { if (e & 1n) r = r * a % P; a = a * a % P; } return r; };
const twice = ([x, y, z]) => { if (!z) return [0n, 1n, 0n]; const a = x * x % P, b = y * y % P, c = b * b % P, d = mod(2n * ((x + b) ** 2n - a - c)), e = 3n * a % P, x3 = mod(e * e - 2n * d); return [x3, mod(e * (d - x3) - 8n * c), 2n * y * z % P]; };
const plus = (p, q) => { if (!p[2]) return q; if (!q[2]) return p; const z1 = p[2] ** 2n % P, z2 = q[2] ** 2n % P, u1 = p[0] * z2 % P, u2 = q[0] * z1 % P, s1 = p[1] * z2 * q[2] % P, s2 = q[1] * z1 * p[2] % P, h = mod(u2 - u1), r = mod(s2 - s1); if (!h) return r ? [0n, 1n, 0n] : twice(p); const h2 = h * h % P, h3 = h * h2 % P, v = u1 * h2 % P, x = mod(r * r - h3 - 2n * v); return [x, mod(r * (v - x) - s1 * h3), h * p[2] * q[2] % P]; };
export const times = (k, of = G) => { let r = [0n, 1n, 0n]; for (let q = of; k > 0n; k >>= 1n, q = twice(q)) if (k & 1n) r = plus(r, q); if (!r[2]) return null; const i = power(r[2], P - 2n), i2 = i * i % P; return [r[0] * i2 % P, r[1] * i2 * i % P, 1n]; };
export const sum = (a, b) => { const r = plus(a, b); if (!r[2]) return null; const i = power(r[2], P - 2n), i2 = i * i % P; return [r[0] * i2 % P, r[1] * i2 * i % P, 1n]; }, lift = (x) => { const c = mod(x ** 3n + 7n), y = power(c, (P + 1n) / 4n); return y * y % P === c ? [x, y & 1n ? P - y : y, 1n] : null; };
const bytes32 = (n) => Uint8Array.from(n.toString(16).padStart(64, '0').match(/../g), (h) => parseInt(h, 16)), number = (bytes) => BigInt(`0x${hex(bytes)}`), hash = async (...all) => { const list = all.flatMap((a) => [...a]); return new Uint8Array(await crypto.subtle.digest('SHA-256', new Uint8Array(list))); };
export const challenge = async (rx, px, m) => { const tag = await hash(enc.encode('BIP0340/challenge')); return number(await hash(tag, tag, bytes32(rx), bytes32(px), m)) % N; };
export async function sign(m, secret) { const pub = times(secret), d = pub[1] & 1n ? N - secret : secret, k0 = number(random(32)) % (N - 1n) + 1n, r = times(k0), k = r[1] & 1n ? N - k0 : k0, e = await challenge(r[0], pub[0], m); return hex(bytes32(r[0])) + hex(bytes32((k + e * d) % N)); }
// kind: one that relays pass on and don't keep.
const KIND = 25_071;
export async function noteOf(secret, tags, content, at = Math.floor(Date.now() / 1000)) { const pubkey = hex(bytes32(times(secret)[0])), id = await hash(enc.encode(JSON.stringify([0, pubkey, at, KIND, tags, content]))); return { id: hex(id), pubkey, created_at: at, kind: KIND, tags, content, sig: await sign(id, secret) }; }

// ---- The meeting places ----------------------------------------------------------------------------------------------------
const AGAIN = 30_000; // a tracker forgets those who don't come back
class Place {
  constructor(url, meeting) { this.url = url; this.meeting = meeting; this.fails = 0; this.opens(); }
  opens() {
    if (this.shut) return; let s; try { s = this.s = new WebSocket(this.url); } catch { this.meeting.failed(this); return; } const slow = setTimeout(() => s.close(), 9000);
    s.onopen = () => { clearTimeout(slow); this.on = true; this.fails = 0; this.here(); this.meeting.reached(this); }; s.onmessage = (e) => { if (typeof e.data === 'string' && e.data.length < 60_000) { let said; try { said = JSON.parse(e.data); } catch { return; } this.heard(said); } }; s.onerror = () => {};
    s.onclose = () => { clearTimeout(slow); clearInterval(this.beat); this.on = false; if (this.shut) return; this.fails++; this.meeting.failed(this); this.later = setTimeout(() => this.opens(), Math.min(60_000, 2000 * 2 ** this.fails)); };
  }
  put(what) { if (this.on) this.s.send(JSON.stringify(what)); }
  close() { this.shut = true; clearTimeout(this.later); clearInterval(this.beat); this.on = false; try { this.s?.close(); } catch { /* it never opened */ } }
}
class Tracker extends Place {
  about(more) { const { meeting } = this; return { action: 'announce', info_hash: meeting.name, peer_id: meeting.me, ...more }; }
  here() { const come = (event) => { if (this.meeting.hosts) this.put(this.about({ uploaded: 0, downloaded: 0, left: 1, numwant: 0, offers: [], ...(event ? { event } : {}) })); }; come('started'); this.beat = setInterval(come, AGAIN); if (this.meeting.asking) this.asks(this.meeting.asking); }
  // The question goes to a few who are there, since only the tracker knows which of them is the host.
  asks(text) { this.put(this.about({ uploaded: 0, downloaded: 0, left: 1, numwant: 6, event: 'started', offers: Array.from({ length: 6 }, () => ({ offer_id: newId(), offer: { type: 'offer', sdp: text } })) })); }
  heard(said) {
    if (said?.info_hash !== this.meeting.name) return; if (said.offer?.sdp && this.meeting.hosts) this.meeting.heard(said.offer.sdp, (text) => this.put(this.about({ to_peer_id: said.peer_id, offer_id: said.offer_id, answer: { type: 'answer', sdp: text } }))); else if (said.answer?.sdp && !this.meeting.hosts) this.meeting.heard(said.answer.sdp);
  }
}
class Notes extends Place {
  get tag() { return `alcor-${this.meeting.name}-${this.meeting.hosts ? 'ask' : 'say'}`; } get other() { return `alcor-${this.meeting.name}-${this.meeting.hosts ? 'say' : 'ask'}`; }
  here() { this.put(['REQ', 'here', { kinds: [KIND], '#d': [this.tag], since: Math.floor(Date.now() / 1000) - 20 }]); if (this.meeting.asking) this.asks(this.meeting.asking); }
  async asks(text) { this.put(['EVENT', await noteOf(this.meeting.secret, [['d', this.other]], text)]); }
  heard(said) { if (!Array.isArray(said) || said[0] !== 'EVENT' || said[2]?.kind !== KIND || !said[2].tags?.some((t) => t[0] === 'd' && t[1] === this.tag)) return; this.meeting.heard(said[2].content, (text) => void this.asks(text)); }
}

// ---- The meeting ---------------------------------------------------------------------------------------------------------------
export class Meeting {
  // hosts: whether this is the one with the game. hears(what, answer): somebody has said something; answer(what) goes back to them.
  // lost(): none of the places can be reached.
  constructor({ code, hosts = false, hears, lost = () => {}, places = PLACES }) { Object.assign(this, { code, hosts, hears, lost, me: newId(), secret: number(random(32)) % (N - 1n) + 1n, urls: places, places: [], asking: '', down: new Set() }); this.ready = this.opens(); }
  async opens() { const { name, key } = await secretOf(this.code); if (this.shut) return; this.name = name; this.key = key; this.first = new Promise((done) => { this.there = done; }); this.places = this.urls.map((url) => new (/tracker/.test(url) ? Tracker : Notes)(url, this)); }
  reached(place) { this.down.delete(place); this.there?.(true); }
  failed(place) { this.down.add(place); if (this.down.size >= this.urls.length) { this.there?.(false); this.lost(); } }
  // Again and again, until somebody answers.
  async asks(what) { await this.ready; if (this.shut) return; this.asking = await lock(this.key, { ...what, from: this.me }); const all = () => { for (const p of this.places) if (p.on) void p.asks(this.asking); }; all(); this.again = setInterval(all, 5000); }
  async heard(text, answer) { if (this.shut) return; const said = await unlock(this.key, text); if (!said || typeof said !== 'object' || this.shut || (!this.hosts && said.to !== this.me)) return; this.hears(said, async (what) => { const shut = await lock(this.key, { ...what, to: said.from }); if (!this.shut) answer?.(shut); }); }
  close() { this.shut = true; clearInterval(this.again); for (const p of this.places) p.close(); }
}
