'use strict';

// ============================================================
// Catch the Dropped Pen (Slow-Mo Chaos)
// Vanilla HTML/CSS + Canvas 2D. Zero external assets.
// ============================================================

// ---------- Config ----------
const W = 960;
const H = 600;
const DESK_Y = 300;
const SAFE_X = 300;
const FLICK_MIN_SPEED = 1.0;
let state = 'start';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');

// Where the W x H scene sits in the window, in CSS pixels. Set by resize().
const view = { scale: 1, x: 0, y: 0, dpr: 1 };

// ---------- Object types ----------
const TYPES = {
  mug:      { g: 1500, drag: 0.55, rotSpeed: 0.8, fragile: true },
  stapler:  { g: 1200, drag: 0.5,  rotSpeed: 2.2, fragile: false },
  pen:      { g: 700,  drag: 0.95, rotSpeed: 9,   fragile: false },
  succulent:{ g: 1000, drag: 0.7, rotSpeed: 1.2, fragile: false },
  butter:   { g: 1100, drag: 0.6, rotSpeed: 4,   fragile: true },
  phone:    { g: 900,  drag: 0.8, rotSpeed: 3,   fragile: false },
  sticky:   { g: 800,  drag: 0.85, rotSpeed: 5, fragile: false }
};

const CAUSE_LINES = {
  mug: 'The mug died doing what it loved: ruining your laptop',
  butter: 'The butter was already on thin ice and it cracked.',
  default: 'An office relic hit the floor.'
};

function waveItemsFor(n) {
  const base = ['mug', 'stapler', 'pen'];
  if (n <= 1) return base;
  const extras = ['succulent', 'butter', 'phone', 'sticky'];
  const count = (n === 2) ? 3 : 4;
  return base.concat(extras.slice(0, count));
}

// ---------- Audio (Web Audio API, all synthesized) ----------
const AudioSys = {
  ctx: null,
  master: null,
  muted: false,
  ensure: function () {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.9;
      this.master.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
    return true;
  },
  setMuted: function (m) {
    this.muted = m;
    if (this.master) this.master.gain.value = m ? 0 : 0.9;
  }
};

let bedNodes = null;

function makeNoiseBuffer(dur) {
  const ctx = AudioSys.ctx;
  const len = Math.floor(ctx.sampleRate * dur);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  return buf;
}

function tone(freq, freqEnd, dur, type, peak, delay) {
  const ctx = AudioSys.ctx;
  if (!ctx || AudioSys.muted) return;
  delay = delay || 0;
  const t = ctx.currentTime + delay;
  const o = ctx.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (freqEnd && Math.abs(freqEnd - freq) > 0.001) {
    o.frequency.exponentialRampToValueAtTime(Math.max(1, freqEnd), t + dur);
  }
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g);
  g.connect(AudioSys.master);
  o.start(t);
  o.stop(t + dur + 0.05);
}

function playNoise(dur, filterType, freq, freqEnd, peak, delay) {
  const ctx = AudioSys.ctx;
  if (!ctx || AudioSys.muted) return;
  delay = delay || 0;
  const t = ctx.currentTime + delay;
  const src = ctx.createBufferSource();
  src.buffer = makeNoiseBuffer(dur);
  const f = ctx.createBiquadFilter();
  f.type = filterType;
  f.frequency.setValueAtTime(freq, t);
  if (freqEnd && Math.abs(freqEnd - freq) > 0.001) {
    f.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), t + dur);
  }
  const g = ctx.createGain();
  g.gain.setValueAtTime(peak, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(f);
  f.connect(g);
  g.connect(AudioSys.master);
  src.start(t);
  src.stop(t + dur + 0.05);
}

