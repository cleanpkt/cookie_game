// Cookie Invaders: Coffee Edition
// Controls: Left/Right (← → or A/D), Space to shoot, Enter to start/retry

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');

const W = canvas.width; // base logical width
const H = canvas.height; // base logical height

// Colors
const COLORS = {
  // Rich twilight gradient
  bgTop: '#1a2040',
  bgBottom: '#0b122b',
  ui: '#e6edf3',
  accent: '#9ab6ff',
  coffee: '#6b3e2e',
  coffeeLight: '#a06a55',
  cookie: '#d7a15a',
  chip: '#4a2f22',
  player: '#ffffff',
  danger: '#ff6b6b',
  good: '#34d399',
};

// Game state
const State = {
  Title: 'title',
  Playing: 'playing',
  Won: 'won',
  Lost: 'lost',
  Paused: 'paused',
};

let gameState = State.Title;
let score = 0;
let lives = 3;

// Input
const keys = new Set();
window.addEventListener('keydown', (e) => {
  // Broaden compatibility for Enter/Space across browsers and key layouts
  const isEnter = e.key === 'Enter' || e.key === 'NumpadEnter' || e.code === 'Enter' || e.code === 'NumpadEnter';
  const isSpace = e.key === ' ' || e.key === 'Spacebar' || e.code === 'Space';
  const isPause = e.key === 'p' || e.key === 'P' || e.key === 'Escape';

  if (['ArrowLeft', 'ArrowRight', ' ', 'Spacebar', 'a', 'd', 'A', 'D', 'Enter', 'NumpadEnter'].includes(e.key) || isEnter || isSpace) {
    e.preventDefault();
  }
  keys.add(e.key);

  // Pause toggle
  if (isPause) {
    if (gameState === State.Playing) {
      gameState = State.Paused;
      SFX.pause();
      return;
    } else if (gameState === State.Paused) {
      gameState = State.Playing;
      SFX.resume();
      return;
    }
  }

  // Start only from Title/Lost, or Win when wins < 3 (Enter only)
  if (
    isEnter && (
      gameState === State.Title ||
      gameState === State.Lost ||
      (gameState === State.Won && roundsWon < 3)
    )
  ) {
    startGame();
  }
});
window.addEventListener('keyup', (e) => keys.delete(e.key));

