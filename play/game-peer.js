// The direct way from one page to another over the internet, for playing together (game-line.js): the join code brings the two
// together (game-meet.js), and from then on nothing goes through anybody else. Two channels lead across: on "main" everything
// arrives and in order, on "fast" is what may get lost, because something newer follows right behind it.
import { Meeting, PLACES } from './game-meet.js';

// Only says under which address a page can be reached from outside.
const STUN = ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'], SPEAKS = 1, PIECE = 60_000, MARK = 255, MOST = 2 ** 25, LARGEST = 500 * 2 ** 20, FULL = 24;
const enc = new TextEncoder(), dec = new TextDecoder(), wait = (ms) => new Promise((done) => setTimeout(done, ms));
// turn: "turn:address:port name password", a server of one's own that passes everything on when there is no direct way.
export const iceOf = (turn = '', stun = STUN) => { const [urls, username, credential] = String(turn).trim().split(/\s+/); return [...(stun.length ? [{ urls: stun }] : []), ...(/^turns?:[\w.-]+(:\d+)?(\?transport=(udp|tcp))?$/.test(urls) && username && credential ? [{ urls, username, credential }] : [])]; };
const gathered = (pc) => new Promise((done) => { if (pc.iceGatheringState === 'complete') { done(); return; } const late = setTimeout(done, 2500); pc.addEventListener('icegatheringstatechange', () => { if (pc.iceGatheringState === 'complete') { clearTimeout(late); done(); } }); });

class Talk {
  // on: { data(text or bytes), gone(), opened() }. most: the largest message that is taken.
  constructor(ice, on, most) {
    Object.assign(this, { on, most, parts: null, size: 0 }); const pc = this.pc = new RTCPeerConnection({ iceServers: ice }); pc.ondatachannel = (e) => this.takes(e.channel);
    pc.onconnectionstatechange = () => { clearTimeout(this.weak); if (['failed', 'closed'].includes(pc.connectionState)) this.ends(); else if (pc.connectionState === 'disconnected') this.weak = setTimeout(() => this.ends(), 12_000); };
  }
  takes(ch) {
    ch.binaryType = 'arraybuffer'; if (ch.label === 'main') { this.main = ch; ch.onclose = () => this.ends(); if (ch.readyState === 'open') this.on.opened?.(); else ch.onopen = () => this.on.opened?.(); } else if (ch.label === 'fast') this.fast = ch; else { if (ch.label === 'page' && this.on.page) void this.on.page(ch); else ch.close(); return; } ch.onmessage = (e) => this.heard(e.data);
  }
  heard(data) {
    if (typeof data === 'string') { if (data.length <= this.most) this.on.data(data); return; } const b = new Uint8Array(data); if (b[0] !== MARK) { if (b.length <= this.most) this.on.data(b); return; }
    this.parts ??= []; this.parts.push(b.subarray(2)); this.size += b.length; if (this.size > this.most) { this.ends(); return; } if (!(b[1] & 1)) return; const all = joined(this.parts); this.parts = null; this.size = 0; this.on.data(b[1] & 2 ? dec.decode(all) : all);
  }
  // loose: it may get lost.
  send(data, loose = false) {
    const { main, fast } = this; if (loose && fast?.readyState === 'open') { if (fast.bufferedAmount < 2 ** 16) try { fast.send(data); } catch { /* the next one follows */ } return; } if (main?.readyState !== 'open') return; if (main.bufferedAmount > 2 ** 24) { this.ends(); return; }
    try { if (data.length <= (typeof data === 'string' ? PIECE / 3 : PIECE)) { main.send(data); return; } const all = typeof data === 'string' ? enc.encode(data) : data, text = typeof data === 'string' ? 2 : 0; for (let at = 0; at < all.length; at += PIECE) { const part = all.subarray(at, at + PIECE), b = new Uint8Array(part.length + 2); b[0] = MARK; b[1] = text | (at + PIECE >= all.length ? 1 : 0); b.set(part, 2); main.send(b); } } catch { this.ends(); }
  }
  ends() { if (this.over) return; this.over = true; clearTimeout(this.weak); this.on.gone(); this.close(); }
  close() { this.over = true; clearTimeout(this.weak); try { this.main?.close(); this.pc.close(); } catch { /* it is closed */ } }
}
const joined = (parts) => { const all = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let at = 0; for (const p of parts) { all.set(p, at); at += p.length; } return all; };

// ---- The game itself, for somebody who doesn't have it ----------------------------------------------------------------------
// page: { size, read(at, n) } or nothing.
async function gives(ch, page) {
  ch.binaryType = 'arraybuffer'; if (ch.readyState !== 'open') await new Promise((done) => { ch.onopen = done; ch.onclose = done; }); const say = (what) => ch.send(JSON.stringify(what)); ch.bufferedAmountLowThreshold = 2 ** 20;
  try { const one = await page?.(); if (!one || one.size > LARGEST) { say({ no: 1 }); return; } say({ size: one.size }); const BIG = PIECE * 16; for (let at = 0; at < one.size; at += BIG) { const big = await one.read(at, Math.min(BIG, one.size - at)); for (let i = 0; i < big.length; i += PIECE) { if (ch.bufferedAmount > 2 ** 22) await new Promise((done) => { ch.onbufferedamountlow = done; ch.addEventListener('close', done, { once: true }); }); if (ch.readyState !== 'open') return; ch.send(big.subarray(i, i + PIECE)); } } } catch { try { say({ no: 1 }); } catch { /* they are gone */ } }
}
// note(0 to 1): how much is there.
const fetches = (pc, note) => new Promise((done, fail) => { const ch = pc.createDataChannel('page'), parts = []; let size = -1, got = 0; ch.binaryType = 'arraybuffer'; const wrong = () => fail(new Error('page')); ch.onclose = () => { if (got !== size) wrong(); }; ch.onmessage = (e) => { if (typeof e.data === 'string') { let said; try { said = JSON.parse(e.data); } catch { return; } if (said.no || !(said.size > 0 && said.size <= LARGEST)) { wrong(); ch.close(); } else size = said.size; return; } got += e.data.byteLength; if (size < 0 || got > size) { wrong(); ch.close(); return; } parts.push(e.data); note?.(got / size); if (got === size) { done(new Blob(parts, { type: 'text/html' })); ch.close(); } }; });