function startBed() {
  if (bedNodes || !AudioSys.ensure()) return;
  const ctx = AudioSys.ctx;
  // heartbeat
  const g = ctx.createGain();
  g.gain.value = 0.12;
  const o = ctx.createOscillator();
  o.type = 'sine';
  o.frequency.value = 55;
  o.connect(g);
  g.connect(AudioSys.master);
  const lfo = ctx.createOscillator();
  lfo.frequency.value = 0.7;
  const lg = ctx.createGain();
  lg.gain.value = 0.07;
  lfo.connect(lg);
  lg.connect(g.gain);
  o.start();
  lfo.start();
  // low-pass noise whoosh
  const src = ctx.createBufferSource();
  src.buffer = makeNoiseBuffer(1);
  src.loop = true;
  const f = ctx.createBiquadFilter();
  f.type = 'lowpass';
  f.frequency.value = 250;
  const ng = ctx.createGain();
  ng.gain.value = 0.05;
  src.connect(f);
  f.connect(ng);
  ng.connect(AudioSys.master);
  const lfo2 = ctx.createOscillator();
  lfo2.frequency.value = 0.5;
  const lg2 = ctx.createGain();
  lg2.gain.value = 0.03;
  lfo2.connect(lg2);
  lg2.connect(ng.gain);
  src.start();
  lfo2.start();
  bedNodes = { o: o, lfo: lfo, src: src, lfo2: lfo2 };
}

function stopBed() {
  if (!bedNodes || !AudioSys.ctx) return;
  try {
    bedNodes.o.stop();
    bedNodes.lfo.stop();
    bedNodes.src.stop();
    bedNodes.lfo2.stop();
  } catch (e) {}
  bedNodes = null;
}

function playThud() {
  tone(150, 55, 0.2, 'sine', 0.5);
  playNoise(0.15, 'lowpass', 300, 120, 0.2);
}
function playClink() {
  tone(900, 700, 0.08, 'square', 0.25);
  tone(1400, 1100, 0.08, 'square', 0.2);
  playNoise(0.1, 'bandpass', 2500, 1500, 0.25);
}
function playTap() {
  tone(1200, 900, 0.05, 'triangle', 0.3);
  playNoise(0.03, 'highpass', 3000, 3000, 0.2);
}
function playMiss() {
  tone(220, 120, 0.15, 'sine', 0.35);
}
function playShatter() {
  // glass-shatter noise bursts
  for (let i = 0; i < 6; i++) playNoise(0.12, 'bandpass', 3000, 900, 0.4, i * 0.06);
  // sad descending trombone / bass drop
  if (!AudioSys.ctx || AudioSys.muted) return;
  const ctx = AudioSys.ctx;
  const o = ctx.createOscillator();
  o.type = 'sawtooth';
  o.frequency.setValueAtTime(160, ctx.currentTime);
  o.frequency.exponentialRampToValueAtTime(45, ctx.currentTime + 0.9);
  const f = ctx.createBiquadFilter();
  f.type = 'lowpass';
  f.frequency.value = 700;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.4, ctx.currentTime);
  g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.95);
  o.connect(f);
  f.connect(g);
  g.connect(AudioSys.master);
  o.start();
  o.stop(ctx.currentTime + 1);
}
function playDing() {
  tone(880, 880, 0.12, 'sine', 0.35);
  tone(1174.66, 1174.66, 0.12, 'sine', 0.35, 0.08);
  tone(1567.98, 1567.98, 0.25, 'sine', 0.3, 0.16);
}
function playBat(type) {
  switch (type) {
    case 'mug': playThud(); break;
    case 'stapler': playClink(); break;
    case 'pen': playTap(); break;
    case 'butter': playThud(); break;
    case 'phone': playTap(); break;
    case 'sticky': playTap(); break;
    case 'succulent': playThud(); break;
    default: playThud();
  }
}

// ---------- Input ----------
const mouse = {
  x: W / 2,
  y: H * 0.55,
  vx: 0,
  vy: 0,
  down: false,
  speedSm: 0,
  lastX: null,
  lastY: null,
  lastMove: 0
};
let grabbedObj = null;

function canvasPos(e) {
  const r = canvas.getBoundingClientRect();
  return { x: (e.clientX - r.left - view.x) / view.scale, y: (e.clientY - r.top - view.y) / view.scale };
}

window.addEventListener('mousemove', function (e) {
  const p = canvasPos(e);
  if (mouse.lastX !== null) {
    const dx = p.x - mouse.lastX;
    const dy = p.y - mouse.lastY;
    const now = performance.now();
    const dt = Math.max(1, now - mouse.lastMove);
    const sp = Math.hypot(dx, dy) / dt;
    mouse.speedSm = mouse.speedSm * 0.6 + sp * 0.4;
    mouse.vx = dx;
    mouse.vy = dy;
  }
  mouse.lastX = p.x;
  mouse.lastY = p.y;
  mouse.lastMove = performance.now();
  mouse.x = p.x;
  mouse.y = p.y;
});