// Simple 8-bit style sound effects using Web Audio API
const SFX = (() => {
  let ctx = null;
  let master = null;
  let bgmTimer = null;
  let bgmStep = 0;
  function getCtx() {
    if (!ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      ctx = new AudioCtx();
      master = ctx.createGain();
      master.gain.value = 0.2;
      master.connect(ctx.destination);
    }
    return ctx;
  }
  async function ensureRunning() {
    const c = getCtx();
    if (c.state !== 'running') {
      try { await c.resume(); } catch {}
    }
  }
  function tone(freq, type = 'square', duration = 0.08, volume = 0.18) {
    const c = getCtx();
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = type;
    o.frequency.value = freq;
    o.connect(g);
    g.connect(master);
    const t = c.currentTime;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(volume, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    o.start(t);
    o.stop(t + duration + 0.05);
  }
  function noise(duration = 0.1, volume = 0.12) {
    const c = getCtx();
    const len = Math.max(1, Math.floor(c.sampleRate * duration));
    const buf = c.createBuffer(1, len, c.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    const src = c.createBufferSource();
    src.buffer = buf;
    const g = c.createGain();
    g.gain.value = volume;
    src.connect(g);
    g.connect(master);
    const t = c.currentTime;
    g.gain.setValueAtTime(volume, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    src.start(t);
  }
  return {
    async start() { await ensureRunning(); tone(330,'square',0.08,0.12); tone(440,'square',0.1,0.12); },
    async shoot() { await ensureRunning(); tone(880,'square',0.05,0.12); },
    async hit() { await ensureRunning(); noise(0.06,0.1); tone(220,'triangle',0.05,0.08); },
    async hurt() { await ensureRunning(); tone(150,'square',0.18,0.14); },
    async lose() { await ensureRunning(); tone(262,'square',0.16,0.12); tone(196,'square',0.18,0.12); tone(165,'square',0.2,0.12); },
    async win() { await ensureRunning(); tone(523,'square',0.08,0.1); tone(659,'square',0.08,0.1); tone(784,'square',0.1,0.1); },
    async levelUp() { await ensureRunning(); const seq=[392,440,494,523,587,659,784]; let d=0; for(const f of seq){ setTimeout(()=>tone(f,'square',0.06,0.1), d); d+=60; } },
    async pause() { await ensureRunning(); tone(300,'square',0.06,0.1); },
    async resume() { await ensureRunning(); tone(600,'square',0.06,0.1); },
    async bgmTitleStart() {
      await ensureRunning();
      if (bgmTimer) return;
      bgmStep = 0;
      const bpm = 140; // simple 8-bit feel
      const interval = Math.round((60 / bpm) * 1000);
      const pattern = [262, 330, 392, 330, 294, 330, 392, 440]; // C E G E D E G A
      bgmTimer = setInterval(() => {
        const f = pattern[bgmStep % pattern.length];
        tone(f, 'square', 0.08, 0.06);
        if (bgmStep % 4 === 0) tone(131, 'square', 0.12, 0.04); // simple bass
        bgmStep++;
      }, interval);
    },
    bgmStop() { if (bgmTimer) { clearInterval(bgmTimer); bgmTimer = null; } },
  };
})();

// help browsers resume audio on first gesture
window.addEventListener('pointerdown', () => { /* unlock audio */ if (gameState === State.Title) SFX.bgmTitleStart(); }, { once: true });

// Entities
class Player {
  constructor() {
    this.w = 64;
    this.h = 40;
    this.x = W / 2 - this.w / 2;
    this.y = H - this.h - 32;
    this.speed = 360; // px/s
    this.cooldown = 0; // seconds
    this.cooldownTime = 0.25; // seconds between shots
    this.invul = 0; // damage invulnerability time
  }
  update(dt) {
    let vx = 0;
    if (keys.has('ArrowLeft') || keys.has('a') || keys.has('A')) vx -= 1;
    if (keys.has('ArrowRight') || keys.has('d') || keys.has('D')) vx += 1;
    this.x += vx * this.speed * dt;
    this.x = Math.max(8, Math.min(this.x, W - this.w - 8));
    this.cooldown = Math.max(0, this.cooldown - dt);
    this.invul = Math.max(0, this.invul - dt);
    // shoot
    if ((keys.has(' ') || keys.has('Spacebar')) && this.cooldown === 0) {
      this.shoot();
      this.cooldown = this.cooldownTime;
    }
  }
  shoot() {
    const cx = this.x + this.w / 2;
    shots.push(new Shot(cx, this.y + 6));
    SFX.shoot();
  }
  draw(ctx) {
    // Draw a coffee mug
    const x = this.x, y = this.y, w = this.w, h = this.h;
    ctx.save();
    // Body
    ctx.fillStyle = COLORS.player;
    roundRect(ctx, x + 8, y + 6, w - 24, h - 12, 10);
    ctx.fill();
    // Rim coffee surface
    ctx.fillStyle = COLORS.coffee;
    ctx.fillRect(x + 12, y + 10, w - 32, 10);
    // Handle
    ctx.lineWidth = 6;
    ctx.strokeStyle = COLORS.player;
    ctx.beginPath();
    ctx.arc(x + w - 12, y + h / 2, 12, -Math.PI / 3, Math.PI / 3);
    ctx.stroke();
    // Steam when ready to shoot
    if (this.cooldown === 0 && Math.floor(time * 8) % 2 === 0) {
      ctx.strokeStyle = 'rgba(255,255,255,0.7)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x + w / 2 - 12, y + 2);
      ctx.bezierCurveTo(x + w / 2 - 16, y - 12, x + w / 2 - 4, y - 18, x + w / 2 - 8, y - 28);
      ctx.stroke();
    }
    ctx.restore();
  }
}

class Shot {
  constructor(x, y) {
    this.x = x;
    this.y = y;
    this.vy = -600;
    this.r = 5;
    this.alive = true;
  }
  update(dt) {
    this.y += this.vy * dt;
    if (this.y < -20) this.alive = false;
  }
  draw(ctx) {
    // coffee droplet
    ctx.save();
    ctx.translate(this.x, this.y);
    ctx.fillStyle = COLORS.coffee;
    ctx.beginPath();
    ctx.ellipse(0, 0, this.r, this.r * 1.3, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = COLORS.coffeeLight;
    ctx.beginPath();
    ctx.arc(-1, -2, this.r * 0.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

class Cookie {
  constructor(x, y, r = 16, row = 0, col = 0) {
    this.x = x;
    this.y = y;
    this.r = r;
    this.row = row;
    this.col = col;
    this.alive = true;
  }
  draw(ctx) {
    // Base cookie with depth-based variation (front rows brighter/bigger)
    ctx.save();
    ctx.translate(this.x, this.y);
    // subtle wobble
    const wob = Math.sin((time + this.x * 0.01) * 2) * 0.5;
    ctx.rotate((wob * Math.PI) / 180);
    // depth factor by row
    const t = (this.row + 1) / formation.rows; // 0..1 (back..front)
    const scale = 0.9 + t * 0.15;
    const rr = this.r * scale;
    const cookieColor = shadeColor(COLORS.cookie, -0.15 + t * 0.3);
    // drop shadow
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.beginPath();
    ctx.ellipse(2, 3, rr * 0.9, rr * 0.6, 0, 0, Math.PI * 2);
    ctx.fill();
    // cookie base
    ctx.fillStyle = cookieColor;
    ctx.beginPath();
    ctx.arc(0, 0, rr, 0, Math.PI * 2);
    ctx.fill();
    // chips
    ctx.fillStyle = shadeColor(COLORS.chip, -0.1 + t * 0.2);
    const rnd = pseudoRandom(this.x * 13.37 + this.y * 7.11);
    for (let i = 0; i < 6; i++) {
      const a = rnd(i) * Math.PI * 2;
      const pr = this.r * (0.3 + rnd(i + 99) * 0.55) * scale;
      const cx = Math.cos(a) * pr;
      const cy = Math.sin(a) * pr;
      ctx.beginPath();
      ctx.arc(cx, cy, 2.8 + rnd(i + 5) * 1.8, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}

// Special fast, glowing cookie crossing the screen
class SpecialCookie {
  constructor(dir = 1) {
    this.r = 12;
    this.y = 80 + Math.random() * 140;
    this.x = dir > 0 ? -20 : W + 20;
    this.vx = dir * (280 + Math.random() * 140);
    this.alive = true;
    this.phase = Math.random() * Math.PI * 2;
  }
  update(dt) {
    this.x += this.vx * dt;
    this.phase += dt * 6;
  }
  draw(ctx) {
    const glow = 0.5 + 0.5 * Math.sin(this.phase);
    ctx.save();
    ctx.globalAlpha = 0.85;
    // glow
    const g = ctx.createRadialGradient(this.x, this.y, 2, this.x, this.y, this.r * 2.2);
    g.addColorStop(0, `rgba(255,245,180,${0.9 * glow})`);
    g.addColorStop(1, 'rgba(255,245,180,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(this.x, this.y, this.r * 2.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
    // cookie body (bright)
    ctx.fillStyle = '#ffe08a';
    ctx.beginPath();
    ctx.arc(this.x, this.y, this.r, 0, Math.PI * 2);
    ctx.fill();
    // sparkle chips
    ctx.fillStyle = '#fff1b3';
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 + this.phase * 0.2;
      const rr = this.r * (0.4 + (i % 2) * 0.2);
      const cx = this.x + Math.cos(a) * rr;
      const cy = this.y + Math.sin(a) * rr;
      ctx.beginPath();
      ctx.arc(cx, cy, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}

// Invader formation control
const formation = {
  x: 120,
  y: 80,
  cols: 10,
  rows: 4,
  hGap: 54,
  vGap: 44,
  dir: 1,
  speed: 48, // slightly slower base speed for balance
  stepDown: 20, // smaller vertical step to prevent quick losses
};

let player;
let shots = [];
let cookies = [];
let time = 0;
let specials = [];
let specialTimer = 0;
let particles = [];
let popups = [];

function nextSpecialTime() {
  return 10 + Math.random() * 12; // 10-22s
}
function spawnSpecial() {
  const dir = Math.random() < 0.5 ? 1 : -1;
  specials.push(new SpecialCookie(dir));
}

// Decorative background stars
const STAR_COUNT = 80;
let stars = [];
function initStars() {
  stars = Array.from({ length: STAR_COUNT }, (_, i) => ({
    x: Math.random() * W,
    y: Math.random() * H,
    r: 0.8 + Math.random() * 1.6,
    tw: Math.random() * 2 + 0.5, // twinkle speed
    off: Math.random() * Math.PI * 2, // phase offset
  }));
}
initStars();

// Round/variant tracking for cookie palette
let roundsWon = 0;
const COOKIE_PALETTES = [
  // Beige → Pink → Matcha
  { cookie: '#d7a15a', chip: '#4a2f22' }, // beige
  { cookie: '#f2a3c7', chip: '#a64b73' }, // pink
  { cookie: '#88b04b', chip: '#3e5c2c' }, // matcha
];
function applyCookiePalette(index) {
  const p = COOKIE_PALETTES[(index % COOKIE_PALETTES.length + COOKIE_PALETTES.length) % COOKIE_PALETTES.length];
  COLORS.cookie = p.cookie;
  COLORS.chip = p.chip;
}

function startGame() {
  // Preserve score when restarting from a win, and rotate cookie palette
  const fromWin = gameState === State.Won;
  if (!fromWin) {
    score = 0;
    roundsWon = 0;
  }
  lives = 3;
  time = 0;
  player = new Player();
  shots = [];
  cookies = [];
  specials = [];
  specialTimer = nextSpecialTime();
  formation.dir = 1;
  formation.speed = 48; // reset to base speed
  formation.x = 120;
  formation.y = 80;
  applyCookiePalette(fromWin ? roundsWon : 0);
  // build cookies grid
  for (let r = 0; r < formation.rows; r++) {
    for (let c = 0; c < formation.cols; c++) {
      const x = formation.x + c * formation.hGap;
      const y = formation.y + r * formation.vGap;
      cookies.push(new Cookie(x, y, 16, r, c));
    }
  }
  gameState = State.Playing;
  SFX.start();
  SFX.bgmStop();
}

// Utils
function roundRect(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function pseudoRandom(seed) {
  return function (n) {
    const s = Math.sin(seed * (n + 1)) * 10000;
    return s - Math.floor(s);
  };
}

function circleHit(ax, ay, ar, bx, by, br) {
  const dx = ax - bx;
  const dy = ay - by;
  const r = ar + br;
  return dx * dx + dy * dy <= r * r;
}

// Color helper: lighten/darken hex by factor (-1..+1)
function shadeColor(hex, factor = 0) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex);
  if (!m) return hex;
  const num = parseInt(m[1], 16);
  let r = (num >> 16) & 0xff;
  let g = (num >> 8) & 0xff;
  let b = num & 0xff;
  const f = Math.max(-1, Math.min(1, factor));
  r = Math.max(0, Math.min(255, Math.round(r * (1 + f))));
  g = Math.max(0, Math.min(255, Math.round(g * (1 + f))));
  b = Math.max(0, Math.min(255, Math.round(b * (1 + f))));
  return '#' + ((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1);
}

// Particles for cookie bursts
class Particle {
  constructor(x, y, color) {
    this.x = x; this.y = y;
    this.vx = (Math.random() - 0.5) * 180;
    this.vy = (Math.random() - 0.9) * 180;
    this.life = 0.5 + Math.random() * 0.3;
    this.r = 1.5 + Math.random() * 2.2;
    this.color = color;
    this.alive = true;
  }
  update(dt) {
    this.life -= dt;
    if (this.life <= 0) { this.alive = false; return; }
    this.vy += 360 * dt * 0.9; // gravity
    this.x += this.vx * dt;
    this.y += this.vy * dt;
  }
  draw(ctx) {
    const a = Math.max(0, Math.min(1, this.life));
    ctx.fillStyle = this.color;
    ctx.globalAlpha = Math.min(1, a * 2);
    ctx.beginPath();
    ctx.arc(this.x, this.y, this.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  }
}

function spawnCookieBurst(x, y, baseColor, chipColor) {
  for (let i = 0; i < 10; i++) particles.push(new Particle(x, y, baseColor));
  for (let i = 0; i < 6; i++) particles.push(new Particle(x, y, chipColor));
}

// Floating score popup
class Popup {
  constructor(x, y, text, color = COLORS.ui) {
    this.x = x; this.y = y;
    this.text = text; this.color = color;
    this.vy = -40;
    this.life = 0.9; // seconds
    this.alive = true;
  }
  update(dt) {
    this.life -= dt;
    if (this.life <= 0) { this.alive = false; return; }
    this.y += this.vy * dt;
  }
  draw(ctx) {
    const a = Math.max(0, Math.min(1, this.life / 0.9));
    ctx.fillStyle = this.color;
    ctx.globalAlpha = a;
    ctx.font = '16px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(this.text, this.x, this.y);
    ctx.globalAlpha = 1;
    ctx.textAlign = 'left';
  }
}

function spawnScorePopup(x, y, text, color) {
  popups.push(new Popup(x, y, text, color));
}

// Main loop
let last = performance.now();
function loop(now) {
  const dt = Math.min(0.033, (now - last) / 1000);
  last = now;
  time += dt;

  update(dt);
  draw();
  requestAnimationFrame(loop);
}

function update(dt) {
  if (gameState !== State.Playing) return;

  player.update(dt);
  shots.forEach((s) => s.update(dt));
  shots = shots.filter((s) => s.alive);

  // Special cookie spawn/update
  specialTimer -= dt;
  if (specialTimer <= 0) {
    spawnSpecial();
    specialTimer = nextSpecialTime();
  }
  for (const sc of specials) sc.update(dt);
  specials = specials.filter((s) => s.alive && s.x > -40 && s.x < W + 40);

  // Particles and popups
  for (const p of particles) p.update(dt);
  particles = particles.filter((p) => p.alive);
  for (const f of popups) f.update(dt);
  popups = popups.filter((f) => f.alive);

  // Formation horizontal movement and edges
  const aliveCookies = cookies.filter((c) => c.alive);
  if (aliveCookies.length === 0) {
    gameState = State.Won;
    SFX.win();
    SFX.levelUp();
    roundsWon += 1; // count this victory for comments/palette
    return;
  }
  // Increase speed as fewer remain
  const speedBoost = 1 + (1 - aliveCookies.length / (formation.cols * formation.rows)) * 2.2;
  let proposedDx = formation.dir * formation.speed * speedBoost * dt;

  // Predict next frame positions using current cookie positions + proposedDx
  let minX = Infinity;
  let maxX = -Infinity;
  for (const c of aliveCookies) {
    const nx = c.x + proposedDx; // cookies shift horizontally together
    minX = Math.min(minX, nx - c.r);
    maxX = Math.max(maxX, nx + c.r);
  }
  if (minX < 24 || maxX > W - 24) {
    // Hit edge: reverse direction and step down, skip horizontal move this frame
    formation.dir *= -1;
    formation.y += formation.stepDown;
  } else {
    formation.x += proposedDx;
  }

  // Update actual cookie positions from formation base
  let i = 0;
  for (let r = 0; r < formation.rows; r++) {
    for (let c = 0; c < formation.cols; c++) {
      const idx = r * formation.cols + c;
      const cookie = cookies[idx];
      if (!cookie || !cookie.alive) continue;
      cookie.x = formation.x + c * formation.hGap;
      cookie.y = formation.y + r * formation.vGap;
      // bottom reached => damage player
      if (cookie.y + cookie.r >= player.y + 4) {
        damagePlayer();
        return; // pause further updates this frame after life loss
      }
    }
  }

  // Collisions: shot vs cookie
  for (const s of shots) {
    if (!s.alive) continue;
    for (const c of cookies) {
      if (!c.alive) continue;
      if (circleHit(s.x, s.y, s.r, c.x, c.y, c.r)) {
        s.alive = false;
        c.alive = false;
        score += 100;
        SFX.hit();
        spawnCookieBurst(c.x, c.y, COLORS.cookie, COLORS.chip);
        spawnScorePopup(c.x, c.y - 10, '+100');
        break;
      }
    }
  }

  // Collisions: shot vs special cookie (triple score)
  for (const s of shots) {
    if (!s.alive) continue;
    for (const sc of specials) {
      if (!sc.alive) continue;
      if (circleHit(s.x, s.y, s.r, sc.x, sc.y, sc.r)) {
        s.alive = false;
        sc.alive = false;
        score += 300;
        SFX.hit();
        spawnCookieBurst(sc.x, sc.y, '#ffe08a', '#fff1b3');
        spawnScorePopup(sc.x, sc.y - 10, '+300', '#ffe08a');
        break;
      }
    }
  }

  // Cookie vs player collision
  for (const c of cookies) {
    if (!c.alive) continue;
    // approximate player as circle for hit test
    const px = player.x + player.w / 2;
    const py = player.y + player.h / 2;
    const pr = Math.min(player.w, player.h) * 0.45;
    if (circleHit(px, py, pr, c.x, c.y, c.r)) {
      damagePlayer();
      break;
    }
  }
}

function damagePlayer() {
  if (player.invul > 0) return;
  lives -= 1;
  player.invul = 1.2;
  SFX.hurt();
  if (lives <= 0) {
    gameState = State.Lost;
    SFX.lose();
  } else {
    // Nudge formation back a bit to give breathing room
    formation.y = Math.max(60, formation.y - 40);
  }
}

function draw() {
  // background gradient
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, COLORS.bgTop);
  g.addColorStop(1, COLORS.bgBottom);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);

  // Star field (subtle twinkle)
  for (let i = 0; i < stars.length; i++) {
    const s = stars[i];
    const a = 0.35 + 0.35 * Math.sin(time * s.tw + s.off);
    ctx.fillStyle = `rgba(255,255,255,${a.toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Subtle moving grid
  ctx.strokeStyle = 'rgba(255,255,255,0.04)';
  ctx.lineWidth = 1;
  for (let y = 0; y < H; y += 24) {
    ctx.beginPath();
    ctx.moveTo(0, y + ((time * 10) % 24));
    ctx.lineTo(W, y + ((time * 10) % 24));
    ctx.stroke();
  }

  // Vignette overlay
  const vg = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.2, W / 2, H / 2, Math.max(W, H) * 0.7);
  vg.addColorStop(0, 'rgba(0,0,0,0)');
  vg.addColorStop(1, 'rgba(0,0,0,0.35)');
  ctx.fillStyle = vg;
  ctx.fillRect(0, 0, W, H);

  // Draw entities depending on state
  if (gameState === State.Title) {
    drawTitle();
  } else if (gameState === State.Playing) {
    // cookies
    for (const c of cookies) if (c.alive) c.draw(ctx);
    // special cookies
    for (const sc of specials) sc.draw(ctx);
    // shots
    for (const s of shots) s.draw(ctx);
    // particles (bursts)
    for (const p of particles) p.draw(ctx);
    // player (blink when invul)
    if (!(player.invul > 0 && Math.floor(time * 10) % 2 === 0)) {
      player.draw(ctx);
    }
    // floating score popups
    for (const f of popups) f.draw(ctx);
    drawHUD();
  } else if (gameState === State.Won) {
    drawWin();
  } else if (gameState === State.Lost) {
    drawGameOver();
  } else if (gameState === State.Paused) {
    // draw current scene as-is, then overlay pause
    for (const c of cookies) if (c.alive) c.draw(ctx);
    for (const sc of specials) sc.draw(ctx);
    for (const s of shots) s.draw(ctx);
    for (const p of particles) p.draw(ctx);
    if (!(player.invul > 0 && Math.floor(time * 10) % 2 === 0)) {
      player.draw(ctx);
    }
    for (const f of popups) f.draw(ctx);
    drawHUD();
    // overlay dim
    ctx.fillStyle = 'rgba(0,0,0,0.4)';
    ctx.fillRect(0, 0, W, H);
    drawPaused();
  }
}

function drawHUD() {
  ctx.fillStyle = COLORS.ui;
  ctx.font = '20px system-ui, sans-serif';
  // Score at top-left
  ctx.fillText(`SCORE: ${score}`, 16, 26);
  // Lives at top-right, right-aligned sequence
  for (let i = 0; i < lives; i++) {
    drawTinyMug(W - 24 - i * 28, 20);
  }
}

function drawTinyMug(x, y) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = COLORS.player;
  roundRect(ctx, -10, -8, 18, 14, 4);
  ctx.fill();
  ctx.fillStyle = COLORS.coffee;
  ctx.fillRect(-8, -6, 14, 4);
  ctx.strokeStyle = COLORS.player;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(10, 0, 4, -Math.PI / 3, Math.PI / 3);
  ctx.stroke();
  ctx.restore();
}

function drawCenteredText(lines, color = COLORS.ui, yStart = H / 2) {
  ctx.fillStyle = color;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  lines.forEach((line, i) => {
    ctx.font = line.size || '28px system-ui, sans-serif';
    ctx.fillText(line.text, W / 2, yStart + i * 40);
  });
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
}

// Basic text wrapper for centered paragraphs
function wrapText(ctx, text, cx, y, maxWidth, lineHeight) {
  const words = [...text]; // handle CJK by splitting into chars
  let line = '';
  let yy = y;
  for (let i = 0; i < words.length; i++) {
    const test = line + words[i];
    const w = ctx.measureText(test).width;
    if (w > maxWidth && line !== '') {
      ctx.fillText(line, cx, yy);
      line = words[i];
      yy += lineHeight;
    } else {
      line = test;
    }
  }
  if (line) ctx.fillText(line, cx, yy);
}

function drawTitle() {
  // Logo
  ctx.fillStyle = COLORS.accent;
  ctx.font = 'bold 40px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('Cookie Invaders', W / 2, H / 2 - 80);
  ctx.fillStyle = COLORS.ui;
  ctx.font = '24px system-ui, sans-serif';
  ctx.fillText('Coffee Edition ☕️', W / 2, H / 2 - 40);
  ctx.textAlign = 'left';

  // Centerpiece: a big cookie and mug (balanced positions)
  const cx = W / 2 - 100;
  const cy = H / 2 + 6;
  const cookie = new Cookie(cx, cy, 40);
  cookie.draw(ctx);
  // mug on the right
  const mugX = W / 2 + 100;
  const mugY = H / 2 - 6;
  ctx.save();
  ctx.fillStyle = COLORS.player;
  roundRect(ctx, mugX - 32, mugY - 26, 56, 48, 14);
  ctx.fill();
  ctx.fillStyle = COLORS.coffee;
  ctx.fillRect(mugX - 26, mugY - 20, 44, 12);
  ctx.strokeStyle = COLORS.player;
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(mugX + 30, mugY, 16, -Math.PI / 3, Math.PI / 3);
  ctx.stroke();
  ctx.restore();

  drawCenteredText([
    { text: '← → で移動 / Space で発射', size: '20px system-ui, sans-serif' },
    { text: 'Enter で開始 / P でポーズ', size: '20px system-ui, sans-serif' },
  ], COLORS.ui, H / 2 + 84);
}

function drawWin() {
  // Victory comment based on number of wins, 2-line strings, no angle brackets
  const pairs = [
    [
      'なかなかの腕前だね。ただまあ、クッキーは砕くよりも',
      '食べる方がおすすめだよ',
    ],
    [
      'お、極めたくなってきちゃった？　今日は時間に',
      '余裕があるみたいだね',
    ],
    [
      '君はもうこの道のプロフェッショナルだよ。',
      'そろそろ自分の仕事に戻った方がいいみたいだね。',
    ],
  ];
  const idx = Math.min(Math.max(1, roundsWon), 3) - 1; // 0..2
  // Panel
  const panelW = Math.min(720, W - 80);
  const panelH = 190;
  const px = (W - panelW) / 2;
  const py = H / 2 - panelH / 2 + 40;
  ctx.save();
  // shadow
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  roundRect(ctx, px + 4, py + 6, panelW, panelH, 14);
  ctx.fill();
  // body
  ctx.fillStyle = 'rgba(20,24,32,0.85)';
  roundRect(ctx, px, py, panelW, panelH, 14);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.12)';
  ctx.lineWidth = 2;
  roundRect(ctx, px, py, panelW, panelH, 14);
  ctx.stroke();
  // Titles
  ctx.fillStyle = COLORS.good;
  ctx.textAlign = 'center';
  ctx.font = 'bold 32px system-ui, sans-serif';
  ctx.fillText('勝利！☕️✨', W / 2, py + 40);
  ctx.fillStyle = COLORS.ui;
  ctx.font = '20px system-ui, sans-serif';
  ctx.fillText(`スコア: ${score}`, W / 2, py + 70);
  // Comment 2 lines
  ctx.font = '18px system-ui, sans-serif';
  // Override line breaks for 1st and 2nd wins as requested
  let l1 = pairs[idx][0];
  let l2 = pairs[idx][1];
  if (idx === 0) {
    l1 = 'なかなかの腕前だね。';
    l2 = 'ただまあ、クッキーは砕くよりも食べる方がおすすめだよ';
  } else if (idx === 1) {
    l1 = 'お、極めたくなってきちゃった？';
    l2 = '今日は時間に余裕があるみたいだね';
  }
  ctx.fillText(l1, W / 2, py + 110);
  ctx.fillText(l2, W / 2, py + 110 + 24);
  // Restart hint (only for wins < 3)
  if (roundsWon < 3) {
    ctx.font = '18px system-ui, sans-serif';
    ctx.fillStyle = COLORS.accent;
    ctx.fillText('Enter でリスタート', W / 2, py + panelH - 20);
  }
  ctx.restore();
}

function drawGameOver() {
  drawCenteredText([
    { text: 'ゲームオーバー…', size: '36px system-ui, sans-serif' },
    { text: `スコア: ${score}`, size: '24px system-ui, sans-serif' },
    { text: 'Enter でリトライ / P でポーズ', size: '20px system-ui, sans-serif' },
  ], COLORS.danger, H / 2 - 20);
}

function drawPaused() {
  drawCenteredText([
    { text: '一時停止', size: '36px system-ui, sans-serif' },
    { text: 'P または Esc で再開', size: '20px system-ui, sans-serif' },
  ], COLORS.ui, H / 2 - 20);
}

// Start loop on load
requestAnimationFrame(loop);

// No UI button; start with Title state
