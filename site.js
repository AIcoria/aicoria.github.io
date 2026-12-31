import { ALCOR, DIPPER, STARS } from './stars.js?4.5.1';

// ---- The sky -------------------------------------------------------------------
// A long photo of the northern sky, as it is now for people in this time zone. The stars
// turn around the pole once a day, so each one leaves a trail.

const canvas = document.querySelector('#stars'), c = canvas.getContext('2d');
const HOUR = Math.PI / 12;
const EXPOSED = 2.6; // hours, and up to twice as long for those who go on reading
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;

// Which part of the sky is at its highest now. The clock of the PC knows about where it is.
function starTime(now = new Date()) {
  const year = now.getFullYear();
  const away = -Math.max(new Date(year, 0, 1).getTimezoneOffset(), new Date(year, 6, 1).getTimezoneOffset()) / 60;
  const days = now / 864e5 + 2440587.5 - 2451545;
  return (18.697374558 + 24.06570982441908 * days + away) % 24;
}
const asked = new URLSearchParams(location.search).get('hour'); // to take the same picture again
const NOW = asked === null ? starTime() : Number(asked);

// Hot stars are blue, cool ones orange.
const COLORS = [[-3, [168, 193, 255]], [0, [205, 219, 255]], [4, [250, 248, 255]], [8, [255, 236, 205]], [12, [255, 214, 160]], [20, [255, 186, 124]]];
function colorOf(bv) {
  const at = Math.max(1, COLORS.findIndex(([b]) => b >= bv)), [b0, from] = COLORS[at - 1], [b1, to] = COLORS[at];
  const t = Math.min(1, Math.max(0, (bv - b0) / (b1 - b0)));
  return from.map((v, i) => Math.round(v + (to[i] - v) * t)).join(' ');
}
const unpack = (list) => Array.from({ length: list.length / 4 }, (_, i) => ({ ra: list[i * 4] / 1000, away: 90 - list[i * 4 + 1] / 100, mag: list[i * 4 + 2] / 10, color: colorOf(list[i * 4 + 3]) }));
const stars = unpack(STARS), dipper = unpack(DIPPER), [alcor] = unpack(ALCOR);

let longer = 0; // hours that the photo was exposed longer
function draw(grown) {
  const { width: w, height: h } = canvas.getBoundingClientRect(), sharp = Math.min(2, devicePixelRatio || 1);
  if (canvas.width !== Math.round(w * sharp) || canvas.height !== Math.round(h * sharp)) Object.assign(canvas, { width: Math.round(w * sharp), height: Math.round(h * sharp) });
  c.setTransform(sharp, 0, 0, sharp, 0, 0);
  c.clearRect(0, 0, w, h);
  const narrow = w <= 860;
  const pole = narrow ? { x: w * .56, y: 222 } : { x: Math.min(w * .73, w / 2 + 420), y: 356 };
  const scale = narrow ? 4.3 : Math.min(8.3, w * .0058); // pixels for one degree
  const time = NOW - EXPOSED * (1 - grown), begin = NOW - EXPOSED - longer;
  const angle = (star, at) => -(at - star.ra) * HOUR - Math.PI / 2;
  const place = (star, by = 0) => { const a = angle(star, time), r = star.away * scale + by; return [pole.x + Math.cos(a) * r, pole.y + Math.sin(a) * r]; };
  const trail = (star, line, paint, by = 0) => {
    c.beginPath();
    c.arc(pole.x, pole.y, star.away * scale + by, angle(star, begin), angle(star, time), true);
    c.lineWidth = line;
    c.strokeStyle = paint;
    c.stroke();
  };
  c.lineCap = 'round';
  for (const star of stars) {
    const far = 1 - Math.max(0, Math.min(1, (star.away - 46) / 32));
    trail(star, Math.max(.6, 2.3 - star.mag * .34), `rgb(${star.color} / ${Math.max(.1, .86 - star.mag * .135) * far})`);
  }
  for (const star of dipper) trail(star, 2.1, `rgb(${star.color} / .9)`);

  // The Big Dipper, as people draw it, once the photo is there.
  const lines = Math.max(0, (grown - .8) / .2);
  const [dubhe, merak, phecda, megrez, alioth, mizar, alkaid] = dipper;
  c.beginPath();
  for (const [i, star] of [alkaid, mizar, alioth, megrez, dubhe, merak, phecda, megrez].entries()) c[i ? 'lineTo' : 'moveTo'](...place(star));
  c.lineWidth = 1;
  c.strokeStyle = `rgb(255 255 255 / ${lines * .42})`;
  c.stroke();
  for (const star of dipper) { c.beginPath(); c.arc(...place(star), 2.6, 0, 7); c.fillStyle = '#fff'; c.fill(); }

  // Alcor. It is closer to Mizar than this shows, so close that they look like one star.
  trail(alcor, 1.6, 'rgb(255 212 105 / .95)', 5);
  const [x, y] = place(alcor, 5);
  c.beginPath(); c.arc(x, y, 3.4, 0, 7); c.fillStyle = '#ffd469'; c.fill();
  if (!lines) return;
  const a = angle(alcor, time), side = Math.cos(a) < 0 && x > (narrow ? 90 : w / 2 + 110) ? -1 : 1;
  c.globalAlpha = lines;
  c.beginPath(); c.arc(x, y, 9.5, 0, 7); c.lineWidth = 1.2; c.strokeStyle = 'rgb(255 212 105 / .9)'; c.stroke();
  c.font = '500 19px Jost, "Century Gothic", sans-serif';
  c.textAlign = side < 0 ? 'right' : 'left';
  c.textBaseline = 'middle';
  c.lineJoin = 'round';
  c.lineWidth = 7;
  c.strokeStyle = 'rgb(20 38 106 / .8)'; // the sky, so that no trail runs through the name
  c.strokeText('Alcor', x + side * 17, y + Math.sin(a) * 6);
  c.fillText('Alcor', x + side * 17, y + Math.sin(a) * 6);
  c.globalAlpha = 1;
}

