// For somebody who has a join code but not the game: finds the host over the internet, gets the game from their PC, and shows it in a
// frame that is cut off from this page and everything else. Stands on the website (play/) and in Alcor's own window.
import { joinOver } from './game-peer.js';
import { WORDS } from './words.js';

const lang = (navigator.languages ?? [navigator.language]).map((l) => String(l).slice(0, 2)).find((l) => WORDS[l]) ?? 'en', words = WORDS[lang] ?? Object.values(WORDS)[0], $ = (what) => document.querySelector(what), VISIT = 'alcor-visit', codeFrom = (said) => String(said ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12);
const form = $('form'), box = $('input'), says = $('#says'), way = $('.way'), go = $('form button'), bar = $('#bar'); let talk = null, frame = null, port = null, code = '', run = 0;
document.documentElement.lang = lang; document.title = words.title; $('h1').textContent = words.title; box.placeholder = words.code; box.setAttribute('aria-label', words.code); go.textContent = words.join; $('#bar span').textContent = words.careful; $('#large').textContent = words.large; $('#leave').textContent = words.leave; $('#large').hidden = !document.fullscreenEnabled;

const shows = (text, wrong = false) => { says.textContent = text; says.className = wrong ? 'wrong' : ''; says.setAttribute('role', wrong ? 'alert' : 'status'); };
const waits = (share) => { way.hidden = share === null; way.classList.toggle('waits', share === 0); way.firstElementChild.style.width = share ? `${Math.round(share * 100)}%` : ''; if (share) way.setAttribute('aria-valuenow', String(Math.round(share * 100))); };
const ready = () => { form.hidden = false; box.hidden = false; go.hidden = false; go.textContent = words.join; waits(null); };
// Until the game is there, what the host says is kept for it.
const heard = { early: [], data(data) { if (port) port.postMessage(['data', data]); else if (heard.early.length < 500) heard.early.push(data); }, gone() { talk = null; if (port) port.postMessage(['gone']); else if (!frame) { run++; ready(); shows(words.line, true); } } };
const joins = async (now) => { heard.early = []; talk = await joinOver({ code: now, ...(globalThis.ALCOR_MEETS ?? {}) }, heard); return talk; };

async function visits(now) {
  code = codeFrom(now); const mine = ++run; if (code.length < 6) { ready(); shows(words.short, true); box.focus(); return; } box.value = code; box.hidden = true; go.textContent = words.stop; shows(words.connecting); waits(0);
  try {
    const line = await joins(code); if (mine !== run) { line.close(); return; } shows(words.loading); const file = await line.page((share) => { if (mine === run) { waits(Math.max(0.01, share)); shows(`${words.loading} ${Math.round(share * 100)} %`); } }); if (mine === run) plays(file); else line.close();
  } catch (err) { if (mine !== run) return; talk?.close(); talk = null; ready(); shows(err.message === 'code' ? words.nobody : words[err.message] ?? words.line, true); box.focus(); }
}
function plays(file) {
  form.hidden = true; $('main').hidden = true; bar.hidden = false; frame = document.createElement('iframe'); frame.name = VISIT; frame.title = words.title; frame.setAttribute('sandbox', 'allow-scripts allow-pointer-lock allow-orientation-lock'); frame.allow = 'fullscreen; autoplay; gamepad; screen-wake-lock'; const url = URL.createObjectURL(file); frame.src = url; document.body.append(frame); frame.focus();
}
addEventListener('message', (e) => {
  if (!frame || e.source !== frame.contentWindow || e.data?.is !== 'ready' || port) return; const { port1, port2 } = new MessageChannel(); port = port1;
  port.onmessage = async ({ data }) => { if (!Array.isArray(data)) return; const [kind, what] = data; if (kind === 'data') { if (typeof what === 'string' && what.length < 60_000) talk?.send(what); } else if (kind === 'close') { talk?.close(); talk = null; } else if (kind === 'join') { try { const next = codeFrom(what); if (!talk || next !== code) { talk?.close(); await joins(next); code = next; } port.postMessage(['open']); for (const data of heard.early.splice(0)) port.postMessage(['data', data]); } catch (err) { port.postMessage(['no', err.message]); } } };
  frame.contentWindow.postMessage({ is: 'line', code }, '*', [port2]); frame.focus();
});
function leaves() { run++; talk?.close(); talk = null; port?.close(); port = null; frame?.remove(); frame = null; bar.hidden = true; $('main').hidden = false; ready(); shows(words.about); }
form.onsubmit = (e) => { e.preventDefault(); if (box.hidden) { leaves(); return; } void visits(box.value); };
$('#leave').onclick = () => { leaves(); history.replaceState(null, '', location.pathname); }; $('#large').onclick = () => { void frame?.requestFullscreen?.({ navigationUI: 'hide' })?.catch?.(() => {}); frame?.focus(); };
addEventListener('hashchange', () => { const next = codeFrom(location.hash.slice(1)); if (next && next !== code) { leaves(); void visits(next); } });
shows(words.about); const first = codeFrom(location.hash.slice(1)); if (first) void visits(first); else box.focus();