window.addEventListener('mousedown', function (e) {
  if (state !== 'play') return;
  if (e && e.target && e.target.id === 'mute-btn') return;
  AudioSys.ensure();
  const p = canvasPos(e);
  mouse.x = p.x;
  mouse.y = p.y;
  if (grabbedObj) { mouse.down = true; return; }
  const obj = findNearestObject(p.x, p.y, 70);
  if (obj) {
    if (mouse.speedSm > FLICK_MIN_SPEED) batObject(obj);
    else grabObject(obj);
  }
  mouse.down = true;
});

window.addEventListener('mouseup', function (e) {
  if (state !== 'play') return;
  if (e && e.target && e.target.id === 'mute-btn') return;
  if (grabbedObj) {
    const o = grabbedObj;
    grabbedObj = null;
    o.grabbed = false;
    // toss back onto the safe desk ledge (left / top-left)
    o.x = 120;
    o.y = DESK_Y;
    o.vx = 0;
    o.vy = 0;
    saveObject(o);
  }
  mouse.down = false;
});

window.addEventListener('keydown', function (e) {
  if (e.code === 'Space' || e.code === 'Enter') {
    e.preventDefault();
    if (state !== 'play') startGame();
  }
  if (e.code === 'KeyM') {
    AudioSys.setMuted(!AudioSys.muted);
  }
});

// ---------- Game state ----------
let wave = 1;
let score = 0;
let savedCount = 0;
let missedCount = 0;
let startTime = 0;
let timeScale = 0.30;
let objects = [];
let currentWaveTypes = [];
let resolvedThisWave = new Set();
let droplets = [];
let fxParts = [];
let floaters = [];
let nextId = 1;
let hitstopUntil = 0;
let shakeUntil = 0;
let shakeMag = 0;
let lastTime = 0;
let waveFlash = null;

function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }

function findNearestObject(x, y, radius) {
  let best = null;
  let bd = radius * radius;
  for (let i = objects.length - 1; i >= 0; i--) {
    const o = objects[i];
    if (o.grabbed) continue;
    const dx = o.x - x;
    const dy = o.y - y;
    const d = dx * dx + dy * dy;
    if (d < bd) { bd = d; best = o; }
  }
  return best;
}

function grabObject(o) {
  o.grabbed = true;
  grabbedObj = o;
  o.vx = 0;
  o.vy = 0;
  o.x = mouse.x;
  o.y = mouse.y;
}

function batObject(o) {
  let vx = mouse.vx * 0.9;
  let vy = -Math.abs(mouse.vy) * 0.9 - 120;
  vx = clamp(vx, -900, 900);
  vy = clamp(vy, -900, -1);
  o.vx = vx;
  o.vy = vy;
  playBat(o.type);
  triggerHitstop(80);
  triggerShake(5, 180);
}

function speedUp(amt) { timeScale = Math.min(1, timeScale + amt); }

function triggerHitstop(ms) { hitstopUntil = performance.now() + ms; }
function triggerShake(mag, ms) { shakeMag = mag; shakeUntil = performance.now() + ms; }

function addFloater(x, y, text) {
  floaters.push({ x: x, y: y, vy: -46, grav: 260, life: 1, text: text });
}
function updateFloaters(dt) {
  for (let i = floaters.length - 1; i >= 0; i--) {
    const f = floaters[i];
    f.vy += f.grav * dt;
    f.y += f.vy * dt;
    f.life -= dt;
    if (f.life <= 0) floaters.splice(i, 1);
  }
}
function drawFloaters(c) {
  for (const f of floaters) {
    const a = Math.max(0, Math.min(1, f.life));
    c.save();
    c.globalAlpha = a;
    c.font = 'bold 18px sans-serif';
    c.textAlign = 'center';
    c.lineWidth = 3;
    c.strokeStyle = 'rgba(0,0,0,0.6)';
    c.strokeText(f.text, f.x, f.y);
    c.fillStyle = '#fef08a';
    c.fillText(f.text, f.x, f.y);
    c.restore();
    c.globalAlpha = 1;
  }
}