// ---- Hosting ----------------------------------------------------------------------------------------------------------------
// how: { code, game (its id), turn, own, places, stun, page }. on: { came(peer), data(peer, what), gone(peer), lost(why) }.
// own: more places to meet, of somebody who has some.
export async function hostOver({ code, game = '', turn = '', own = [], places = [...own, ...PLACES], stun = STUN, page = null }, on) {
  const ice = iceOf(turn, stun), peers = new Map(), answers = new Map(); let n = 0, meeting = null, wide = false;
  const asked = async (said, answer) => {
    if (typeof said.from !== 'string' || said.from.length > 40) return; if (said.v !== SPEAKS || (said.game && game && said.game !== game)) { answer({ no: 'version' }); return; } if (typeof said.sdp !== 'string') return;
    // The same question comes in through several places, and gets the same answer everywhere.
    if (!answers.has(said.from)) { if (peers.size >= FULL) { answer({ no: 'full' }); return; } answers.set(said.from, greets(said.sdp).catch(() => null)); setTimeout(() => answers.delete(said.from), 60_000); } const sdp = await answers.get(said.from); if (sdp) answer({ sdp, v: SPEAKS });
  };
  const greets = async (sdp) => {
    const id = `n${++n}`, talk = new Talk(ice, { opened: () => { clearTimeout(late); talk.there = true; on.came?.(id); }, data: (data) => { if (peers.has(id)) on.data(id, data); }, gone: () => { if (peers.delete(id) && talk.there) on.gone(id); }, page: (ch) => gives(ch, page) }, 2 ** 16), late = setTimeout(() => talk.ends(), 40_000); peers.set(id, talk);
    try { await talk.pc.setRemoteDescription({ type: 'offer', sdp }); await talk.pc.setLocalDescription(await talk.pc.createAnswer()); await gathered(talk.pc); return talk.pc.localDescription.sdp; } catch (err) { talk.ends(); throw err; }
  };
  const meets = async (now) => { const old = meeting, one = meeting = new Meeting({ code: now, hosts: true, hears: asked, lost: () => { if (wide && meeting === one) { wide = false; on.lost?.('offline'); } }, places }); old?.close(); await one.ready; const there = await Promise.race([one.first, wait(10_000).then(() => false)]); if (there) wide = true; return there; };
  if (!(await meets(code))) { meeting.close(); throw new Error('offline'); }
  return { send: (peer, data, loose) => peers.get(peer)?.send(data, loose), kick: (peer) => peers.get(peer)?.ends(), called: (now) => { void meets(now); }, close: () => { meeting.close(); for (const t of [...peers.values()]) t.close(); peers.clear(); } };
}

// ---- Joining ----------------------------------------------------------------------------------------------------------------
// Returns { send, close, loose, page(note) }. What goes wrong: offline (nothing can be reached), code (nobody answers), net (there is
// no direct way between the two), or what the host says.
export async function joinOver({ code, game = '', turn = '', own = [], places = [...own, ...PLACES], stun = STUN, patience = 22_000 }, on) {
  let there = null, stops = null; const open = new Promise((done, fail) => { there = done; stops = fail; }); open.catch(() => {}); const talk = new Talk(iceOf(turn, stun), { opened: () => there(), data: (data) => on.data(data), gone: () => { if (talk.there) on.gone(); else stops(new Error('net')); } }, MOST), { pc } = talk;
  talk.takes(pc.createDataChannel('main')); talk.takes(pc.createDataChannel('fast', { ordered: false, maxRetransmits: 0 })); await pc.setLocalDescription(await pc.createOffer()); await gathered(pc);
  let answered = false, no = null; const meeting = new Meeting({ code, places, hears: (said) => { if (answered) return; if (said.no) { no = /^[a-z]{2,10}$/.test(said.no) ? said.no : 'code'; setTimeout(() => stops(new Error(no)), 2500); return; } if (typeof said.sdp !== 'string') return; answered = true; pc.setRemoteDescription({ type: 'answer', sdp: said.sdp }).catch(() => stops(new Error('net'))); } });
  void meeting.asks({ v: SPEAKS, game, sdp: pc.localDescription.sdp }); const slow = [setTimeout(() => { if (!answered) stops(new Error(no ?? (meeting.places.length && meeting.down.size >= meeting.places.length ? 'offline' : 'code'))); }, patience), setTimeout(() => stops(new Error('net')), patience + 14_000)];
  try { await open; talk.there = true; } catch (err) { talk.close(); throw err; } finally { for (const t of slow) clearTimeout(t); meeting.close(); }
  return { loose: true, send: (data, loose) => talk.send(data, loose), close: () => talk.close(), page: (note) => fetches(pc, note) };
}