let grown = still || asked !== null ? 1 : 0, began = null;
function grow(at) {
  began ??= at;
  const t = Math.min(1, (at - began) / 3200);
  grown = 1 - (1 - t) ** 3;
  draw(grown);
  if (t < 1) requestAnimationFrame(grow);
}
if (grown) draw(1); else requestAnimationFrame(grow);
new ResizeObserver(() => draw(grown)).observe(canvas);
document.fonts.load('500 19px Jost').then(() => draw(grown));

// The bar at the top is only see-through over the sky. While they scroll, the trails go on
// growing, on PCs that draw them quickly enough.
let waits = false, slow = still;
function scrolled() {
  document.body.classList.toggle('scrolled', scrollY > 24);
  if (slow || waits || grown < 1 || scrollY > canvas.offsetHeight) return;
  waits = true;
  requestAnimationFrame((at) => {
    longer = Math.min(1, scrollY / 700) * EXPOSED;
    const from = performance.now();
    draw(1);
    slow = performance.now() - from > 9;
    waits = false;
  });
}
addEventListener('scroll', scrolled, { passive: true });
scrolled();

// ---- The mark of Alcor -----------------------------------------------------------
// It has one ring for each version of its own code, like in the app (ui/dom.js).

const STAR = -.85;
function mark(el, versions) {
  const count = Math.min(versions + 2, 14), outer = Math.min(46, 28 + count * 3), gap = (outer - 3) / count;
  const at = (r, a) => `${(Math.cos(a) * r).toFixed(2)} ${(Math.sin(a) * r).toFixed(2)}`;
  let inside = '<circle r="3" class="heart"/>';
  for (let i = 1; i <= count; i++) {
    const r = 3 + gap * i, end = i === count ? STAR : STAR + (count - i) * 2.4, long = i === count ? 3.6 : 3.1 + Math.sin(i * 2.1) * .9;
    inside += `<path pathLength="1" d="M${at(r, end - long)}A${r.toFixed(2)} ${r.toFixed(2)} 0 ${long > Math.PI ? 1 : 0} 1 ${at(r, end)}" stroke-width="${Math.min(5, Math.max(1.6, gap * .42)).toFixed(2)}" opacity="${(1 - (count - i) / count * .5).toFixed(2)}"/>`;
  }
  const [cx, cy] = at(outer, STAR).split(' ');
  el.setAttribute('viewBox', '-50 -50 100 100');
  el.innerHTML = `${inside}<circle cx="${cx}" cy="${cy}" r="${Math.min(6.5, Math.max(4, gap * .75)).toFixed(2)}" class="star"/>`;
}
for (const el of document.querySelectorAll('[data-rings]')) mark(el, Number(el.dataset.rings));

// ---- Its changes, to try --------------------------------------------------------------
// The same rules as in the app: what is approved becomes a new version, what is declined is
// thrown away, and going back makes a new version out of an older one.

const place = document.querySelector('#waiting'), list = document.querySelector('#versions'), itself = document.querySelector('#itself');
const [first, ...others] = [place.firstElementChild, ...document.querySelector('#changes').content.children].map((el) => el.cloneNode(true));
const last = others.pop(), row = document.querySelector('#version').content.firstElementChild;
const ORIGINAL = list.querySelector('strong').textContent, IN_USE = list.querySelector('span').textContent;
let versions, queue;
// Texts that only this script needs, in the language of the page.
const words = document.querySelector('#words').content;
const word = (name, value = '') => words.querySelector(`[data-for=${name}]`).textContent.replace('{0}', () => value);