function spawnObject(type) {
  const cfg = TYPES[type];
  const o = {
    id: nextId++,
    type: type,
    x: 40 + Math.random() * (W - 80),
    y: 50 + Math.random() * 40,
    vx: 0,
    vy: 0,
    rot: Math.random() * Math.PI * 2,
    vrot: cfg.rotSpeed * (0.5 + 0.5 * Math.sin(Math.random() * Math.PI * 2)),
    g: cfg.g,
    drag: cfg.drag,
    rotSpeed: cfg.rotSpeed,
    fragile: cfg.fragile,
    grabbed: false,
    trail: [],
    phase: Math.random() * Math.PI * 2,
    dangerFired: false
  };
  objects.push(o);
  return o;
}

function startWave(n) {
  wave = n;
  currentWaveTypes = waveItemsFor(n);
  waveFlash = { n: n, t: performance.now() };
  resolvedThisWave = new Set();
  for (let i = 0; i < currentWaveTypes.length; i++) spawnObject(currentWaveTypes[i]);
}

function saveObject(o) {
  const i = objects.indexOf(o);
  if (i >= 0) objects.splice(i, 1);
  resolvedThisWave.add(o.type);
  score++;
  savedCount++;
  playDing();
  addFloater(o.x, o.y, '+1');
  timeScale = Math.min(1, timeScale + 0.04);
  triggerShake(4, 120);
  triggerHitstop(60);
  updateHUD();
}

function missObject(o) {
  const i = objects.indexOf(o);
  if (i >= 0) objects.splice(i, 1);
  resolvedThisWave.add(o.type);
  missedCount++;
  addFloater(o.x, o.y, 'Missed');
  if (o.type === 'stapler' && Math.abs(o.vy) > 500) playClink();
  else playMiss();
  speedUp(0.02);
  triggerShake(3, 100);
  triggerHitstop(60);
}

function startGame() {
  AudioSys.ensure();
  state = 'play';
  score = 0;
  savedCount = 0;
  missedCount = 0;
  startTime = performance.now();
  timeScale = 0.30;
  objects = [];
  currentWaveTypes = [];
  resolvedThisWave = new Set();
  floaters = [];
  fxParts = [];
  droplets = [];
  hitstopUntil = 0;
  shakeUntil = 0;
  shakeMag = 0;
  const goEl = document.getElementById('gameover');
  if (goEl) goEl.classList.remove('show');
  startWave(1);
  startBed();
  document.getElementById('start').classList.remove('show');
}

function showGameOver(t, type) {
  const causeEl = document.getElementById('go-cause');
  causeEl.textContent = CAUSE_LINES[type] || CAUSE_LINES.default;
  document.getElementById('go-time').textContent = t.toFixed(1) + 's';
  document.getElementById('go-saved').textContent = savedCount;
  document.getElementById('gameover').classList.add('show');
}

function onFragileFloor(o) {
  const i = objects.indexOf(o);
  if (i >= 0) objects.splice(i, 1);
  resolvedThisWave.add(o.type);
  state = 'gameover';
  triggerHitstop(1100);
  triggerShake(16, 500);
  for (let k = 0; k < 26; k++) {
    fxParts.push({
      x: o.x + (Math.random() - 0.5) * 40,
      y: o.y + (Math.random() - 0.5) * 20,
      vx: (Math.random() - 0.5) * 260,
      vy: (Math.random() - 0.5) * 260 - 120,
      life: 0.9 + Math.random() * 0.4,
      max: 0.9 + Math.random() * 0.4,
      size: 3 + Math.random() * 5,
      rot: Math.random() * Math.PI * 2
    });
  }
  playShatter();
  const t = (performance.now() - startTime) / 1000;
  showGameOver(t, o.type);
  stopBed();
}

function spawnDroplets(o, n) {
  for (let i = 0; i < n; i++) {
    droplets.push({
      x: o.x + (Math.random() - 0.5) * 24,
      y: o.y - 8,
      vx: (Math.random() - 0.5) * 40,
      vy: -30 - Math.random() * 50,
      life: 1,
      r: 2 + Math.random() * 2.5
    });
  }
}

