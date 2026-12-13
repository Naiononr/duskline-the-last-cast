// Duskline — The Last Cast. A three-day fishing game: aim and charge a cast, read the
// bobber through fake nibbles, hook on the plunge, then fight the fish on a tension
// gauge. Species depend on cast distance and time of day; coins buy tackle between
// days. Reach the festival quota by the end of day three — and legend says a Moon Koi
// rises in the deep shelf at dusk.
//
// Controls: mouse / touch / Space (hold-release cast, press to hook, hold to reel),
// A/D or arrows adjust aim, J journal, P pause, M mute, R restart on the end screen.
// ?seed=N fixes the lake. ?shot=title|cast|fight|caught stages a screenshot scene.
import { SPECIES, RARITY, pickSpecies } from './species.js';
import { sfx, unlockAudio, toggleMute, muted } from './audio.js';

const W = 1280, H = 720, SURFACE = 442;
const DAY_LEN = 130;               // seconds of real time per fishing day
const QUOTA = 2200;                // festival score to reach in three days
const ROD = { x: 238, y: 356 };    // angler's hands on the dock

const params = new URLSearchParams(window.location.search);
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
let seedState = (Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296)) >>> 0;
function rand() { // mulberry32 — same seed, same lake
  seedState = (seedState + 0x6d2b79f5) >>> 0;
  let t = seedState;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const rr = (a, b) => a + rand() * (b - a);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');
const announce = (text) => { statusEl.textContent = text; };

const UPGRADES = [
  { id: 'line', name: 'Braided Line', icon: '〰', desc: 'Tension rises 22% slower. Fewer snapped lines.' },
  { id: 'lure', name: 'Glow Lure', icon: '✦', desc: 'Rare fish are drawn to your bobber far more often.' },
  { id: 'reel', name: 'Swift Reel', icon: '◎', desc: 'Reel in 25% faster during every fight.' },
  { id: 'hat', name: 'Lucky Hat', icon: '♛', desc: 'The golden sweet spot grows much wider.' },
];
const WEATHERS = [
  { name: 'Calm', wind: 0 }, { name: 'Light breeze', wind: 1.2 },
  { name: 'Headwind', wind: -2.2 }, { name: 'Tailwind', wind: 2.4 },
  { name: 'Gusty', wind: -1.4 },
];

const G = {};
function resetRun() {
  Object.assign(G, {
    mode: 'title', time: 0, day: 1, dayT: 0.04, score: 0, coins: 30, combo: 0,
    bestCombo: 0, catches: 0, perfects: 0, escapes: 0, snaps: 0, casts: 0,
    journal: {}, upgrades: { line: 0, lure: 0, reel: 0, hat: 0 },
    weather: WEATHERS[1], aim: 0.78, power: 0, charging: false, holding: false,
    lure: null, bobber: null, wait: null, fish: null, fight: null, card: null,
    sweet: { x: 840, r: 56 }, sweetHit: false, msg: '', msgT: 0, shake: 0,
    particles: [], popups: [], ripples: [], paused: false, showJournal: false,
    shop: null, legend: false, quotaMsg: false, birdT: 4, reelClickT: 0, creakT: 0,
    ambient: Array.from({ length: 9 }, () => ({
      x: rr(360, 1260), y: rr(SURFACE + 46, H - 60), dir: rand() < 0.5 ? -1 : 1,
      speed: rr(9, 26), size: rr(13, 30), sp: SPECIES[Math.floor(rand() * 6)], ph: rr(0, 6.28),
    })),
    clouds: Array.from({ length: 7 }, (_, i) => ({ x: (i * 197 + rr(0, 90)) % 1400, y: rr(36, 170), s: rr(0.7, 1.6), v: rr(2, 6) })),
    birds: [],
  });
  newSweetSpot();
}
resetRun();

function hourPhase() { return G.dayT < 0.34 ? 0 : G.dayT < 0.74 ? 1 : 2; }
function clockText() {
  const h = 6 + G.dayT * 14, hh = Math.floor(h), mm = Math.floor((h - hh) * 60);
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}
function say(text, dur = 2.6) { G.msg = text; G.msgT = dur; announce(text); }
function popup(x, y, text, color = '#fff', size = 26) {
  G.popups.push({ x, y, text, color, size, t: 0, life: 1.6 });
}
function splash(x, y, n = 16, power = 1) {
  for (let i = 0; i < n; i++) G.particles.push({
    x, y, vx: rr(-70, 70) * power, vy: rr(-190, -40) * power,
    r: rr(1.6, 3.6), t: 0, life: rr(0.4, 0.9), color: 'rgba(220,242,255,',
  });
  G.ripples.push({ x, y: SURFACE + 3, r: 6, t: 0, life: 1.4 });
}
function sparkle(x, y, color, n = 22) {
  for (let i = 0; i < n; i++) G.particles.push({
    x: x + rr(-30, 30), y: y + rr(-24, 24), vx: rr(-26, 26), vy: rr(-70, -12),
    r: rr(1.6, 3.4), t: 0, life: rr(0.6, 1.3), color, star: true,
  });
}
function newSweetSpot() {
  G.sweet = { x: rr(540, 1120), r: 54 + G.upgrades.hat * 20 };
}
function rodTip() {
  const bend = G.mode === 'fight' ? G.fight.tension / 100 * 0.5
    : G.charging ? G.power / 100 * 0.34 : 0.06;
  const ang = G.aim + 0.5 - bend;
  return { x: ROD.x + Math.cos(ang) * 168, y: ROD.y - Math.sin(ang) * 168, ang, bend };
}

// ---------- flow ----------
function startRun() {
  const keepMode = 'aim';
  resetRun();
  G.mode = keepMode;
  say('Day 1 — hold to charge your cast, release to throw!', 3.4);
  sfx.ui();
}
function beginCharge() {
  if (G.mode !== 'aim') return;
  G.mode = 'charge'; G.charging = true; G.power = 0;
}
function releaseCast() {
  if (G.mode !== 'charge') return;
  G.charging = false; G.casts++;
  const tip = rodTip();
  const speed = 400 + G.power * 6.1;
  G.lure = { x: tip.x, y: tip.y, vx: Math.cos(G.aim) * speed, vy: -Math.sin(G.aim) * speed };
  G.mode = 'flight';
  sfx.cast();
}
function landLure() {
  const x = clamp(G.lure.x, 380, 1246);
  G.bobber = { x, y: SURFACE, dip: 0 };
  G.lure = null;
  G.sweetHit = Math.abs(x - G.sweet.x) <= G.sweet.r;
  const zone = x < 640 ? 0 : x < 940 ? 1 : 2;
  const luck = (G.sweetHit ? 2.3 : 1) * (1 + G.upgrades.lure * 0.55);
  const sp = pickSpecies(rand, zone, hourPhase(), luck);
  const wFrac = Math.pow(rand(), 1.55);
  G.fish = { sp, weight: lerp(sp.weight[0], sp.weight[1], wFrac), wFrac, zone };
  const biteIn = rr(2.0, 5.2) / (G.sweetHit ? 1.75 : 1);
  const nibbles = [];
  const nCount = 1 + Math.floor(rand() * 3);
  for (let i = 0; i < nCount; i++) nibbles.push(rr(0.7, Math.max(0.9, biteIn - 0.8)));
  nibbles.sort((a, b) => a - b);
  G.wait = { t: 0, biteIn, nibbles, nibbleDip: 0, approach: 0 };
  G.mode = 'wait';
  splash(x, SURFACE, G.sweetHit ? 26 : 15, 0.9);
  sfx.splash();
  if (G.sweetHit) { popup(x, SURFACE - 64, 'SWEET SPOT!', '#ffd94d', 30); sparkle(x, SURFACE - 10, 'rgba(255,217,77,'); }
  else say(zone === 0 ? 'Shallows… watch the bobber.' : zone === 1 ? 'Open water… watch the bobber.' : 'The deep shelf… something big lives here.', 2.2);
}
function pressAction() {
  unlockAudio();
  if (G.paused || G.showJournal) return;
  switch (G.mode) {
    case 'title': startRun(); break;
    case 'aim': beginCharge(); break;
    case 'wait': {
      if (G.wait.nibbleDip > 0.12) { // struck at a fake nibble
        say('Too soon — that was only a nibble. It spooked!', 2.4);
        sfx.escape(); G.combo = 0; endCast();
      } else { say('Reeled in. Cast again!', 1.4); endCast(); }
      break;
    }
    case 'bite': hookFish(); break;
    case 'caught': dismissCard(); break;
    case 'over': startRun(); break;
    default: break;
  }
}
function hookFish() {
  const elapsed = G.wait.t - G.wait.biteIn;
  const perfect = elapsed < 0.28;
  G.fish.perfect = perfect;
  if (perfect) { G.perfects++; popup(G.bobber.x, SURFACE - 90, 'PERFECT HOOK!', '#ffd94d', 32); }
  const dist = clamp((G.bobber.x - 320) / 8.6, 34, 102);
  G.fight = {
    dist, tension: 30, stamina: 100, surgeIn: rr(1.6, 2.8), surging: 0, telegraph: 0,
    jumpT: rr(2, 4), jumping: 0, fishX: G.bobber.x, fishY: SURFACE + 60,
  };
  G.mode = 'fight';
  splash(G.bobber.x, SURFACE, 30, 1.25);
  sfx.hook(perfect); sfx.splash(true);
  say(perfect ? 'Perfect hook! Hold to reel — ease off when it surges!' : 'Hooked! Hold to reel — ease off when it surges!', 2.6);
}
function endCast() {
  G.bobber = null; G.wait = null; G.fish = null; G.fight = null; G.lure = null;
  if (G.mode !== 'over' && G.mode !== 'shop') G.mode = 'aim';
  newSweetSpot();
}
function landFish() {
  const { sp, weight, wFrac, perfect } = G.fish;
  G.combo++; G.bestCombo = Math.max(G.bestCombo, G.combo); G.catches++;
  const points = Math.round(sp.points * (0.6 + wFrac * 0.95) * (perfect ? 1.5 : 1) * (1 + (G.combo - 1) * 0.08));
  const coins = Math.max(2, Math.round(points / 11));
  G.score += points; G.coins += coins;
  const prev = G.journal[sp.id];
  const isNew = !prev;
  G.journal[sp.id] = { count: (prev?.count || 0) + 1, best: Math.max(prev?.best || 0, weight) };
  if (sp.id === 'moonkoi') G.legend = true;
  G.card = { sp, weight, points, coins, perfect, isNew, t: 0 };
  G.mode = 'caught';
  splash(360, SURFACE, 36, 1.4);
  sparkle(640, 300, sp.rarity === 'legendary' ? 'rgba(255,217,77,' : 'rgba(180,230,255,', sp.rarity === 'common' ? 14 : 30);
  sfx.caught(sp.rarity); sfx.splash(true);
  announce(`Caught a ${sp.name}, ${weight.toFixed(2)} kilograms, ${points} points.`);
  if (!G.quotaMsg && G.score >= QUOTA) { G.quotaMsg = true; }
}
function dismissCard() {
  const wasQuota = G.quotaMsg && G.score >= QUOTA;
  G.card = null;
  endCast();
  if (wasQuota) say('Festival quota reached! Keep fishing for glory (and the Moon Koi).', 3.2);
}
function loseFish(kind) {
  G.combo = 0;
  if (kind === 'snap') { G.snaps++; G.shake = 9; sfx.snap(); say('SNAP! The line gave way. Watch the red zone!', 3); }
  else if (kind === 'spool') { G.escapes++; sfx.escape(); say('It stripped the reel and was gone…', 2.8); }
  else { G.escapes++; sfx.escape(); say('It shook the hook at the last moment…', 2.8); }
  splash(G.fight ? G.fight.fishX : G.bobber?.x || 700, SURFACE, 24, 1.1);
  endCast();
}
function endDay() {
  G.bobber = null; G.lure = null; G.wait = null; G.fight = null; G.card = null;
  if (G.day >= 3) {
    G.mode = 'over';
    announce(G.score >= QUOTA ? 'You reached the festival quota. You win!' : 'The festival ends. The quota slipped away this time.');
    return;
  }
  const pool = [...UPGRADES].sort(() => rand() - 0.5).slice(0, 3);
  G.shop = pool.map((u) => ({ ...u, level: G.upgrades[u.id], cost: 38 + G.upgrades[u.id] * 34 }));
  G.mode = 'shop';
  say(`Day ${G.day} done. Spend coins on tackle, or press Enter to skip.`, 4);
}
function buyUpgrade(i) {
  const item = G.shop?.[i];
  if (!item) return;
  if (G.coins < item.cost) { say('Not enough coins for that one.', 1.8); sfx.escape(); return; }
  G.coins -= item.cost;
  G.upgrades[item.id]++;
  sfx.buy();
  nextDay(`${item.name} fitted! `);
}
function nextDay(prefix = '') {
  G.shop = null;
  G.day++; G.dayT = 0.02;
  G.weather = WEATHERS[Math.floor(rand() * WEATHERS.length)];
  G.mode = 'aim';
  newSweetSpot();
  say(`${prefix}Day ${G.day} — ${G.weather.name.toLowerCase()} over the lake.`, 3.2);
}

// ---------- update ----------
function update(dt) {
  G.time += dt;
  if (G.msgT > 0) G.msgT -= dt;
  if (G.shake > 0) G.shake = Math.max(0, G.shake - dt * 26);
  for (const p of G.particles) { p.t += dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy += (p.star ? 26 : 620) * dt; }
  G.particles = G.particles.filter((p) => p.t < p.life);
  for (const p of G.popups) { p.t += dt; p.y -= 34 * dt; }
  G.popups = G.popups.filter((p) => p.t < p.life);
  for (const r of G.ripples) { r.t += dt; r.r += 46 * dt; }
  G.ripples = G.ripples.filter((r) => r.t < r.life);
  for (const c of G.clouds) { c.x += (c.v + G.weather.wind * 3) * dt; if (c.x > 1420) c.x = -180; }
  for (const f of G.ambient) {
    f.x += f.dir * f.speed * dt;
    if (f.x > 1290) f.dir = -1; if (f.x < 330) f.dir = 1;
  }
  G.birdT -= dt;
  if (G.birdT <= 0) {
    G.birdT = rr(5, 13);
    if (G.mode !== 'title') sfx.bird();
    G.birds.push({ x: -30, y: rr(70, 190), v: rr(46, 74), ph: rr(0, 6) });
  }
  for (const b of G.birds) b.x += b.v * dt;
  G.birds = G.birds.filter((b) => b.x < 1340);

  const fishing = ['aim', 'charge', 'flight', 'wait', 'bite', 'fight', 'caught'].includes(G.mode);
  if (fishing) {
    G.dayT += dt / DAY_LEN;
    if (G.dayT >= 1 && G.mode !== 'caught') { endDay(); return; }
    if (G.dayT >= 1 && G.mode === 'caught' && G.card.t > 1.2) { endDay(); return; }
  }

  switch (G.mode) {
    case 'charge':
      G.power = clamp(G.power + dt * 88, 0, 100);
      break;
    case 'flight': {
      const l = G.lure;
      l.vy += 900 * dt;
      l.vx += G.weather.wind * 26 * dt;
      l.x += l.vx * dt; l.y += l.vy * dt;
      if (l.y >= SURFACE && l.vy > 0) landLure();
      break;
    }
    case 'wait': case 'bite': {
      const w = G.wait;
      w.t += dt;
      w.approach = clamp(w.approach + dt / Math.max(1, w.biteIn), 0, 1);
      if (w.nibbles.length && w.t >= w.nibbles[0]) {
        w.nibbles.shift(); w.nibbleDip = 0.42;
        G.ripples.push({ x: G.bobber.x, y: SURFACE + 3, r: 4, t: 0, life: 0.9 });
        sfx.nibble();
      }
      if (w.nibbleDip > 0) w.nibbleDip -= dt;
      if (G.mode === 'wait' && w.t >= w.biteIn) {
        G.mode = 'bite';
        splash(G.bobber.x, SURFACE, 18, 0.9);
        sfx.bite();
        announce('Bite! Press now to hook!');
      }
      if (G.mode === 'bite') {
        const window = 0.98 - G.fish.sp.fight * 0.22;
        if (w.t - w.biteIn > window) {
          say('Too late — it spat the hook and drifted off.', 2.4);
          G.combo = 0; sfx.escape(); endCast();
        }
      }
      break;
    }
    case 'fight': {
      const f = G.fight, sp = G.fish.sp;
      const tired = f.stamina < 32;
      if (f.surging > 0) f.surging -= dt;
      else if (f.telegraph > 0) {
        f.telegraph -= dt;
        if (f.telegraph <= 0) { f.surging = rr(0.75, 1.25) * (tired ? 0.65 : 1); sfx.surge(); splash(f.fishX, SURFACE, 14, 1); }
      } else {
        f.surgeIn -= dt;
        if (f.surgeIn <= 0) { f.telegraph = 0.48; f.surgeIn = rr(2.1, 3.6) / (0.7 + sp.fight * 0.35); }
      }
      const lineFactor = 1 - G.upgrades.line * 0.18;
      if (G.holding) {
        const reelSpeed = (8.4 + G.upgrades.reel * 2.0) * (tired ? 1.55 : 1);
        f.dist -= reelSpeed * dt * (f.surging > 0 ? 0.25 : 1);
        f.tension += (f.surging > 0 ? 40 : 17) * sp.fight * lineFactor * dt;
        if (f.tension > 34 && f.tension < 88) f.stamina -= 9.5 * dt;
        G.reelClickT -= dt;
        if (G.reelClickT <= 0) { G.reelClickT = 0.09; sfx.reel(); }
        if (f.tension > 78) { G.creakT -= dt; if (G.creakT <= 0) { G.creakT = 0.22; sfx.creak(); } }
      } else {
        f.tension -= 34 * dt;
        if (f.surging > 0) f.dist += (5.2 * sp.fight * (tired ? 0.5 : 1)) * dt;
        else f.dist += 0.55 * dt;
        f.stamina -= 1.1 * dt;
      }
      f.tension = clamp(f.tension, 0, 100);
      f.stamina = clamp(f.stamina, 0, 100);
      f.fishX = 336 + f.dist * 8.55;
      f.jumpT -= dt;
      if (f.jumpT <= 0 && f.dist < 34 && sp.rarity !== 'junk') { f.jumping = 0.62; f.jumpT = rr(2.4, 4.6); splash(f.fishX, SURFACE, 12, 0.9); }
      if (f.jumping > 0) f.jumping -= dt;
      const jumpArc = f.jumping > 0 ? Math.sin((0.62 - f.jumping) / 0.62 * Math.PI) * 74 : 0;
      f.fishY = SURFACE + 54 - jumpArc + Math.sin(G.time * 3.1) * 7;
      if (Math.random() < dt * 7) G.ripples.push({ x: f.fishX, y: SURFACE + 3, r: 5, t: 0, life: 1 });
      if (f.tension >= 100) loseFish('snap');
      else if (f.dist > 116) loseFish('spool');
      else if (f.dist <= 0) landFish();
      break;
    }
    case 'caught':
      G.card.t += dt;
      break;
    default: break;
  }
}

// ---------- drawing ----------
function hexLerp(a, b, t) {
  const pa = [1, 3, 5].map((i) => parseInt(a.slice(i, i + 2), 16));
  const pb = [1, 3, 5].map((i) => parseInt(b.slice(i, i + 2), 16));
  return `rgb(${pa.map((v, i) => Math.round(lerp(v, pb[i], t))).join(',')})`;
}
function skyPalette() {
  // keyframes: dawn, morning, afternoon, dusk
  const stops = [
    { t: 0, top: '#3a4a7a', mid: '#c97b5a', low: '#f2b880', water: '#2e5a74', deep: '#17384e', sun: '#ffb37a' },
    { t: 0.3, top: '#4a90c4', mid: '#8fc3e2', low: '#d8ecf4', water: '#2f7d9b', deep: '#18506b', sun: '#fff3c4' },
    { t: 0.68, top: '#3f7fb8', mid: '#7fb2d9', low: '#f0d9a8', water: '#2a7291', deep: '#154a63', sun: '#ffe9a8' },
    { t: 1, top: '#2c2a55', mid: '#8a4a6b', low: '#e88a52', water: '#274b66', deep: '#10283c', sun: '#ff9a5c' },
  ];
  const t = clamp(G.dayT, 0, 1);
  let i = 0;
  while (i < stops.length - 2 && t > stops[i + 1].t) i++;
  const a = stops[i], b = stops[i + 1], f = clamp((t - a.t) / (b.t - a.t), 0, 1);
  const out = {};
  for (const k of ['top', 'mid', 'low', 'water', 'deep', 'sun']) out[k] = hexLerp(a[k], b[k], f);
  return out;
}
function rrect(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
function text(str, x, y, size = 20, color = '#fff', align = 'left', weight = 700) {
  ctx.font = `${weight} ${size}px "Segoe UI", system-ui, sans-serif`;
  ctx.textAlign = align; ctx.textBaseline = 'middle';
  ctx.fillStyle = color;
  ctx.fillText(str, x, y);
}
function shadowText(str, x, y, size, color, align = 'left') {
  ctx.save();
  ctx.shadowColor = 'rgba(6,18,28,.65)'; ctx.shadowBlur = 6; ctx.shadowOffsetY = 2;
  text(str, x, y, size, color, align, 800);
  ctx.restore();
}

function drawFishShape(x, y, size, sp, dir = 1, alpha = 1, wag = 0) {
  const len = size * (sp.long ? 3.1 : 2.35), hgt = size * (sp.long ? 0.62 : 1.02);
  ctx.save();
  ctx.translate(x, y); ctx.scale(dir, 1); ctx.globalAlpha = alpha;
  if (sp.pattern === 'boot') {
    ctx.fillStyle = sp.body;
    rrect(-len * 0.22, -hgt * 0.95, len * 0.4, hgt * 1.25, 7); ctx.fill();
    rrect(-len * 0.22, hgt * 0.05, len * 0.72, hgt * 0.42, 9); ctx.fill();
    ctx.fillStyle = sp.fin; ctx.fillRect(-len * 0.22, hgt * 0.36, len * 0.72, hgt * 0.14);
    ctx.restore(); return;
  }
  if (sp.pattern === 'chest') {
    ctx.fillStyle = sp.body; rrect(-len * 0.42, -hgt * 0.5, len * 0.84, hgt, 8); ctx.fill();
    ctx.fillStyle = sp.fin; ctx.fillRect(-len * 0.42, -hgt * 0.08, len * 0.84, hgt * 0.14);
    ctx.fillStyle = '#ffd94d'; rrect(-9, -hgt * 0.22, 18, hgt * 0.44, 4); ctx.fill();
    ctx.restore(); return;
  }
  const wagA = Math.sin(G.time * 7 + wag) * 0.16;
  // tail
  ctx.fillStyle = sp.fin;
  ctx.beginPath();
  ctx.moveTo(-len * 0.42, 0);
  ctx.lineTo(-len * 0.72, -hgt * 0.62 + wagA * hgt);
  ctx.lineTo(-len * 0.64, 0);
  ctx.lineTo(-len * 0.72, hgt * 0.62 + wagA * hgt);
  ctx.closePath(); ctx.fill();
  // body
  const bodyPath = new Path2D();
  bodyPath.moveTo(-len * 0.48, 0);
  bodyPath.bezierCurveTo(-len * 0.2, -hgt * 0.62, len * 0.22, -hgt * 0.58, len * 0.5, -hgt * 0.06);
  bodyPath.bezierCurveTo(len * 0.52, hgt * 0.1, len * 0.2, hgt * 0.56, -len * 0.2, hgt * 0.52);
  bodyPath.bezierCurveTo(-len * 0.38, hgt * 0.34, -len * 0.48, hgt * 0.16, -len * 0.48, 0);
  ctx.fillStyle = sp.body; ctx.fill(bodyPath);
  ctx.save(); ctx.clip(bodyPath);
  ctx.fillStyle = sp.belly;
  ctx.beginPath(); ctx.ellipse(len * 0.05, hgt * 0.52, len * 0.46, hgt * 0.42, 0, 0, 6.29); ctx.fill();
  if (sp.pattern === 'bars') {
    ctx.fillStyle = sp.fin; ctx.globalAlpha = alpha * 0.55;
    for (let i = 0; i < 4; i++) ctx.fillRect(-len * 0.3 + i * len * 0.17, -hgt * 0.62, len * 0.07, hgt * 1.24);
  } else if (sp.pattern === 'stripe') {
    ctx.fillStyle = sp.fin; ctx.globalAlpha = alpha * 0.7;
    ctx.fillRect(-len * 0.5, -hgt * 0.1, len, hgt * 0.2);
  } else if (sp.pattern === 'spots' || sp.pattern === 'plates') {
    ctx.fillStyle = sp.fin; ctx.globalAlpha = alpha * 0.6;
    for (let i = 0; i < 9; i++) {
      const px = -len * 0.36 + (i % 5) * len * 0.17, py = (i < 5 ? -1 : 1) * hgt * 0.24;
      ctx.beginPath(); ctx.arc(px, py, size * 0.09, 0, 6.29); ctx.fill();
    }
  } else if (sp.pattern === 'patches') {
    ctx.fillStyle = sp.fin; ctx.globalAlpha = alpha * 0.9;
    ctx.beginPath(); ctx.ellipse(-len * 0.12, -hgt * 0.22, len * 0.17, hgt * 0.3, 0.4, 0, 6.29); ctx.fill();
    ctx.beginPath(); ctx.ellipse(len * 0.22, hgt * 0.14, len * 0.13, hgt * 0.24, -0.3, 0, 6.29); ctx.fill();
  } else if (sp.pattern === 'glow' || sp.pattern === 'moon') {
    ctx.shadowColor = sp.fin; ctx.shadowBlur = 16;
    ctx.fillStyle = sp.fin; ctx.globalAlpha = alpha * 0.85;
    ctx.beginPath(); ctx.arc(len * 0.08, -hgt * 0.12, size * 0.2, 0, 6.29); ctx.fill();
    ctx.shadowBlur = 0;
  }
  ctx.restore();
  // dorsal + pectoral fins
  ctx.globalAlpha = alpha;
  ctx.fillStyle = sp.fin;
  ctx.beginPath();
  ctx.moveTo(-len * 0.16, -hgt * 0.5); ctx.lineTo(len * 0.06, -hgt * 0.86); ctx.lineTo(len * 0.2, -hgt * 0.46);
  ctx.closePath(); ctx.fill();
  ctx.beginPath();
  ctx.moveTo(len * 0.14, hgt * 0.18); ctx.lineTo(len * 0.02, hgt * 0.62); ctx.lineTo(len * 0.3, hgt * 0.34);
  ctx.closePath(); ctx.fill();
  if (sp.whiskers) {
    ctx.strokeStyle = sp.belly; ctx.lineWidth = Math.max(1.4, size * 0.045);
    for (const s of [-1, 1]) {
      ctx.beginPath(); ctx.moveTo(len * 0.46, s * hgt * 0.08);
      ctx.quadraticCurveTo(len * 0.72, s * hgt * 0.34, len * 0.86, s * hgt * 0.2); ctx.stroke();
    }
  }
  // eye + gill
  ctx.fillStyle = '#12222e';
  ctx.beginPath(); ctx.arc(len * 0.34, -hgt * 0.14, Math.max(2, size * 0.085), 0, 6.29); ctx.fill();
  ctx.fillStyle = '#fff';
  ctx.beginPath(); ctx.arc(len * 0.37, -hgt * 0.18, Math.max(0.8, size * 0.03), 0, 6.29); ctx.fill();
  ctx.strokeStyle = 'rgba(10,26,38,.35)'; ctx.lineWidth = Math.max(1.2, size * 0.04);
  ctx.beginPath(); ctx.arc(len * 0.24, 0, hgt * 0.4, -1.1, 1.1); ctx.stroke();
  ctx.restore();
}

function drawPine(x, baseY, h, color) {
  ctx.fillStyle = color;
  ctx.fillRect(x - 2.5, baseY - h * 0.16, 5, h * 0.16);
  for (let i = 0; i < 3; i++) {
    const w = h * (0.42 - i * 0.1), y = baseY - h * (0.12 + i * 0.27);
    ctx.beginPath();
    ctx.moveTo(x - w / 2, y); ctx.lineTo(x, y - h * 0.42); ctx.lineTo(x + w / 2, y);
    ctx.closePath(); ctx.fill();
  }
}

function drawScene() {
  const pal = skyPalette();
  const sky = ctx.createLinearGradient(0, 0, 0, SURFACE);
  sky.addColorStop(0, pal.top); sky.addColorStop(0.62, pal.mid); sky.addColorStop(1, pal.low);
  ctx.fillStyle = sky; ctx.fillRect(0, 0, W, SURFACE + 2);
  // sun on its arc + glow
  const sunA = Math.PI * (1 - clamp(G.dayT, 0.02, 0.98));
  const sunX = 640 + Math.cos(sunA) * 520, sunY = SURFACE - 26 - Math.sin(sunA) * 300;
  const glow = ctx.createRadialGradient(sunX, sunY, 4, sunX, sunY, 150);
  glow.addColorStop(0, pal.sun); glow.addColorStop(0.25, 'rgba(255,220,160,.45)'); glow.addColorStop(1, 'rgba(255,220,160,0)');
  ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(sunX, sunY, 150, 0, 6.29); ctx.fill();
  ctx.fillStyle = pal.sun; ctx.beginPath(); ctx.arc(sunX, sunY, 30, 0, 6.29); ctx.fill();
  // clouds
  ctx.fillStyle = 'rgba(255,255,255,.82)';
  for (const c of G.clouds) {
    ctx.beginPath();
    ctx.ellipse(c.x, c.y, 52 * c.s, 17 * c.s, 0, 0, 6.29);
    ctx.ellipse(c.x - 34 * c.s, c.y + 6 * c.s, 34 * c.s, 13 * c.s, 0, 0, 6.29);
    ctx.ellipse(c.x + 36 * c.s, c.y + 5 * c.s, 38 * c.s, 14 * c.s, 0, 0, 6.29);
    ctx.fill();
  }
  // birds
  ctx.strokeStyle = 'rgba(24,38,54,.8)'; ctx.lineWidth = 2.4; ctx.lineCap = 'round';
  for (const b of G.birds) {
    const flap = Math.sin(G.time * 9 + b.ph) * 6;
    ctx.beginPath();
    ctx.moveTo(b.x - 11, b.y + flap); ctx.quadraticCurveTo(b.x - 3, b.y - 4, b.x, b.y);
    ctx.quadraticCurveTo(b.x + 3, b.y - 4, b.x + 11, b.y + flap);
    ctx.stroke();
  }
  // mountains + far treeline
  ctx.fillStyle = 'rgba(70,96,128,.55)';
  ctx.beginPath(); ctx.moveTo(0, SURFACE);
  const peaks = [[0, 330], [150, 238], [300, 322], [470, 205], [640, 318], [810, 232], [980, 330], [1130, 248], [1280, 336]];
  for (const [x, y] of peaks) ctx.lineTo(x, y);
  ctx.lineTo(W, SURFACE); ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,.75)';
  for (const [x, y] of peaks.slice(1, -1)) {
    ctx.beginPath(); ctx.moveTo(x - 17, y + 24); ctx.lineTo(x, y); ctx.lineTo(x + 17, y + 24);
    ctx.lineTo(x + 6, y + 15); ctx.lineTo(x, y + 22); ctx.lineTo(x - 7, y + 14); ctx.closePath(); ctx.fill();
  }
  ctx.fillStyle = 'rgba(38,74,66,.85)';
  ctx.beginPath(); ctx.moveTo(0, SURFACE);
  for (let x = 0; x <= W; x += 64) ctx.lineTo(x, SURFACE - 34 - Math.sin(x * 0.011) * 17);
  ctx.lineTo(W, SURFACE); ctx.closePath(); ctx.fill();
  for (let i = 0; i < 30; i++) {
    const x = (i * 173) % 1300 - 10;
    drawPine(x, SURFACE - 8, 44 + ((i * 37) % 40), 'rgba(26,58,52,.92)');
  }

  // water body
  const water = ctx.createLinearGradient(0, SURFACE, 0, H);
  water.addColorStop(0, pal.water); water.addColorStop(1, pal.deep);
  ctx.fillStyle = water; ctx.fillRect(0, SURFACE, W, H - SURFACE);
  // sun glitter path
  ctx.save(); ctx.globalAlpha = 0.35; ctx.fillStyle = pal.sun;
  for (let i = 0; i < 26; i++) {
    const y = SURFACE + 8 + i * 9.5;
    const wob = Math.sin(G.time * 2.2 + i * 1.7) * (6 + i * 1.6);
    ctx.fillRect(sunX - 26 - i * 2.4 + wob, y, 52 + i * 4.8, 2.6);
  }
  ctx.restore();
  // surface wave lines
  ctx.strokeStyle = 'rgba(230,248,255,.5)'; ctx.lineWidth = 2;
  for (let row = 0; row < 3; row++) {
    ctx.beginPath();
    for (let x = 300; x <= W; x += 26) {
      const y = SURFACE + 3 + row * 13 + Math.sin(G.time * 1.8 + x * 0.03 + row * 2) * 2.2;
      if (x === 300) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.globalAlpha = 0.55 - row * 0.16; ctx.stroke(); ctx.globalAlpha = 1;
  }
  // lake bed, rocks, weed
  ctx.fillStyle = 'rgba(16,40,52,.85)';
  ctx.beginPath(); ctx.moveTo(300, H);
  for (let x = 300; x <= W; x += 80) ctx.lineTo(x, H - 26 - Math.sin(x * 0.017) * 15);
  ctx.lineTo(W, H); ctx.closePath(); ctx.fill();
  for (let i = 0; i < 16; i++) {
    const x = 350 + ((i * 211) % 900), base = H - 14 - ((i * 53) % 30);
    ctx.strokeStyle = 'rgba(52,140,110,.75)'; ctx.lineWidth = 4; ctx.lineCap = 'round';
    for (let s = -1; s <= 1; s++) {
      ctx.beginPath(); ctx.moveTo(x + s * 7, base);
      ctx.quadraticCurveTo(x + s * 12 + Math.sin(G.time * 1.4 + i) * 6, base - 34, x + s * 9 + Math.sin(G.time * 1.4 + i + 1) * 10, base - 58 - (i % 3) * 13);
      ctx.stroke();
    }
  }
  ctx.fillStyle = 'rgba(90,104,116,.9)';
  for (let i = 0; i < 8; i++) {
    const x = 400 + ((i * 317) % 840), y = H - 26 - ((i * 41) % 26);
    ctx.beginPath(); ctx.ellipse(x, y, 26 + (i % 3) * 11, 13 + (i % 2) * 6, 0, 0, 6.29); ctx.fill();
  }
  // ambient fish shadows
  for (const f of G.ambient)
    drawFishShape(f.x, f.y + Math.sin(G.time * 1.6 + f.ph) * 6, f.size, f.sp, f.dir, 0.34, f.ph);
  // lily pads
  for (let i = 0; i < 6; i++) {
    const x = 470 + ((i * 263) % 740), y = SURFACE + 9 + (i % 3) * 8;
    ctx.fillStyle = 'rgba(62,148,92,.95)';
    ctx.beginPath(); ctx.ellipse(x, y, 25, 7, 0, 0.35, 5.95); ctx.lineTo(x, y); ctx.closePath(); ctx.fill();
    if (i % 2 === 0) { ctx.fillStyle = '#f2a7c3'; ctx.beginPath(); ctx.arc(x + 9, y - 4, 5, 0, 6.29); ctx.fill(); }
  }
  // golden sweet spot
  if (['aim', 'charge'].includes(G.mode)) {
    const pulse = 1 + Math.sin(G.time * 3.4) * 0.1;
    ctx.strokeStyle = 'rgba(255,217,77,.95)'; ctx.lineWidth = 3;
    for (const k of [1, 0.66, 0.36]) {
      ctx.globalAlpha = 0.9 - k * 0.35;
      ctx.beginPath(); ctx.ellipse(G.sweet.x, SURFACE + 5, G.sweet.r * k * pulse, G.sweet.r * k * 0.24 * pulse, 0, 0, 6.29); ctx.stroke();
    }
    ctx.globalAlpha = 1;
    shadowText('✦', G.sweet.x, SURFACE - 30 + Math.sin(G.time * 3.4) * 4, 24, '#ffd94d', 'center');
  }
  // ripples
  for (const r of G.ripples) {
    ctx.strokeStyle = `rgba(225,246,255,${0.65 * (1 - r.t / r.life)})`; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.ellipse(r.x, r.y, r.r, r.r * 0.26, 0, 0, 6.29); ctx.stroke();
  }
  drawDockAndAngler();
  drawLineAndTackle();
  // particles + popups
  for (const p of G.particles) {
    const a = 1 - p.t / p.life;
    ctx.fillStyle = `${p.color}${a.toFixed(2)})`;
    if (p.star) {
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(G.time * 3 + p.x);
      ctx.fillRect(-p.r * 1.7, -p.r * 0.45, p.r * 3.4, p.r * 0.9);
      ctx.fillRect(-p.r * 0.45, -p.r * 1.7, p.r * 0.9, p.r * 3.4);
      ctx.restore();
    } else { ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 6.29); ctx.fill(); }
  }
  for (const p of G.popups) {
    ctx.globalAlpha = clamp(1.4 - p.t / p.life, 0, 1);
    shadowText(p.text, p.x, p.y, p.size, p.color, 'center');
    ctx.globalAlpha = 1;
  }
}

function drawDockAndAngler() {
  // shore + dock
  ctx.fillStyle = '#4a6b4f';
  ctx.beginPath(); ctx.moveTo(0, SURFACE + 26); ctx.quadraticCurveTo(180, SURFACE - 6, 330, SURFACE + 14);
  ctx.lineTo(330, H); ctx.lineTo(0, H); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#3c5a42';
  ctx.beginPath(); ctx.moveTo(0, SURFACE + 70); ctx.quadraticCurveTo(170, SURFACE + 40, 330, SURFACE + 60);
  ctx.lineTo(330, H); ctx.lineTo(0, H); ctx.closePath(); ctx.fill();
  drawPine(52, SURFACE + 4, 168, '#23473c');
  drawPine(108, SURFACE + 12, 122, '#2a5446');
  // dock planks
  ctx.fillStyle = '#7a5a38';
  for (let i = 0; i < 7; i++) ctx.fillRect(96 + i * 37, SURFACE - 34, 34, 11);
  ctx.fillStyle = '#65492c';
  ctx.fillRect(112, SURFACE - 24, 12, 74); ctx.fillRect(318, SURFACE - 24, 12, 84);
  ctx.fillStyle = 'rgba(0,0,0,.18)';
  for (let i = 0; i < 7; i++) ctx.fillRect(96 + i * 37, SURFACE - 26, 34, 3);
  // bucket + tackle box
  ctx.fillStyle = '#b8433a'; rrect(150, SURFACE - 62, 34, 30, 4); ctx.fill();
  ctx.fillStyle = '#8f312b'; ctx.fillRect(150, SURFACE - 62, 34, 7);
  if (G.catches > 0) drawFishShape(167, SURFACE - 66, 13, SPECIES[1], 1, 1, 2);
  ctx.fillStyle = '#2e6b7a'; rrect(104, SURFACE - 56, 40, 24, 4); ctx.fill();
  ctx.fillStyle = '#ffd94d'; ctx.fillRect(118, SURFACE - 47, 12, 6);

  // angler (side view, facing right)
  const bob = Math.sin(G.time * 2) * 1.6;
  const ax = 226, ay = SURFACE - 34 + bob; // feet
  ctx.strokeStyle = '#33424f'; ctx.lineWidth = 11; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(ax - 4, ay - 52); ctx.lineTo(ax - 10, ay - 4); ctx.stroke(); // back leg
  ctx.beginPath(); ctx.moveTo(ax + 6, ay - 52); ctx.lineTo(ax + 16, ay - 4); ctx.stroke(); // front leg
  ctx.fillStyle = '#22303c';
  ctx.fillRect(ax - 20, ay - 8, 20, 8); ctx.fillRect(ax + 8, ay - 8, 21, 8); // boots
  ctx.fillStyle = '#d9622b'; // jacket
  rrect(ax - 17, ay - 108, 38, 62, 13); ctx.fill();
  ctx.fillStyle = '#b84e20'; ctx.fillRect(ax - 17, ay - 62, 38, 8);
  ctx.fillStyle = '#f0c297'; // head
  ctx.beginPath(); ctx.arc(ax + 4, ay - 126, 17, 0, 6.29); ctx.fill();
  ctx.fillStyle = '#5a3d24'; // beard
  ctx.beginPath(); ctx.arc(ax + 12, ay - 117, 10, 0.2, 2.6); ctx.fill();
  ctx.fillStyle = '#2e6b7a'; // cap
  ctx.beginPath(); ctx.arc(ax + 3, ay - 133, 17.5, Math.PI, 6.29); ctx.fill();
  ctx.fillRect(ax + 8, ay - 136, 24, 6);
  ctx.fillStyle = '#12222e';
  ctx.beginPath(); ctx.arc(ax + 13, ay - 128, 2.4, 0, 6.29); ctx.fill();
  // arms to rod grip
  ctx.strokeStyle = '#d9622b'; ctx.lineWidth = 10;
  ctx.beginPath(); ctx.moveTo(ax + 12, ay - 96); ctx.lineTo(ROD.x + 2, ROD.y + bob); ctx.stroke();
  ctx.strokeStyle = '#c25524';
  ctx.beginPath(); ctx.moveTo(ax + 8, ay - 84); ctx.lineTo(ROD.x - 16, ROD.y + 14 + bob); ctx.stroke();
  ctx.fillStyle = '#f0c297';
  ctx.beginPath(); ctx.arc(ROD.x + 2, ROD.y + bob, 6.5, 0, 6.29); ctx.fill();
  // rod with bend
  const tip = rodTip();
  ctx.strokeStyle = '#4c3722'; ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(ROD.x - 26, ROD.y + 20 + bob);
  ctx.quadraticCurveTo(ROD.x + 74, ROD.y - 66 + tip.bend * 60, tip.x, tip.y + bob);
  ctx.stroke();
  ctx.strokeStyle = '#8a6a48'; ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(ROD.x - 26, ROD.y + 20 + bob);
  ctx.quadraticCurveTo(ROD.x + 74, ROD.y - 66 + tip.bend * 60, tip.x, tip.y + bob);
  ctx.stroke();
  // reel
  ctx.fillStyle = '#9aa3ad'; ctx.beginPath(); ctx.arc(ROD.x + 8, ROD.y + 16 + bob, 9, 0, 6.29); ctx.fill();
  ctx.fillStyle = '#5c666f'; ctx.beginPath(); ctx.arc(ROD.x + 8, ROD.y + 16 + bob, 4, 0, 6.29); ctx.fill();
}

function drawLineAndTackle() {
  const tip = rodTip();
  ctx.strokeStyle = 'rgba(240,250,255,.85)'; ctx.lineWidth = 1.6;
  if (G.mode === 'flight' && G.lure) {
    ctx.beginPath(); ctx.moveTo(tip.x, tip.y);
    ctx.quadraticCurveTo((tip.x + G.lure.x) / 2, Math.min(tip.y, G.lure.y) - 26, G.lure.x, G.lure.y);
    ctx.stroke();
    ctx.fillStyle = '#ffd94d'; ctx.beginPath(); ctx.arc(G.lure.x, G.lure.y, 5, 0, 6.29); ctx.fill();
    ctx.fillStyle = '#e4572e'; ctx.beginPath(); ctx.arc(G.lure.x, G.lure.y, 2.4, 0, 6.29); ctx.fill();
  }
  if ((G.mode === 'wait' || G.mode === 'bite') && G.bobber) {
    const dip = G.mode === 'bite' ? 15 : G.wait.nibbleDip > 0 ? Math.sin((0.42 - G.wait.nibbleDip) / 0.42 * Math.PI) * 8 : Math.sin(G.time * 2.4) * 2.4;
    const by = SURFACE + dip;
    // approaching fish shadow
    const ap = G.wait.approach;
    const fx = G.bobber.x + (1 - ap) * 190 * (G.fish.zone === 0 ? -0.4 : 1);
    drawFishShape(fx, SURFACE + 62 + Math.sin(G.time * 2.2) * 6, 21 + G.fish.sp.fight * 9, G.fish.sp, fx > G.bobber.x ? -1 : 1, 0.4 + ap * 0.4, 1);
    ctx.beginPath(); ctx.moveTo(tip.x, tip.y);
    ctx.quadraticCurveTo((tip.x + G.bobber.x) / 2, SURFACE - 66, G.bobber.x, by);
    ctx.stroke();
    // bobber
    ctx.fillStyle = '#f4f1e6'; ctx.beginPath(); ctx.arc(G.bobber.x, by, 9, 0, 6.29); ctx.fill();
    ctx.fillStyle = '#d93a2b'; ctx.beginPath(); ctx.arc(G.bobber.x, by, 9, Math.PI, 6.29); ctx.fill();
    ctx.fillRect(G.bobber.x - 1.6, by - 17, 3.2, 9);
    if (G.mode === 'bite') {
      const pulse = 1 + Math.sin(G.time * 18) * 0.14;
      ctx.save(); ctx.translate(G.bobber.x, by - 58); ctx.scale(pulse, pulse);
      shadowText('!', 0, 0, 52, '#ffd94d', 'center');
      ctx.restore();
      shadowText('PRESS!', G.bobber.x, by - 98, 27, '#ffffff', 'center');
    }
  }
  if (G.mode === 'fight' && G.fight) {
    const f = G.fight;
    const taut = f.tension / 100;
    ctx.strokeStyle = taut > 0.82 ? 'rgba(255,120,110,.95)' : 'rgba(240,250,255,.9)';
    ctx.lineWidth = 1.6 + taut * 1.2;
    ctx.beginPath(); ctx.moveTo(tip.x, tip.y);
    ctx.quadraticCurveTo((tip.x + f.fishX) / 2, lerp(SURFACE - 40, Math.min(tip.y, f.fishY) - 10, taut), f.fishX, f.fishY - 8);
    ctx.stroke();
    const shakeX = f.telegraph > 0 ? Math.sin(G.time * 42) * 4 : 0;
    drawFishShape(f.fishX + shakeX, f.fishY, 24 + G.fish.sp.fight * 13, G.fish.sp, -1, 0.96, 3);
    if (f.telegraph > 0) shadowText('IT\'S ABOUT TO RUN!', f.fishX, SURFACE - 66, 25, '#ffb37a', 'center');
    if (f.surging > 0) shadowText('SURGE — EASE OFF!', f.fishX, SURFACE - 66, 27, '#ff8a7a', 'center');
  }
  // aim guide
  if (G.mode === 'aim' || G.mode === 'charge') {
    const p = G.mode === 'charge' ? G.power : 46;
    const speed = 400 + p * 6.1;
    let x = tip.x, y = tip.y, vx = Math.cos(G.aim) * speed, vy = -Math.sin(G.aim) * speed;
    ctx.fillStyle = 'rgba(255,255,255,.75)';
    for (let i = 0; i < 42; i++) {
      const dt = 0.055;
      vy += 900 * dt; vx += G.weather.wind * 26 * dt; x += vx * dt; y += vy * dt;
      if (y > SURFACE) break;
      if (i % 2 === 0) { ctx.globalAlpha = 0.95 - i * 0.014; ctx.beginPath(); ctx.arc(x, y, 4.6, 0, 6.29); ctx.fill(); }
    }
    ctx.globalAlpha = 1;
  }
}

function panel(x, y, w, h, alpha = 0.88) {
  ctx.fillStyle = `rgba(10,26,38,${alpha})`;
  rrect(x, y, w, h, 18); ctx.fill();
  ctx.strokeStyle = 'rgba(180,220,240,.35)'; ctx.lineWidth = 2; ctx.stroke();
}
function drawHUD() {
  if (G.mode === 'title') return;
  panel(18, 14, 560, 64, 0.72);
  text(`DAY ${G.day}/3`, 38, 38, 25, '#ffd94d', 'left', 800);
  text(clockText(), 152, 38, 22, '#cfe8f5');
  text(G.weather.name + (G.weather.wind ? ` ${G.weather.wind > 0 ? '→' : '←'}` : ''), 228, 38, 18, '#9fc6da');
  // day progress
  ctx.fillStyle = 'rgba(255,255,255,.18)'; rrect(38, 58, 330, 9, 5); ctx.fill();
  const grad = ctx.createLinearGradient(38, 0, 368, 0);
  grad.addColorStop(0, '#f2b880'); grad.addColorStop(0.5, '#ffe9a8'); grad.addColorStop(1, '#e88a52');
  ctx.fillStyle = grad; rrect(38, 58, 330 * clamp(G.dayT, 0, 1), 9, 5); ctx.fill();
  text('☀', 38 + 330 * clamp(G.dayT, 0, 1), 62, 17, '#fff', 'center');
  text(`SCORE ${G.score}`, 392, 38, 24, '#ffffff', 'left', 800);
  text(`/ ${QUOTA}`, 392, 62, 16, G.score >= QUOTA ? '#7fd08a' : '#9fc6da');
  panel(1052, 14, 210, 64, 0.72);
  text(`🪙 ${G.coins}`, 1072, 38, 24, '#ffd94d', 'left', 800);
  text(`🐟 ${G.catches} caught`, 1072, 62, 17, '#cfe8f5');
  if (G.combo >= 2) shadowText(`COMBO ×${G.combo} 🔥`, 1157, 100, 26, '#ffb37a', 'center');
  if (G.legend) shadowText('☾ MOON KOI CAUGHT ☾', 640, 78, 19, '#e8eeff', 'center');
  text('J journal · P pause · M mute', 1262, 700, 15, 'rgba(220,240,250,.75)', 'right', 600);

  // context prompt
  const prompts = {
    aim: 'Move mouse / A·D to aim — HOLD to charge your cast',
    charge: 'Release to cast! Land in the golden rings for a sweet spot',
    flight: '…',
    wait: 'Watch the bobber… nibbles are fakes. Strike only on the plunge!',
    bite: 'NOW!',
    fight: G.holding ? 'Reeling… watch the tension!' : 'HOLD to reel — release to ease the tension',
    caught: 'Press / click to keep fishing',
    shop: 'Choose tackle: click a card or press 1 · 2 · 3 — Enter to skip',
  };
  const prompt = prompts[G.mode];
  if (prompt && G.mode !== 'flight') {
    ctx.font = '700 21px "Segoe UI", system-ui, sans-serif';
    const w = ctx.measureText(prompt).width + 44;
    panel(640 - w / 2, 652, w, 42, 0.78);
    text(prompt, 640, 674, 21, '#eaf6fc', 'center');
  }
  if (G.msgT > 0 && G.msg) shadowText(G.msg, 640, 118, 27, '#ffffff', 'center');

  // power meter
  if (G.mode === 'charge') {
    const x = 300, y = 560, w = 340, h = 26;
    panel(x - 14, y - 40, w + 28, 84, 0.8);
    text('CAST POWER', x, y - 20, 17, '#9fc6da');
    ctx.fillStyle = 'rgba(255,255,255,.16)'; rrect(x, y, w, h, 8); ctx.fill();
    const pg = ctx.createLinearGradient(x, 0, x + w, 0);
    pg.addColorStop(0, '#7fd08a'); pg.addColorStop(0.65, '#ffd94d'); pg.addColorStop(1, '#ff8a5c');
    ctx.fillStyle = pg; rrect(x, y, w * G.power / 100, h, 8); ctx.fill();
    text(`${Math.round(G.power)}%`, x + w + 8, y + h / 2, 20, '#fff', 'left', 800);
  }
  // fight gauges
  if (G.mode === 'fight' && G.fight) {
    const f = G.fight;
    const x = 1176, y = 150, h = 340, w = 34;
    panel(x - 52, y - 52, 150, h + 118, 0.8);
    text('TENSION', x + w / 2, y - 30, 16, '#9fc6da', 'center', 800);
    ctx.fillStyle = 'rgba(255,255,255,.14)'; rrect(x, y, w, h, 9); ctx.fill();
    ctx.fillStyle = 'rgba(127,208,138,.4)'; // sweet reeling zone 34–88
    rrect(x, y + h * (1 - 0.88), w, h * 0.54, 6); ctx.fill();
    ctx.fillStyle = 'rgba(255,90,80,.5)';
    rrect(x, y, w, h * 0.12, 6); ctx.fill();
    const th = h * f.tension / 100;
    ctx.fillStyle = f.tension > 88 ? '#ff5a50' : f.tension > 66 ? '#ffb37a' : '#7fd08a';
    rrect(x, y + h - th, w, th, 9); ctx.fill();
    text(`${Math.round(f.tension)}`, x + w / 2, y + h + 22, 20, '#fff', 'center', 800);
    text('DISTANCE', x + w / 2, y + h + 48, 14, '#9fc6da', 'center', 800);
    ctx.fillStyle = 'rgba(255,255,255,.16)'; rrect(x - 34, y + h + 60, 102, 12, 6); ctx.fill();
    ctx.fillStyle = '#5ab0f0'; rrect(x - 34, y + h + 60, 102 * clamp(1 - f.dist / 110, 0, 1), 12, 6); ctx.fill();
    // fish stamina
    text(G.fish.sp.name, 640, 150, 24, RARITY[G.fish.sp.rarity].color, 'center', 800);
    ctx.fillStyle = 'rgba(255,255,255,.18)'; rrect(520, 168, 240, 11, 6); ctx.fill();
    ctx.fillStyle = f.stamina < 32 ? '#ffb37a' : '#7fd08a';
    rrect(520, 168, 240 * f.stamina / 100, 11, 6); ctx.fill();
    text(f.stamina < 32 ? 'TIRED — reel it in!' : 'fish stamina', 640, 192, 15, '#cfe8f5', 'center', 600);
  }
}

function drawTitle() {
  panel(56, 64, 640, 560, 0.86);
  shadowText('DUSKLINE', 96, 140, 84, '#ffd94d');
  text('— THE LAST CAST —', 100, 196, 27, '#9fd8e8', 'left', 800);
  text('Three days on a mountain lake. The festival quota is', 100, 246, 21, '#eaf6fc', 'left', 600);
  text(`${QUOTA} points — and a Moon Koi rises in the deep at dusk.`, 100, 274, 21, '#eaf6fc', 'left', 600);
  const rows = [
    ['🎯', 'Aim with mouse / A·D, HOLD to charge, release to cast.', 'Golden rings = sweet spot: faster bites, rarer fish.'],
    ['🫧', 'Nibbles are fakes. Strike only when the bobber PLUNGES.', 'A fast strike is a PERFECT HOOK worth ×1.5 points.'],
    ['🎣', 'Hold to reel, release when it surges.', 'Red tension snaps the line. Tire it out in the green.'],
    ['🌅', 'Dawn, midday and dusk bring different fish.', 'Deep casts + dusk = legends. Spend coins between days.'],
  ];
  rows.forEach(([icon, a, b], i) => {
    const y = 330 + i * 62;
    text(icon, 100, y, 30);
    text(a, 146, y - 12, 20, '#ffffff', 'left', 700);
    text(b, 146, y + 14, 17, '#9fc6da', 'left', 600);
  });
  const pulse = 1 + Math.sin(G.time * 3.2) * 0.03;
  ctx.save(); ctx.translate(376, 592); ctx.scale(pulse, pulse);
  ctx.fillStyle = '#e88a2e'; rrect(-190, -27, 380, 54, 27); ctx.fill();
  text('▶  CLICK OR PRESS SPACE TO FISH', 0, 1, 21, '#fff8ec', 'center', 800);
  ctx.restore();
  // species teaser row
  SPECIES.slice(0, 6).forEach((sp, i) => {
    drawFishShape(820 + (i % 3) * 150, 560 + Math.floor(i / 3) * 86, 24, sp, 1, 0.92, i * 1.3);
  });
  shadowText('13 species to discover — press J for the journal', 970, 492, 19, '#cfe8f5', 'center');
}

function drawCaught() {
  const c = G.card, sp = c.sp, rc = RARITY[sp.rarity];
  ctx.fillStyle = 'rgba(6,16,26,.45)'; ctx.fillRect(0, 0, W, H);
  const pop = clamp(c.t / 0.28, 0, 1), scale = 0.8 + 0.2 * (1 - Math.pow(1 - pop, 3));
  ctx.save(); ctx.translate(640, 360); ctx.scale(scale, scale); ctx.translate(-640, -360);
  panel(340, 128, 600, 452, 0.94);
  ctx.fillStyle = rc.color; rrect(340, 128, 600, 58, 18); ctx.fill();
  ctx.fillRect(340, 168, 600, 18);
  text(rc.label.toUpperCase() + (c.isNew ? '  ·  NEW SPECIES!' : ''), 640, 158, 26, '#12222e', 'center', 800);
  shadowText(sp.name, 640, 228, 46, '#ffffff', 'center');
  drawFishShape(640, 330, sp.long ? 58 : 74, sp, 1, 1, 0);
  if (c.perfect) shadowText('✦ PERFECT HOOK ×1.5 ✦', 640, 420, 22, '#ffd94d', 'center');
  const stats = [
    [`${c.weight.toFixed(2)} kg`, 'weight'],
    [`+${c.points}`, 'points'],
    [`+${c.coins} 🪙`, 'coins'],
    [`×${G.combo}`, 'combo'],
  ];
  stats.forEach(([v, label], i) => {
    const x = 448 + i * 128;
    text(v, x, 470, 30, '#ffd94d', 'center', 800);
    text(label, x, 498, 16, '#9fc6da', 'center', 600);
  });
  text(`Score ${G.score} / ${QUOTA}   ·   Day ${G.day} ${clockText()}`, 640, 540, 19, '#cfe8f5', 'center', 700);
  ctx.restore();
}

function drawShop() {
  ctx.fillStyle = 'rgba(6,16,26,.55)'; ctx.fillRect(0, 0, W, H);
  shadowText(`🌙  DAY ${G.day} COMPLETE`, 640, 96, 44, '#ffd94d', 'center');
  text(`Score ${G.score} / ${QUOTA} · ${G.catches} fish · 🪙 ${G.coins} coins — choose one upgrade`, 640, 140, 21, '#eaf6fc', 'center', 600);
  G.shop.forEach((item, i) => {
    const x = 196 + i * 308, y = 196, w = 276, h = 330;
    const afford = G.coins >= item.cost;
    panel(x, y, w, h, afford ? 0.94 : 0.75);
    text(item.icon, x + w / 2, y + 66, 54, afford ? '#ffd94d' : '#7a8894', 'center');
    text(item.name, x + w / 2, y + 128, 27, '#fff', 'center', 800);
    text(item.level ? `Level ${item.level} → ${item.level + 1}` : 'New tackle', x + w / 2, y + 160, 17, '#9fc6da', 'center', 600);
    // wrap desc
    const words = item.desc.split(' ');
    let line = '', ly = y + 198;
    ctx.font = '600 18px "Segoe UI", system-ui, sans-serif';
    for (const word of words) {
      if (ctx.measureText(`${line} ${word}`).width > w - 44) { text(line, x + w / 2, ly, 18, '#cfe8f5', 'center', 600); ly += 25; line = word; }
      else line = line ? `${line} ${word}` : word;
    }
    if (line) text(line, x + w / 2, ly, 18, '#cfe8f5', 'center', 600);
    ctx.fillStyle = afford ? '#e88a2e' : 'rgba(255,255,255,.14)';
    rrect(x + 48, y + h - 66, w - 96, 46, 23); ctx.fill();
    text(afford ? `🪙 ${item.cost}  ·  press ${i + 1}` : `🪙 ${item.cost} — too dear`, x + w / 2, y + h - 42, 19, '#fff8ec', 'center', 800);
    item.rect = { x, y, w, h };
  });
  text('Press Enter to skip and start the next dawn', 640, 586, 19, '#9fc6da', 'center', 600);
}

function drawJournal() {
  ctx.fillStyle = 'rgba(6,16,26,.72)'; ctx.fillRect(0, 0, W, H);
  panel(140, 52, 1000, 616, 0.96);
  shadowText('📖  ANGLER\'S JOURNAL', 640, 100, 36, '#ffd94d', 'center');
  const found = SPECIES.filter((s) => G.journal[s.id]).length;
  text(`${found} / ${SPECIES.length} species discovered`, 640, 136, 19, '#9fc6da', 'center', 600);
  SPECIES.forEach((sp, i) => {
    const col = i % 4, row = Math.floor(i / 4);
    const x = 196 + col * 244, y = 196 + row * 148;
    const entry = G.journal[sp.id];
    ctx.fillStyle = 'rgba(255,255,255,.06)'; rrect(x - 104, y - 58, 224, 132, 14); ctx.fill();
    drawFishShape(x, y - 14, 27, sp, 1, entry ? 1 : 0.16, i);
    text(entry ? sp.name : '???', x, y + 34, 18, entry ? RARITY[sp.rarity].color : '#5c707e', 'center', 800);
    text(entry ? `×${entry.count} · best ${entry.best.toFixed(2)} kg` : RARITY[sp.rarity].label, x, y + 58, 15, '#9fc6da', 'center', 600);
  });
  text('Press J or Esc to close', 640, 640, 17, '#9fc6da', 'center', 600);
}

function drawOver() {
  ctx.fillStyle = 'rgba(6,16,26,.55)'; ctx.fillRect(0, 0, W, H);
  const won = G.score >= QUOTA;
  panel(300, 84, 680, 552, 0.95);
  shadowText(won ? '🏆 FESTIVAL CHAMPION!' : '🌅 THE LAST CAST', 640, 152, 44, won ? '#ffd94d' : '#cfe8f5', 'center');
  text(won
    ? 'The quota is yours — the lake provides, and so did you.'
    : `The quota was ${QUOTA}. The lake keeps its secrets… this time.`, 640, 198, 20, '#eaf6fc', 'center', 600);
  if (G.legend) text('☾ And you caught the Moon Koi. Legend status: earned. ☾', 640, 230, 20, '#e8eeff', 'center', 700);
  const found = SPECIES.filter((s) => G.journal[s.id]).length;
  const best = Object.entries(G.journal).sort((a, b) => b[1].best - a[1].best)[0];
  const bestSp = best ? SPECIES.find((s) => s.id === best[0]) : null;
  const rows = [
    ['Final score', `${G.score} / ${QUOTA}`],
    ['Fish caught', `${G.catches}  (${found}/${SPECIES.length} species)`],
    ['Perfect hooks', `${G.perfects}`],
    ['Best combo', `×${G.bestCombo}`],
    ['Escaped / snapped', `${G.escapes} / ${G.snaps}`],
    ['Heaviest catch', bestSp ? `${bestSp.name} · ${best[1].best.toFixed(2)} kg` : '—'],
    ['Coins left', `🪙 ${G.coins}`],
  ];
  rows.forEach(([k, v], i) => {
    const y = 282 + i * 44;
    text(k, 420, y, 21, '#9fc6da', 'left', 600);
    text(v, 860, y, 21, '#ffffff', 'right', 800);
  });
  if (bestSp) drawFishShape(640, 282 + rows.length * 44 + 6, 30, bestSp, 1, 1, 1);
  const pulse = 1 + Math.sin(G.time * 3.2) * 0.03;
  ctx.save(); ctx.translate(640, 596); ctx.scale(pulse, pulse);
  ctx.fillStyle = '#e88a2e'; rrect(-170, -25, 340, 50, 25); ctx.fill();
  text('↻  FISH AGAIN (R / CLICK)', 0, 1, 20, '#fff8ec', 'center', 800);
  ctx.restore();
}

function draw() {
  ctx.save();
  if (G.shake > 0) ctx.translate(rr(-G.shake, G.shake) * 0.4, rr(-G.shake, G.shake) * 0.4);
  drawScene();
  ctx.restore();
  drawHUD();
  if (G.mode === 'title') drawTitle();
  if (G.mode === 'caught' && G.card) drawCaught();
  if (G.mode === 'shop' && G.shop) drawShop();
  if (G.mode === 'over') drawOver();
  if (G.showJournal) drawJournal();
  if (G.paused) {
    ctx.fillStyle = 'rgba(6,16,26,.6)'; ctx.fillRect(0, 0, W, H);
    shadowText('⏸ PAUSED', 640, 330, 52, '#fff', 'center');
    text('Press P to keep fishing', 640, 384, 21, '#cfe8f5', 'center', 600);
  }
}

// ---------- input ----------
function canvasPos(e) {
  const rect = canvas.getBoundingClientRect();
  return { x: (e.clientX - rect.left) / rect.width * W, y: (e.clientY - rect.top) / rect.height * H };
}
canvas.addEventListener('pointermove', (e) => {
  if (G.mode === 'aim' || G.mode === 'charge') {
    const p = canvasPos(e);
    G.aim = clamp(Math.atan2(ROD.y - p.y, Math.max(60, p.x - ROD.x)), 0.28, 1.22);
  }
});
canvas.addEventListener('pointerdown', (e) => {
  canvas.focus();
  unlockAudio();
  const p = canvasPos(e);
  if (G.mode === 'shop' && G.shop) {
    const i = G.shop.findIndex((s) => s.rect && p.x >= s.rect.x && p.x <= s.rect.x + s.rect.w && p.y >= s.rect.y && p.y <= s.rect.y + s.rect.h);
    if (i >= 0) { buyUpgrade(i); return; }
  }
  G.holding = true;
  pressAction();
});
window.addEventListener('pointerup', () => {
  G.holding = false;
  if (G.mode === 'charge') releaseCast();
});
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
const keys = {};
window.addEventListener('keydown', (e) => {
  if (e.repeat) { if (e.code === 'Space') e.preventDefault(); return; }
  keys[e.code] = true;
  unlockAudio();
  if (e.code === 'Space') { e.preventDefault(); G.holding = true; pressAction(); }
  else if (e.code === 'KeyM') say(toggleMute() ? 'Sound off 🔇' : 'Sound on 🔊', 1.4);
  else if (e.code === 'KeyP' || e.code === 'Escape') {
    if (G.showJournal) G.showJournal = false;
    else if (!['title', 'over', 'shop'].includes(G.mode)) G.paused = !G.paused;
  }
  else if (e.code === 'KeyJ' || e.code === 'Tab') { e.preventDefault(); G.showJournal = !G.showJournal; }
  else if (e.code === 'KeyR' && G.mode === 'over') startRun();
  else if (G.mode === 'shop') {
    if (e.code === 'Digit1') buyUpgrade(0);
    else if (e.code === 'Digit2') buyUpgrade(1);
    else if (e.code === 'Digit3') buyUpgrade(2);
    else if (e.code === 'Enter') nextDay();
  }
});
window.addEventListener('keyup', (e) => {
  keys[e.code] = false;
  if (e.code === 'Space') { G.holding = false; if (G.mode === 'charge') releaseCast(); }
});

// ---------- screenshot staging (?shot=...) ----------
function stageShot(name) {
  resetRun();
  if (name === 'title') { G.mode = 'title'; G.dayT = 0.86; return; }
  G.day = 2; G.dayT = 0.8; G.score = 1470; G.coins = 96; G.catches = 9; G.combo = 3;
  G.journal = { minnow: { count: 3, best: 0.24 }, trout: { count: 2, best: 1.8 }, bass: { count: 2, best: 2.9 }, koi: { count: 1, best: 1.6 }, pike: { count: 1, best: 4.2 } };
  if (name === 'cast') {
    G.mode = 'charge'; G.charging = true; G.power = 68; G.aim = 0.82;
    G.sweet = { x: 930, r: 74 };
    say('Day 2 — dusk is coming. The deep shelf wakes up…', 9);
  } else if (name === 'fight') {
    const sp = SPECIES.find((s) => s.id === 'pike');
    G.fish = { sp, weight: 4.6, wFrac: 0.62, zone: 2, perfect: true };
    G.bobber = { x: 900, y: SURFACE, dip: 0 };
    G.fight = { dist: 58, tension: 64, stamina: 46, surgeIn: 9, surging: 0, telegraph: 0, jumpT: 9, jumping: 0.34, fishX: 336 + 58 * 8.55, fishY: SURFACE - 22 };
    G.mode = 'fight'; G.holding = true;
    say('Perfect hook! Hold to reel — ease off when it surges!', 9);
  } else if (name === 'caught') {
    const sp = SPECIES.find((s) => s.id === 'moonkoi');
    G.day = 3; G.dayT = 0.93; G.score = 2380; G.combo = 4; G.legend = true;
    G.card = { sp, weight: 3.42, points: 1280, coins: 116, perfect: true, isNew: true, t: 1 };
    G.journal.moonkoi = { count: 1, best: 3.42 };
    G.mode = 'caught';
  } else { G.mode = 'title'; }
}

// ---------- main loop ----------
const shot = params.get('shot');
if (shot) {
  stageShot(shot);
  let painted = 0;
  const paint = () => {
    G.time += 0.016;
    draw();
    painted++;
    if (painted < 3) requestAnimationFrame(paint);
    else window.__shotReady = true;
  };
  requestAnimationFrame(paint);
} else {
  let last = performance.now();
  const frame = (now) => {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (!G.paused && !G.showJournal) {
      if (keys.ArrowLeft || keys.KeyA) G.aim = clamp(G.aim + dt * 0.9, 0.28, 1.22);
      if (keys.ArrowRight || keys.KeyD) G.aim = clamp(G.aim - dt * 0.9, 0.28, 1.22);
      update(dt);
    }
    draw();
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}
window.__game = G;
announce('Duskline. Click or press Space to start fishing.');