function showCard(focus) {
  const card = (queue[0] ?? last).cloneNode(true);
  place.replaceChildren(card);
  if (focus) card.querySelector('.approve, .again').focus({ preventScroll: true });
}
function showVersions(grew) {
  document.querySelector('#mark').classList.toggle('grew', grew);
  mark(document.querySelector('#mark'), versions.length);
  itself.classList.toggle('rounder', versions.at(-1).does.includes('rounder'));
  const all = versions.map(({ title }, i) => {
    const el = row.cloneNode(true), now = i === versions.length - 1;
    el.querySelector('strong').textContent = title;
    el.querySelector('span').textContent = now ? IN_USE : word('version', i + 1);
    if (now) { el.querySelector('button').remove(); el.classList.toggle('fresh', grew); } else el.querySelector('button').addEventListener('click', () => goBack(i));
    return el;
  }).reverse();
  list.replaceChildren(...all.slice(0, 5));
}
const say = (what) => { document.querySelector('#said').textContent = what; };
function add(title, does, of = title) { versions.push({ title, does, of }); showVersions(true); }
function goBack(i) {
  const { of, does } = versions[i];
  add(word('back', of), does, of);
  say(word('older', versions.length));
  list.querySelector('button')?.focus({ preventScroll: true });
}
function startOver(focus) {
  versions = [{ title: ORIGINAL, does: [], of: ORIGINAL }];
  queue = [first, ...others];
  showVersions(false);
  showCard(focus);
}
place.addEventListener('click', ({ target }) => {
  const button = target.closest('button');
  if (!button) return;
  if (button.classList.contains('again')) return startOver(true);
  const change = queue.shift(), title = change.querySelector('h3').textContent;
  if (button.classList.contains('approve')) {
    add(title, [...versions.at(-1).does, change.dataset.does]);
    say(word('approved', versions.length));
  } else say(word('declined'));
  showCard(true);
});
startOver(false);

// ---- The memory AI ----------------------------------------------------------------
// Whoever downloads Alcor without AIs can add the small one for its memory. Then the links
// lead to the setup that brings it.

for (const add of document.querySelectorAll('.add')) {
  add.hidden = false;
  add.addEventListener('click', () => document.documentElement.toggleAttribute('data-memory'));
}

// ---- Languages ----------------------------------------------------------------------
// When the browser asks for another language that is there, a line on top leads to it, until
// somebody chooses in the menu.

const menu = document.querySelector('#language'), also = document.querySelector('#also');
addEventListener('click', ({ target }) => {
  if (menu.open && !menu.contains(target)) menu.open = false;
  const { hreflang } = target.closest('#language a, #also a') ?? {};
  if (hreflang) try { localStorage.setItem('language', hreflang); } catch { /* only for this visit */ }
});
addEventListener('keydown', ({ key }) => { if (key === 'Escape' && menu.open) { menu.open = false; menu.querySelector('summary').focus(); } });
const its = document.documentElement.lang.slice(0, 2);
const theirs = navigator.languages.map((one) => one.slice(0, 2).toLowerCase()).find((one) => one === its || also.querySelector(`[hreflang="${one}"]`));
let before = null;
try { before = localStorage.getItem('language'); } catch { /* this browser keeps nothing */ }
if (theirs && theirs !== its && before !== its) {
  for (const link of also.children) link.hidden = link.hreflang !== theirs;
  also.hidden = false;
}

// ---- What can be switched ----------------------------------------------------------

const looks = document.querySelector('#looks'), shown = document.querySelector('[data-look]');
for (const input of looks.querySelectorAll('input')) {
  if (input.checked) shown.dataset.look = input.value; // the browser may still know the last choice
  input.addEventListener('change', () => { shown.dataset.look = input.value; });
}
// Pictures of the other looks load when they are likely to be needed.
for (const kind of ['pointerenter', 'focusin']) looks.addEventListener(kind, () => { for (const img of shown.querySelectorAll('img')) if (img.closest(`.in-${document.documentElement.dataset.theme}`)) img.loading = 'eager'; }, { once: true });

// The night comes down from above, and the morning rises from below.
const button = document.querySelector('#theme');
const label = () => {
  const night = document.documentElement.dataset.theme === 'dark';
  button.setAttribute('aria-pressed', String(night));
  button.title = word(night ? 'light' : 'dark');
};
new MutationObserver(label).observe(document.documentElement, { attributeFilter: ['data-theme'] });
label();
button.hidden = false;
button.addEventListener('click', () => {
  const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark', asPc = next === (dark.matches ? 'dark' : 'light');
  const turn = () => {
    try { if (asPc) localStorage.removeItem('theme'); else localStorage.setItem('theme', next); } catch { /* only for this visit */ }
    document.documentElement.dataset.theme = next;
  };
  if (!document.startViewTransition || still) turn(); else document.startViewTransition(turn);
});