// ---------- Update ----------
function update(dt) {
  // droplets
  for (let i = droplets.length - 1; i >= 0; i--) {
    const d = droplets[i];
    d.y += d.vy * dt;
    d.vy += 90 * dt;
    d.life -= dt;
    if (d.life <= 0) droplets.splice(i, 1);
  }
  for (let i = objects.length - 1; i >= 0; i--) {
    const o = objects[i];
    // rotation
    o.rot += o.vrot * dt;
    o.vrot = o.rotSpeed * (0.5 + 0.5 * Math.sin(o.phase));
    o.phase += dt * 1.5;
    if (o.grabbed) {
      o.x = mouse.x;
      o.y = mouse.y;
      continue;
    }
    // physics
    o.vy += o.g * dt;
    o.x += o.vx * dt;
    o.y += o.vy * dt;
    const d = Math.exp(-o.drag * dt);
    o.vx *= d;
    o.vy *= d;
    // trail
    o.trail.push({ x: o.x, y: o.y });
    if (o.trail.length > 14) o.trail.shift();
    // coffee droplets from the mug
    if (o.type === 'mug' && Math.random() < dt * 3) spawnDroplets(o, 1);
    // collisions
    if (o.y >= H) {
      if (o.fragile) { onFragileFloor(o); continue; }
      missObject(o);
      continue;
    }
    if (o.y >= DESK_Y && o.x <= SAFE_X && o.x >= 0) {
      o.x = clamp(o.x, 0, SAFE_X);
      o.y = DESK_Y;
      saveObject(o);
      continue;
    }
    if (o.y > H - 160 && !o.dangerFired) {
      o.dangerFired = true;
      speedUp(0.02);
    }
  }
  if (currentWaveTypes.length > 0 && resolvedThisWave.size >= currentWaveTypes.length && objects.length === 0) {
    startWave(wave + 1);
  }
}

function updateFx(dt) {
  for (let i = fxParts.length - 1; i >= 0; i--) {
    const p = fxParts[i];
    p.life -= dt;
    p.vy += 500 * dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.rot += dt * 6;
    if (p.life <= 0) fxParts.splice(i, 1);
  }
}

// ---------- HUD ----------
function updateHUD() {
  const sEl = document.getElementById('hud-score');
  if (sEl) sEl.textContent = score;
  const wEl = document.getElementById('hud-wave');
  if (wEl) wEl.textContent = wave;
  const fEl = document.getElementById('focus-fill');
  if (fEl) fEl.style.width = (Math.max(0, Math.min(1, timeScale)) * 100) + '%';
}

// ---------- Rendering helpers ----------
function rr(c, x, y, w, h, r) {
  c.beginPath();
  c.moveTo(x + r, y);
  c.arcTo(x + w, y, x + w, y + h, r);
  c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r);
  c.arcTo(x, y, x + w, y, r);
  c.closePath();
}

function drawBackground(c) {
  // desk surface (top part)
  c.fillStyle = '#e9dcb8';
  c.fillRect(0, 0, W, DESK_Y);
  // wood grain lines
  c.strokeStyle = 'rgba(120,100,60,0.15)';
  c.lineWidth = 1;
  for (let x = 0; x < W; x += 40) {
    c.beginPath();
    c.moveTo(x, 0);
    c.lineTo(x, DESK_Y);
    c.stroke();
  }
  // tiled office floor
  for (let x = 0; x < W; x += 48) {
    for (let y = DESK_Y; y < H; y += 48) {
      c.fillStyle = ((Math.floor(x / 48) + Math.floor(y / 48)) % 2) ? '#d8d1bf' : '#d0c9b8';
      c.fillRect(x, y, 48, 48);
    }
  }
  c.strokeStyle = 'rgba(90,80,60,0.12)';
  c.lineWidth = 1;
  for (let x = 0; x < W; x += 48) { c.beginPath(); c.moveTo(x, DESK_Y); c.lineTo(x, H); c.stroke(); }
  for (let y = DESK_Y; y < H; y += 48) { c.beginPath(); c.moveTo(0, y); c.lineTo(W, y); c.stroke(); }
  // desk edge
  c.strokeStyle = '#8a7a5c';
  c.lineWidth = 2;
  c.beginPath(); c.moveTo(0, DESK_Y); c.lineTo(W, DESK_Y); c.stroke();
  // safe zone hint (left / top-left desk ledge)
  c.save();
  c.fillStyle = 'rgba(120,180,255,0.08)';
  c.fillRect(0, DESK_Y, SAFE_X + 10, 22);
  c.strokeStyle = 'rgba(120,180,255,0.7)';
  c.setLineDash([6, 6]);
  c.strokeRect(0, DESK_Y, SAFE_X + 10, 22);
  c.restore();
  drawMonitor(c);
  drawChair(c);
}

function drawMonitor(c) {
  const x = W - 230;
  const y = 46;
  c.fillStyle = '#6b7280';
  c.fillRect(x + 90, y + 130, 30, 18);
  c.fillStyle = '#4b5563';
  c.fillRect(x + 70, y + 148, 130, 10);
  c.fillStyle = '#374151';
  c.fillRect(x, y, 210, 132);
  c.fillStyle = '#1f2937';
  c.fillRect(x + 8, y + 8, 194, 116);
  c.fillStyle = 'rgba(140,190,220,0.5)';
  for (let i = 0; i < 4; i++) c.fillRect(x + 20, y + 24 + i * 26, 120, 4);
}

function drawChair(c) {
  const x = W - 130;
  const y = H - 110;
  c.fillStyle = '#4b5563';
  c.fillRect(x, y - 40, 90, 18);
  c.fillRect(x + 10, y - 34, 70, 14);
  c.fillRect(x + 20, y - 14, 8, 14);
  c.fillRect(x + 62, y - 14, 8, 14);
}

function drawMug(c) {
  c.beginPath();
  c.moveTo(-24, 10);
  c.lineTo(24, 10);
  c.lineTo(15, -24);
  c.lineTo(-15, -24);
  c.closePath();
  c.fillStyle = '#b07d4f';
  c.fill();
  c.strokeStyle = 'rgba(0,0,0,0.3)';
  c.lineWidth = 1.5;
  c.stroke();
  c.beginPath();
  c.ellipse(0, -16, 13, 6, 0, 0, Math.PI * 2);
  c.fillStyle = '#4a2c17';
  c.fill();
  c.beginPath();
  c.arc(24, 0, 8, -Math.PI / 2, Math.PI / 2);
  c.strokeStyle = '#b07d4f';
  c.lineWidth = 4;
  c.stroke();
}

function drawStapler(c) {
  c.fillStyle = '#9aa0a6';
  c.fillRect(-22, 8, 44, 10);
  c.save();
  c.translate(0, -8);
  c.rotate(-0.3);
  c.fillStyle = '#6b7280';
  c.fillRect(-20, 0, 40, 8);
  c.restore();
  c.fillStyle = '#4b5563';
  c.fillRect(-24, 4, 6, 12);
  c.fillRect(18, 4, 6, 12);
}

function drawPen(c) {
  c.strokeStyle = '#1f2937';
  c.lineWidth = 4;
  c.lineCap = 'round';
  c.beginPath();
  c.moveTo(-24, 0);
  c.lineTo(20, 0);
  c.stroke();
  c.fillStyle = '#ef4444';
  c.beginPath();
  c.arc(24, 0, 3, 0, Math.PI * 2);
  c.fill();
}

function drawSucculent(c) {
  c.beginPath();
  c.moveTo(-14, 10);
  c.lineTo(14, 10);
  c.lineTo(9, -12);
  c.lineTo(-9, -12);
  c.closePath();
  c.fillStyle = '#c96f4a';
  c.fill();
  c.fillStyle = '#8d3b26';
  c.beginPath();
  c.ellipse(0, -8, 7, 4, 0, 0, Math.PI * 2);
  c.fill();
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    c.save();
    c.translate(Math.cos(a) * 7, -14 + Math.sin(a) * 7);
    c.rotate(a);
    c.beginPath();
    c.ellipse(0, 0, 8, 4, 0, 0, Math.PI * 2);
    c.fillStyle = (i % 2) ? '#4ade80' : '#22c55e';
    c.fill();
    c.restore();
  }
}

function drawButter(c) {
  rr(c, -16, -14, 32, 28, 6);
  c.fillStyle = '#ffd54a';
  c.fill();
  c.fillStyle = '#ffe082';
  c.beginPath(); c.arc(-8, -4, 4, 0, Math.PI * 2); c.fill();
  c.beginPath(); c.arc(8, -8, 5, 0, Math.PI * 2); c.fill();
}

function drawPhone(c) {
  rr(c, -14, -24, 28, 48, 8);
  c.fillStyle = '#111827';
  c.fill();
  rr(c, -8, -18, 16, 30, 4);
  c.fillStyle = '#065f46';
  c.fill();
  c.fillStyle = '#9ca3af';
  c.beginPath(); c.arc(0, 22, 2, 0, Math.PI * 2); c.fill();
}

function drawSticky(c) {
  for (let i = 0; i < 3; i++) {
    c.fillStyle = '#fef08a';
    c.fillRect(-18, -12 + i * 9, 36, 7);
    c.strokeStyle = '#eab308';
    c.lineWidth = 1;
    c.strokeRect(-18, -12 + i * 9, 36, 7);
  }
}

function drawTrail(c, o) {
  if (!o.trail || o.trail.length < 2) return;
  for (let i = 0; i < o.trail.length - 1; i++) {
    const a = o.trail[i];
    const b = o.trail[i + 1];
    c.strokeStyle = 'rgba(120,120,120,' + (0.1 + 0.3 * (i / (o.trail.length - 1))) + ')';
    c.lineWidth = 2;
    c.beginPath();
    c.moveTo(a.x, a.y);
    c.lineTo(b.x, b.y);
    c.stroke();
  }
}

function drawDroplet(c, d) {
  const a = Math.max(0, Math.min(1, d.life));
  c.globalAlpha = a;
  c.fillStyle = '#6b4423';
  c.beginPath();
  c.arc(d.x, d.y, d.r, 0, Math.PI * 2);
  c.fill();
  c.globalAlpha = 1;
}

function drawFx(c, p) {
  c.save();
  c.translate(p.x, p.y);
  c.rotate(p.rot);
  c.globalAlpha = Math.max(0, Math.min(1, p.life / p.max));
  c.fillStyle = '#cbd5e1';
  c.fillRect(-p.size / 2, -p.size / 2, p.size, p.size);
  c.restore();
  c.globalAlpha = 1;
}

function drawSweat(c) {
  const x = mouse.x + 18;
  const y = mouse.y - 16;
  c.fillStyle = '#7dd3fc';
  c.beginPath();
  c.moveTo(x, y - 8);
  c.bezierCurveTo(x - 6, y - 2, x - 4, y + 6, x, y + 8);
  c.bezierCurveTo(x + 4, y + 6, x + 6, y - 2, x, y - 8);
  c.closePath();
  c.fill();
}

function drawOpenHand(c) {
  c.fillStyle = '#f2c9a0';
  c.beginPath();
  c.ellipse(0, 2, 15, 11, 0, 0, Math.PI * 2);
  c.fill();
  c.strokeStyle = '#f2c9a0';
  c.lineWidth = 5;
  c.lineCap = 'round';
  for (let i = 0; i < 4; i++) {
    const fx = -9 + i * 6;
    c.beginPath();
    c.moveTo(fx, -8);
    c.lineTo(fx + 2, -20);
    c.stroke();
  }
}

function drawFist(c) {
  c.fillStyle = '#e8b98a';
  c.beginPath();
  c.ellipse(0, 0, 13, 10, 0, 0, Math.PI * 2);
  c.fill();
  c.beginPath();
  c.arc(11, -4, 6, 0, Math.PI * 2);
  c.fill();
}

function drawHand(c) {
  const x = mouse.x;
  const y = mouse.y;
  if (x < -60 || x > W + 60 || y < -60 || y > H + 60) return;
  c.save();
  c.translate(x, y);
  if (mouse.down) drawFist(c);
  else drawOpenHand(c);
  c.restore();
}

function drawObject(c, o) {
  c.save();
  c.translate(o.x, o.y);
  c.rotate(o.rot);
  if (o.type === 'succulent' || o.type === 'butter') {
    c.translate(Math.sin(o.phase * 3) * 3, Math.cos(o.phase * 2.2) * 3);
  }
  if (o.grabbed) {
    c.setLineDash([5, 5]);
    c.strokeStyle = 'rgba(255, 255, 255, 0.9)';
    c.lineWidth = 2;
    c.beginPath();
    c.arc(0, 0, 30, 0, Math.PI * 2);
    c.stroke();
    c.setLineDash([]);
  }
  c.shadowColor = 'rgba(0, 0, 0, 0.25)';
  c.shadowBlur = 6;
  c.shadowOffsetY = 3;
  switch (o.type) {
    case 'mug': drawMug(c); break;
    case 'stapler': drawStapler(c); break;
    case 'pen': drawPen(c); break;
    case 'succulent': drawSucculent(c); break;
    case 'butter': drawButter(c); break;
    case 'phone': drawPhone(c); break;
    case 'sticky': drawSticky(c); break;
  }
  c.shadowColor = 'transparent';
  c.shadowBlur = 0;
  c.shadowOffsetY = 0;
  c.restore();
}

function render() {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  const scale = view.scale * view.dpr;
  ctx.setTransform(scale, 0, 0, scale, view.x * view.dpr, view.y * view.dpr);
  let sx = 0;
  let sy = 0;
  if (performance.now() < shakeUntil) {
    sx = (Math.random() * 2 - 1) * shakeMag;
    sy = (Math.random() * 2 - 1) * shakeMag * 0.6;
  }
  ctx.save();
  if (sx !== 0 || sy !== 0) ctx.translate(sx, sy);
  // keep the floor tiles inside the scene
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, W, H);
  ctx.clip();
  drawBackground(ctx);
  ctx.restore();
  for (const o of objects) drawTrail(ctx, o);
  for (const o of objects) drawObject(ctx, o);
  for (const d of droplets) drawDroplet(ctx, d);
  for (const p of fxParts) drawFx(ctx, p);
  let nearFloor = false;
  for (const o of objects) {
    if (o.y > H - 160) { nearFloor = true; break; }
  }
  if (waveFlash && state === 'play') {
    const el = performance.now() - waveFlash.t;
    if (el < 1600) {
      const a = Math.max(0, 1 - el / 1600);
      ctx.save();
      ctx.globalAlpha = a;
      ctx.fillStyle = '#fbbf24';
      ctx.font = 'bold 44px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('WAVE ' + waveFlash.n, W / 2, H / 2 - 30);
      ctx.restore();
    }
  }
  if (state === 'play' && nearFloor) drawSweat(ctx);
  drawFloaters(ctx);
  drawHand(ctx);
  ctx.restore();
  // vignette last so it darkens the whole scene
  const vg = ctx.createRadialGradient(W / 2, H / 2, H * 0.45, W / 2, H / 2, H * 0.8);
  vg.addColorStop(0, 'rgba(0,0,0,0)');
  vg.addColorStop(1, 'rgba(0,0,0,0.4)');
  ctx.fillStyle = vg;
  ctx.fillRect(0, 0, W, H);
  ctx.globalAlpha = 1;
}

// ---------- Main loop ----------
function resize() {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.floor(window.innerWidth * dpr);
  canvas.height = Math.floor(window.innerHeight * dpr);
  canvas.style.width = window.innerWidth + 'px';
  canvas.style.height = window.innerHeight + 'px';
  // fit the whole scene in the window and center it
  view.dpr = dpr;
  view.scale = Math.min(window.innerWidth / W, window.innerHeight / H);
  view.x = (window.innerWidth - W * view.scale) / 2;
  view.y = (window.innerHeight - H * view.scale) / 2;
}
window.addEventListener('resize', resize);
resize();

function frame(now) {
  requestAnimationFrame(frame);
  let dtReal = 0.016;
  if (lastTime) dtReal = Math.max(0, Math.min(0.05, (now - lastTime) / 1000));
  lastTime = now;
  if (now < shakeUntil) shakeMag *= Math.exp(-4 * dtReal);
  if (shakeMag < 0.01) shakeMag = 0;
  if (state === 'play') {
    // gentle natural speed-up drift
    timeScale = Math.min(1, timeScale + dtReal * 0.002);
  }
  if (now < hitstopUntil) {
    render();
    updateHUD();
    return;
  }
  if (state === 'play') {
    const dt = dtReal * timeScale;
    update(dt);
  }
  updateFx(dtReal);
  updateFloaters(dtReal);
  render();
  updateHUD();
}
requestAnimationFrame(frame);

// ---------- Overlay wiring ----------
document.getElementById('start').addEventListener('click', startGame);
document.getElementById('gameover').addEventListener('click', startGame);
const muteBtn = document.getElementById('mute-btn');
muteBtn.addEventListener('click', function () {
  AudioSys.setMuted(!AudioSys.muted);
  muteBtn.textContent = AudioSys.muted ? '🔇' : '🔊';
});
