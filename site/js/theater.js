// Canvas puppet stage. All art is drawn procedurally (original), no external images.

const TAU = Math.PI * 2;
function rng(seed) { let a = seed >>> 0; return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function hash(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
function hueFor(wiki) { return hash(wiki || '') % 360; }
function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
function ease(t) { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); }
export function truncate(s, n) { s = s || ''; return s.length > n ? s.slice(0, n - 1) + '…' : s; }

const CUE_LABEL = { edit: 'Edit', bot: 'Bot edit', revert: 'Revert', new: 'New page', brawl: 'Busy page' };

class Actor {
  constructor(theater, cue) {
    this.t = theater; this.cue = cue.cue; this.ev = cue.ev; this.count = cue.count || 0;
    this.age = 0; this.dead = false; this.seed = hash((this.ev.wiki || '') + this.ev.title + (this.ev.revNew || Math.random()));
    this.r = rng(this.seed); this.hue = hueFor(this.ev.wiki); this.born = theater.wall;
    this.timeScale = 1; this.replay = false;
  }
  get z() { return this.cue === 'brawl' ? 10 : this.cue === 'new' ? this.lane - 0.5 : this.lane; }
  get url() { return this.ev.url; }
  update(dt) { this.age += dt * this.timeScale; if (this.age > this.dur) this.dead = true; }
  alpha() { const fin = clamp(this.age / 300, 0, 1); const fout = clamp((this.dur - this.age) / 500, 0, 1); return Math.min(fin, fout); }
  hit(x, y) { const b = this.box; return b && x >= b[0] && x <= b[0] + b[2] && y >= b[1] && y <= b[1] + b[3]; }
}

// ---------- drawing helpers ----------
function drawStrings(ctx, pts, barX, barY, s) {
  ctx.strokeStyle = 'rgba(240,230,210,0.45)'; ctx.lineWidth = 0.8;
  ctx.beginPath();
  for (const [px, py] of pts) { ctx.moveTo(px, py); ctx.lineTo(barX + (px - barX) * 0.35, barY); }
  ctx.stroke();
  ctx.strokeStyle = '#6b4423'; ctx.lineWidth = 4 * s; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(barX - 16 * s, barY); ctx.lineTo(barX + 16 * s, barY); ctx.moveTo(barX, barY - 8 * s); ctx.lineTo(barX, barY + 8 * s); ctx.stroke();
}

function drawPuppet(ctx, x, foot, s, phase, hue, o = {}) {
  const facing = o.facing || 1, fallen = o.fallen || 0;
  ctx.save();
  ctx.translate(x, foot);
  if (fallen) ctx.rotate(-facing * fallen * Math.PI / 2 * 0.95);
  const swing = Math.sin(phase) * (o.still ? 0.1 : 0.55);
  const bob = o.still ? 0 : Math.abs(Math.sin(phase)) * 2 * s;
  ctx.translate(0, -bob);
  const hipY = -28 * s, shY = -50 * s, headY = -61 * s;
  ctx.lineCap = 'round';
  // legs
  ctx.strokeStyle = `hsl(${hue},35%,22%)`; ctx.lineWidth = 4.5 * s;
  ctx.beginPath();
  ctx.moveTo(-3 * s, hipY); ctx.lineTo(-3 * s + Math.sin(swing) * 26 * s, hipY + Math.cos(swing) * 27 * s);
  ctx.moveTo(3 * s, hipY); ctx.lineTo(3 * s + Math.sin(-swing) * 26 * s, hipY + Math.cos(swing) * 27 * s);
  ctx.stroke();
  // torso
  ctx.fillStyle = `hsl(${hue},62%,${o.dim ? 30 : 46}%)`;
  ctx.beginPath(); ctx.moveTo(-8 * s, shY); ctx.lineTo(8 * s, shY); ctx.lineTo(10 * s, hipY + 3 * s); ctx.lineTo(-10 * s, hipY + 3 * s); ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(255,215,120,0.85)'; ctx.fillRect(-10 * s, hipY - 1 * s, 20 * s, 3 * s); // belt
  // arms
  const armA = o.armAngle != null ? o.armAngle : -swing * 0.9;
  ctx.strokeStyle = `hsl(${hue},55%,36%)`; ctx.lineWidth = 3.5 * s;
  const hx1 = -7 * s + Math.sin(swing * 0.9) * 22 * s, hy1 = shY + Math.cos(swing * 0.9) * 22 * s;
  const hx2 = 7 * s + Math.sin(armA) * 22 * s * facing, hy2 = shY + Math.cos(armA) * 22 * s;
  ctx.beginPath(); ctx.moveTo(-7 * s, shY + 2 * s); ctx.lineTo(hx1, hy1); ctx.moveTo(7 * s, shY + 2 * s); ctx.lineTo(hx2, hy2); ctx.stroke();
  if (o.sword) {
    const sa = o.swordAngle || 0;
    const ex = hx2 + Math.cos(sa) * 30 * s * facing, ey = hy2 + Math.sin(sa) * 30 * s;
    ctx.strokeStyle = '#e8edf2'; ctx.lineWidth = 2.2 * s; ctx.beginPath(); ctx.moveTo(hx2, hy2); ctx.lineTo(ex, ey); ctx.stroke();
    ctx.strokeStyle = '#c9a227'; ctx.lineWidth = 3 * s; ctx.beginPath();
    ctx.moveTo(hx2 - Math.sin(sa) * 5 * s, hy2 + Math.cos(sa) * 5 * s * facing); ctx.lineTo(hx2 + Math.sin(sa) * 5 * s, hy2 - Math.cos(sa) * 5 * s * facing); ctx.stroke();
    o.tip = [x + ex, foot + ey];
  }
  // head
  ctx.fillStyle = '#e9c49a'; ctx.beginPath(); ctx.arc(0, headY, 8.5 * s, 0, TAU); ctx.fill();
  ctx.fillStyle = '#2a1a10'; ctx.beginPath(); ctx.arc(2.8 * s * facing, headY - 1 * s, 1.3 * s, 0, TAU); ctx.arc(-1.6 * s * facing, headY - 1 * s, 1.3 * s, 0, TAU); ctx.fill();
  ctx.fillStyle = '#c0392b'; ctx.beginPath(); ctx.arc(4.5 * s * facing, headY + 3 * s, 1.6 * s, 0, TAU); ctx.fill(); // rosy cheek
  // hat
  ctx.fillStyle = `hsl(${(hue + 180) % 360},55%,40%)`;
  ctx.beginPath(); ctx.moveTo(-9 * s, headY - 5 * s); ctx.lineTo(9 * s, headY - 5 * s); ctx.lineTo(-2 * s * facing, headY - 21 * s); ctx.closePath(); ctx.fill();
  ctx.restore();
  return [[x, foot + headY - 21 * s], [x + hx1, foot + hy1], [x + hx2, foot + hy2]];
}

function drawBot(ctx, x, foot, s, phase, hue, keyRot, facing) {
  ctx.save(); ctx.translate(x, foot - Math.abs(Math.sin(phase * 1.5)) * 3 * s);
  ctx.lineCap = 'round';
  // piston legs
  ctx.strokeStyle = '#5c646b'; ctx.lineWidth = 5 * s;
  const l = Math.sin(phase) * 5 * s;
  ctx.beginPath(); ctx.moveTo(-6 * s, -18 * s); ctx.lineTo(-6 * s + l, 0); ctx.moveTo(6 * s, -18 * s); ctx.lineTo(6 * s - l, 0); ctx.stroke();
  // body
  const g = ctx.createLinearGradient(-14 * s, 0, 14 * s, 0);
  g.addColorStop(0, '#7f8a93'); g.addColorStop(0.45, '#d6dde2'); g.addColorStop(1, '#6d7780');
  ctx.fillStyle = g; ctx.strokeStyle = '#3b4248'; ctx.lineWidth = 1.5 * s;
  ctx.beginPath(); ctx.rect(-14 * s, -48 * s, 28 * s, 30 * s); ctx.fill(); ctx.stroke();
  ctx.fillStyle = `hsl(${hue},60%,45%)`; ctx.fillRect(-9 * s, -40 * s, 18 * s, 6 * s);
  ctx.fillStyle = '#3b4248';
  for (const [rx, ry] of [[-11, -45], [11, -45], [-11, -21], [11, -21]]) { ctx.beginPath(); ctx.arc(rx * s, ry * s, 1.2 * s, 0, TAU); ctx.fill(); }
  // gear on chest
  ctx.save(); ctx.translate(0, -27 * s); ctx.rotate(keyRot); ctx.fillStyle = '#c9a227';
  ctx.beginPath(); for (let i = 0; i < 8; i++) { const a = i / 8 * TAU; ctx.rect(Math.cos(a) * 4 * s - 1.2 * s, Math.sin(a) * 4 * s - 1.2 * s, 2.4 * s, 2.4 * s); } ctx.fill();
  ctx.beginPath(); ctx.arc(0, 0, 3.6 * s, 0, TAU); ctx.fill(); ctx.restore();
  // head
  ctx.fillStyle = '#aab3ba'; ctx.strokeStyle = '#3b4248';
  ctx.beginPath(); ctx.rect(-9 * s, -62 * s, 18 * s, 13 * s); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#ffb300'; ctx.beginPath(); ctx.arc(-3.5 * s + facing * s, -56 * s, 2 * s, 0, TAU); ctx.arc(3.5 * s + facing * s, -56 * s, 2 * s, 0, TAU); ctx.fill();
  ctx.strokeStyle = '#3b4248'; ctx.beginPath(); ctx.moveTo(0, -62 * s); ctx.lineTo(0, -70 * s); ctx.stroke();
  ctx.fillStyle = (Math.sin(phase * 3) > 0) ? '#ff5252' : '#7a1f1f'; ctx.beginPath(); ctx.arc(0, -71 * s, 2 * s, 0, TAU); ctx.fill();
  // wind-up key on the back
  const kx = -facing * 16 * s, ky = -34 * s, w = Math.cos(keyRot) * 7 * s;
  ctx.strokeStyle = '#c9a227'; ctx.lineWidth = 2.5 * s;
  ctx.beginPath(); ctx.moveTo(-facing * 14 * s, ky); ctx.lineTo(kx, ky); ctx.stroke();
  ctx.beginPath(); ctx.ellipse(kx - facing * 2 * s, ky - 6 * s, Math.abs(w) / 2 + 0.5, 5 * s, 0, 0, TAU); ctx.ellipse(kx - facing * 2 * s, ky + 6 * s, Math.abs(w) / 2 + 0.5, 5 * s, 0, 0, TAU); ctx.stroke();
  ctx.restore();
}

function star(ctx, x, y, r, rot) {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) { const a = rot + i / 10 * TAU; const rr = i % 2 ? r * 0.45 : r; ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); }
  ctx.closePath(); ctx.fill();
}

function ribbon(ctx, cx, y, w, h, fill) {
  ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.fillRect(cx - w / 2 + 4, y + 4, w, h);
  ctx.fillStyle = '#7a1414';
  ctx.beginPath(); ctx.moveTo(cx - w / 2 - 22, y + 8); ctx.lineTo(cx - w / 2, y + 8); ctx.lineTo(cx - w / 2, y + h + 8); ctx.lineTo(cx - w / 2 - 22, y + h + 8); ctx.lineTo(cx - w / 2 - 12, y + 8 + h / 2); ctx.closePath(); ctx.fill();
  ctx.beginPath(); ctx.moveTo(cx + w / 2 + 22, y + 8); ctx.lineTo(cx + w / 2, y + 8); ctx.lineTo(cx + w / 2, y + h + 8); ctx.lineTo(cx + w / 2 + 22, y + h + 8); ctx.lineTo(cx + w / 2 + 12, y + 8 + h / 2); ctx.closePath(); ctx.fill();
  ctx.fillStyle = fill; ctx.fillRect(cx - w / 2, y, w, h);
  ctx.strokeStyle = '#e9c46a'; ctx.lineWidth = 2; ctx.strokeRect(cx - w / 2 + 3, y + 3, w - 6, h - 6);
}

// ---------- actors ----------
class Walker extends Actor {
  constructor(t, cue) {
    super(t, cue);
    this.dir = this.r() < 0.5 ? 1 : -1; this.lane = Math.floor(this.r() * t.lanes);
    this.speed = (0.07 + this.r() * 0.05) * (cue.cue === 'bot' ? 0.75 : 1); // fraction of width per second
    this.dur = (1.15 / this.speed) * 1000; this.phase = this.r() * TAU; this.keyRot = 0;
  }
  update(dt) { super.update(dt); this.phase += dt * this.timeScale * (this.cue === 'bot' ? 0.012 : 0.009); this.keyRot += dt * this.timeScale * 0.006; }
  draw(ctx, label) {
    const t = this.t, s = t.scale * (0.8 + this.lane * 0.12);
    const p = this.age / this.dur;
    const x = this.dir > 0 ? t.left - 40 + p * (t.right - t.left + 80) : t.right + 40 - p * (t.right - t.left + 80);
    const foot = t.laneY(this.lane);
    ctx.globalAlpha = this.alpha();
    if (this.cue === 'bot') {
      drawBot(ctx, x, foot, s, this.phase, this.hue, this.keyRot, this.dir);
      this.box = [x - 18 * s, foot - 74 * s, 36 * s, 74 * s];
    } else {
      const pts = drawPuppet(ctx, x, foot, s, this.phase, this.hue, { facing: this.dir });
      drawStrings(ctx, pts, x, t.barY, s);
      this.box = [x - 20 * s, foot - 84 * s, 40 * s, 84 * s];
    }
    if (label) t.label(x, foot + 12 * s, this);
    ctx.globalAlpha = 1;
  }
}

class Duel extends Actor {
  constructor(t, cue) { super(t, cue); this.dur = 5600; this.lane = Math.floor(this.r() * t.lanes); this.cx = t.left + (0.2 + this.r() * 0.6) * (t.right - t.left); this.sparks = []; this.lastClash = 0; }
  draw(ctx, label) {
    const t = this.t, s = t.scale * (0.85 + this.lane * 0.12), a = this.age, foot = t.laneY(this.lane);
    const meet = 30 * s;
    const approach = ease(a / 1200), exit = ease((a - 4300) / 1200);
    const lx = this.cx - meet - (1 - approach) * 220 * s, rx = this.cx + meet + (1 - approach) * 220 * s + exit * 300 * s;
    const fighting = a > 1100 && a < 3500;
    const swA = fighting ? Math.sin(a / 90) * 0.9 - 0.4 : -0.6;
    const fallen = ease((a - 3500) / 600);
    ctx.globalAlpha = this.alpha();
    const lo = { facing: 1, sword: true, swordAngle: swA, fallen, still: fighting, armAngle: fighting ? 1.2 + Math.sin(a / 90) * 0.4 : null, dim: true };
    const ro = { facing: -1, sword: true, swordAngle: -swA * 0.8 - 0.3, still: fighting || a > 3500 && a < 4300, armAngle: fighting ? 1.2 + Math.cos(a / 90) * 0.4 : null };
    const p1 = drawPuppet(ctx, lx, foot, s, a / 110, this.hue, lo);
    const p2 = drawPuppet(ctx, rx, foot, s, a / 110, (this.hue + 140) % 360, ro);
    drawStrings(ctx, p1, lx, t.barY, s); drawStrings(ctx, p2, rx, t.barY, s);
    if (fighting && Math.sin(a / 90) > 0.95 && a - this.lastClash > 160) {
      this.lastClash = a; t.sfx && t.sfx.clank();
      if (!t.calm) for (let i = 0; i < 8; i++) this.sparks.push({ x: this.cx, y: foot - 52 * s, vx: (this.r() - 0.5) * 0.5, vy: -this.r() * 0.4, life: 400 });
    }
    ctx.fillStyle = '#ffe082';
    for (const sp of this.sparks) { sp.x += sp.vx * 16; sp.y += sp.vy * 16; sp.vy += 0.03; sp.life -= 16 * this.timeScale; ctx.fillRect(sp.x, sp.y, 2.5, 2.5); }
    this.sparks = this.sparks.filter((sp) => sp.life > 0);
    if (a > 800 && a < 4600) {
      ctx.font = `bold ${Math.round(13 * t.scale)}px Georgia, serif`; ctx.textAlign = 'center';
      ctx.fillStyle = '#ffeb99'; ctx.fillText('⚔ REVERT ⚔', this.cx, foot - 100 * s);
    }
    this.box = [lx - 30 * s, foot - 110 * s, rx - lx + 60 * s, 110 * s];
    if (label || a > 800 && a < 4600) t.label(this.cx, foot + 12 * s, this, true);
    ctx.globalAlpha = 1;
  }
}

class Booth extends Actor {
  constructor(t, cue) { super(t, cue); this.dur = 6500; this.cx = t.left + (0.12 + this.r() * 0.76) * (t.right - t.left); this.lane = Math.floor(this.r() * t.lanes); }
  draw(ctx) {
    const t = this.t, s = t.scale * (0.9 + this.lane * 0.1), a = this.age;
    const w = 120 * s, h = 92 * s, foot = t.laneY(this.lane);
    const rise = ease(a / 600) * (1 - ease((a - 5800) / 600));
    const top = foot - h * rise - 10 * s, x0 = this.cx - w / 2;
    ctx.save(); ctx.beginPath(); ctx.rect(x0 - 10, t.top, w + 20, foot - t.top + 4); ctx.clip();
    // frame
    ctx.fillStyle = '#5b3a1e'; ctx.fillRect(x0 - 6 * s, top - 18 * s, w + 12 * s, h + 18 * s);
    ctx.fillStyle = '#f3e6c4'; ctx.fillRect(x0, top, w, h - 8 * s);
    // revealed title
    ctx.fillStyle = '#3a2410'; ctx.textAlign = 'center';
    ctx.font = `italic ${Math.round(9 * s + 2)}px Georgia, serif`; ctx.fillText('A new page opens:', this.cx, top + 20 * s);
    ctx.font = `bold ${Math.round(11 * s + 2)}px Georgia, serif`;
    const title = this.ev.title, half = Math.ceil(title.length / 2);
    if (title.length > 18) { ctx.fillText(truncate(title.slice(0, half), 20), this.cx, top + 42 * s); ctx.fillText(truncate(title.slice(half), 20), this.cx, top + 58 * s); }
    else ctx.fillText(title, this.cx, top + 48 * s);
    ctx.font = `${Math.round(8 * s + 2)}px Georgia, serif`; ctx.fillText(this.ev.wiki, this.cx, top + h - 16 * s);
    // curtains
    const open = ease((a - 700) / 1400) * (1 - ease((a - 5000) / 700));
    const cw = (w / 2) * (1 - open * 0.85);
    for (const side of [-1, 1]) {
      const cx0 = side < 0 ? x0 : x0 + w - cw;
      const g = ctx.createLinearGradient(cx0, 0, cx0 + cw, 0);
      g.addColorStop(0, '#7d0e0e'); g.addColorStop(0.5, '#c0262d'); g.addColorStop(1, '#7d0e0e');
      ctx.fillStyle = g; ctx.fillRect(cx0, top, cw, h - 8 * s);
      ctx.strokeStyle = 'rgba(40,0,0,0.5)'; ctx.lineWidth = 1;
      ctx.beginPath(); for (let i = 1; i < 4; i++) { const fx = cx0 + cw * i / 4; ctx.moveTo(fx, top); ctx.lineTo(fx, top + h - 8 * s); } ctx.stroke();
    }
    // sign
    ctx.fillStyle = '#c9a227'; ctx.fillRect(this.cx - 30 * s, top - 16 * s, 60 * s, 13 * s);
    ctx.fillStyle = '#3a2410'; ctx.font = `bold ${Math.round(8 * s + 1)}px Georgia, serif`; ctx.fillText('NEW PAGE', this.cx, top - 6 * s);
    ctx.restore();
    this.box = [x0 - 6 * s, top - 18 * s, w + 12 * s, h + 18 * s];
  }
}

class Brawl extends Actor {
  constructor(t, cue) { super(t, cue); this.dur = 7500; this.cx = t.left + (0.25 + this.r() * 0.5) * (t.right - t.left); this.lane = 1; this.words = ['POW!', 'BAM!', 'WHACK!', 'THWACK!', 'BONK!', 'ZAP!']; this.lastThud = 0; }
  draw(ctx) {
    const t = this.t, s = t.scale, a = this.age, foot = t.laneY(Math.min(1, t.lanes - 1));
    const grow = ease(a / 500) * (1 - ease((a - 6800) / 700));
    const R = (55 + Math.min(this.count, 10) * 4) * s * grow;
    const cy = foot - 40 * s;
    ctx.globalAlpha = this.alpha();
    const r = rng(this.seed + Math.floor(a / 120));
    const shake = t.calm ? 0 : 3 * s;
    // flailing limbs
    ctx.strokeStyle = '#3a2410'; ctx.lineWidth = 4 * s; ctx.lineCap = 'round';
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const ang = i / 8 * TAU + Math.sin(a / 140 + i) * 0.6;
      ctx.moveTo(this.cx + Math.cos(ang) * R * 0.6, cy + Math.sin(ang) * R * 0.5);
      ctx.lineTo(this.cx + Math.cos(ang) * R * 1.25, cy + Math.sin(ang) * R * 0.95);
    }
    ctx.stroke();
    // dust cloud
    ctx.fillStyle = '#eadfc8'; ctx.strokeStyle = '#8a6b45'; ctx.lineWidth = 2;
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const ang = i / 10 * TAU; const rr = R * (0.45 + r() * 0.2);
      const px = this.cx + Math.cos(ang) * R * 0.62 + (r() - 0.5) * shake, py = cy + Math.sin(ang) * R * 0.45 + (r() - 0.5) * shake;
      ctx.moveTo(px + rr, py); ctx.arc(px, py, rr, 0, TAU);
    }
    ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.arc(this.cx, cy, R * 0.6, 0, TAU); ctx.fillStyle = '#eadfc8'; ctx.fill();
    // stars and words
    ctx.fillStyle = '#ffd54f';
    for (let i = 0; i < 5; i++) star(ctx, this.cx + (r() - 0.5) * R * 2, cy + (r() - 0.5) * R * 1.3, 6 * s, a / 300 + i);
    ctx.font = `900 ${Math.round(16 * s)}px Impact, 'Arial Black', sans-serif`; ctx.textAlign = 'center';
    const w = this.words[Math.floor(a / 450 + this.seed) % this.words.length];
    ctx.fillStyle = '#d32f2f'; ctx.fillText(w, this.cx + Math.sin(a / 450) * R * 0.5, cy - R * 0.1);
    if (a - this.lastThud > 900 && a < 6500) { this.lastThud = a; t.sfx && t.sfx.brawl(); }
    // banner with real article title
    const title = truncate(this.ev.title, t.narrow ? 26 : 44);
    ctx.font = `bold ${Math.round(14 * s + 2)}px Georgia, serif`;
    const bw = Math.min(t.right - t.left - 60, ctx.measureText(title).width + 40 * s);
    const by = cy - R - 64 * s;
    const bx = clamp(this.cx, t.left + bw / 2 + 30, t.right - bw / 2 - 30);
    ribbon(ctx, bx, by, bw, 40 * s, '#f3e6c4');
    ctx.fillStyle = '#3a2410'; ctx.fillText(title, bx, by + 18 * s);
    ctx.font = `italic ${Math.round(9 * s + 2)}px Georgia, serif`;
    ctx.fillText(`${this.count} edits in ${Math.round(t.busyWindowMs / 60000)} min · ${this.ev.wiki}`, bx, by + 32 * s);
    this.box = [Math.min(this.cx - R * 1.3, bx - bw / 2), by, Math.max(R * 2.6, bw), foot - by + 10];
    ctx.globalAlpha = 1;
  }
}

const CLASSES = { edit: Walker, bot: Walker, revert: Duel, new: Booth, brawl: Brawl };

export class Theater {
  constructor(canvas, { sfx, onAggregate } = {}) {
    this.canvas = canvas; this.ctx = canvas.getContext('2d', { alpha: false }); this.sfx = sfx; this.onAggregate = onAggregate;
    this.actors = []; this.queue = []; this.speed = 1; this.paused = false; this.calm = false; this.wall = 0;
    this.aggregated = { edit: 0, bot: 0, revert: 0, new: 0, brawl: 0 }; this.aggRecent = 0;
    this.admitTimes = []; this.lastBrawlCue = null; this.replayActor = null; this.hover = null; this.busyWindowMs = 120000;
    this.frames = 0; this.fpsSamples = []; this.lastFrame = 0; this.audienceBob = 0;
    this.resize(); window.addEventListener('resize', () => this.resize());
  }
  resize() {
    const r = this.canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.w = Math.max(320, r.width); this.h = Math.max(240, r.height); this.dpr = dpr;
    this.canvas.width = Math.round(this.w * dpr); this.canvas.height = Math.round(this.h * dpr);
    this.narrow = this.w < 640;
    this.scale = this.narrow ? clamp(this.w / 520, 0.6, 1) : clamp(Math.min(this.w / 900, this.h / 520), 0.55, 1.5);
    this.left = this.w * 0.08; this.right = this.w * 0.92; this.top = this.h * 0.13; this.barY = this.h * 0.2;
    this.floorTop = this.h * 0.68; this.floorBot = this.h * 0.9; this.lanes = this.narrow ? 2 : 3;
    this.maxActors = this.narrow ? 12 : 22; this.maxPerSec = this.narrow ? 2 : 3;
    this.typeLimit = this.narrow ? { brawl: 1, new: 1, revert: 2 } : { brawl: 2, new: 3, revert: 4 };
    this.buildBackdrop();
  }
  laneY(i) { return this.floorTop + (this.floorBot - this.floorTop) * ((i + 0.6) / (this.lanes + 0.2)); }
  buildBackdrop() {
    const c = document.createElement('canvas'); c.width = this.canvas.width; c.height = this.canvas.height;
    const g = c.getContext('2d'); g.scale(this.dpr, this.dpr);
    const W = this.w, H = this.h;
    // back wall
    const bg = g.createRadialGradient(W / 2, H * 0.45, 20, W / 2, H * 0.45, W * 0.7);
    bg.addColorStop(0, '#3b2a4a'); bg.addColorStop(1, '#120b18'); g.fillStyle = bg; g.fillRect(0, 0, W, H);
    // painted backdrop: hills and moon
    g.fillStyle = 'rgba(255,240,200,0.12)'; g.beginPath(); g.arc(W * 0.72, H * 0.32, H * 0.08, 0, TAU); g.fill();
    g.fillStyle = '#241a2e'; g.beginPath(); g.moveTo(0, this.floorTop);
    for (let x = 0; x <= W; x += W / 12) g.lineTo(x, this.floorTop - 30 - Math.sin(x / W * 7) * 25 - Math.cos(x / W * 3) * 20);
    g.lineTo(W, this.floorTop); g.closePath(); g.fill();
    // floor boards
    const fg = g.createLinearGradient(0, this.floorTop, 0, H); fg.addColorStop(0, '#5a3b22'); fg.addColorStop(1, '#2b1a0e');
    g.fillStyle = fg; g.fillRect(0, this.floorTop, W, H - this.floorTop);
    g.strokeStyle = 'rgba(0,0,0,0.35)'; g.lineWidth = 1;
    for (let i = 0; i < 7; i++) { const y = this.floorTop + (H - this.floorTop) * (i / 7) ** 1.4; g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); }
    for (let i = -10; i <= 10; i++) { g.beginPath(); g.moveTo(W / 2 + i * W * 0.05, this.floorTop); g.lineTo(W / 2 + i * W * 0.12, H); g.stroke(); }
    // side curtains
    for (const side of [0, 1]) {
      const x0 = side ? W - this.left : 0, cw = this.left;
      const cg = g.createLinearGradient(x0, 0, x0 + cw, 0);
      cg.addColorStop(0, '#5e0b0b'); cg.addColorStop(0.5, '#b3202a'); cg.addColorStop(1, '#5e0b0b');
      g.fillStyle = cg; g.fillRect(x0, 0, cw, H);
      g.strokeStyle = 'rgba(30,0,0,0.5)'; for (let i = 1; i < 4; i++) { g.beginPath(); g.moveTo(x0 + cw * i / 4, 0); g.lineTo(x0 + cw * i / 4, H); g.stroke(); }
      g.fillStyle = '#c9a227'; g.fillRect(side ? x0 : x0 + cw - 6, H * 0.45, 6, 18);
    }
    // valance (pelmet) with scallops
    const vg = g.createLinearGradient(0, 0, 0, this.top); vg.addColorStop(0, '#7d0e0e'); vg.addColorStop(1, '#b3202a');
    g.fillStyle = vg; g.beginPath(); g.moveTo(0, 0); g.lineTo(W, 0); g.lineTo(W, this.top * 0.8);
    const n = Math.max(6, Math.round(W / 90));
    for (let i = n; i >= 0; i--) { const x = W * i / n; g.quadraticCurveTo(x + W / n / 2, this.top * 1.15, x, this.top * 0.8); }
    g.closePath(); g.fill();
    g.strokeStyle = '#e9c46a'; g.lineWidth = 3; g.beginPath(); g.moveTo(0, this.top * 0.25); g.lineTo(W, this.top * 0.25); g.stroke();
    g.fillStyle = '#e9c46a'; g.font = `bold ${Math.round(clamp(W / 40, 12, 24))}px Georgia, serif`; g.textAlign = 'center';
    g.fillText('✦ EDIT WAR PUPPET THEATER ✦', W / 2, this.top * 0.62);
    // footlight glow
    const lg = g.createLinearGradient(0, this.floorBot - 40, 0, H); lg.addColorStop(0, 'rgba(255,200,90,0)'); lg.addColorStop(1, 'rgba(255,200,90,0.18)');
    g.fillStyle = lg; g.fillRect(0, this.floorBot - 40, W, H - this.floorBot + 40);
    g.fillStyle = '#1a0f08'; g.fillRect(0, this.floorBot + 10, W, H - this.floorBot - 10);
    for (let i = 0; i < 12; i++) { g.fillStyle = '#ffd77a'; g.beginPath(); g.ellipse(W * (i + 0.5) / 12, this.floorBot + 10, 10, 4, 0, 0, Math.PI); g.fill(); }
    this.backdrop = c;
  }
  // Throttled admission: at most maxPerSec actors per second and maxActors on stage. Everything else is
  // counted as "backstage" (aggregated) so the page stays smooth during busy periods.
  admit(cue, now) {
    const prio = cue.cue === 'brawl' ? 3 : cue.cue === 'revert' ? 2 : cue.cue === 'new' ? 1 : 0;
    this.queue.push({ cue, prio, at: now });
    if (this.queue.length > 40) {
      this.queue.sort((a, b) => b.prio - a.prio || b.at - a.at);
      for (const d of this.queue.splice(30)) this.aggregate(d.cue);
    }
  }
  aggregate(cue) { this.aggregated[cue.cue]++; this.aggRecent++; }
  pump(now) {
    while (this.admitTimes.length && this.admitTimes[0] < now - 1000) this.admitTimes.shift();
    const perSec = this.maxPerSec * clamp(this.speed, 0.5, 2);
    if (!this.queue.length) return;
    this.queue.sort((a, b) => b.prio - a.prio || a.at - b.at);
    while (this.queue.length && this.admitTimes.length < perSec) {
      const item = this.queue[0];
      if (now - item.at > 6000) { this.queue.shift(); this.aggregate(item.cue); continue; }
      const lim = this.typeLimit[item.cue.cue];
      if (lim != null && this.actors.filter((a) => a.cue === item.cue.cue).length >= lim) { this.queue.shift(); this.aggregate(item.cue); continue; }
      if (this.actors.length >= this.maxActors) {
        if (item.prio > 0) { const i = this.actors.findIndex((a) => a.cue === 'edit' || a.cue === 'bot'); if (i >= 0) { this.aggregate({ cue: this.actors[i].cue }); this.actors.splice(i, 1); } else break; }
        else break;
      }
      this.queue.shift(); this.spawn(item.cue); this.admitTimes.push(now);
    }
  }
  spawn(cue) {
    const A = CLASSES[cue.cue]; if (!A) return;
    const a = new A(this, cue); this.actors.push(a);
    if (cue.cue === 'brawl') this.lastBrawlCue = cue;
    if (!this.sfx) return;
    if (cue.cue === 'edit') this.sfx.step(); else if (cue.cue === 'bot') this.sfx.tick(); else if (cue.cue === 'new') this.sfx.curtain();
  }
  replayLastBrawl() {
    if (!this.lastBrawlCue) return false;
    const a = new Brawl(this, this.lastBrawlCue); a.timeScale = 0.3; a.replay = true; this.replayActor = a; this.sfx && this.sfx.fanfare();
    return true;
  }
  frame(now) {
    const dt = this.lastFrame ? Math.min(now - this.lastFrame, 100) : 16; this.lastFrame = now; this.wall = now;
    this.fpsSamples.push(dt); if (this.fpsSamples.length > 600) this.fpsSamples.shift();
    const ctx = this.ctx; ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.drawImage(this.backdrop, 0, 0, this.w, this.h);
    const sdt = this.paused ? 0 : dt * this.speed;
    if (this.replayActor) {
      for (const a of this.actors) a.draw(ctx, false);
      ctx.fillStyle = 'rgba(40,25,10,0.55)'; ctx.fillRect(0, 0, this.w, this.h);
      this.replayActor.update(dt * (this.paused ? 0 : 1));
      this.replayActor.draw(ctx, true);
      ctx.fillStyle = '#ffe9a8'; ctx.font = `bold ${Math.round(14 * this.scale + 4)}px Georgia, serif`; ctx.textAlign = 'center';
      ctx.fillText('◉ SLOW-MOTION REPLAY: LAST BRAWL', this.w / 2, this.top + 26 * this.scale);
      if (this.replayActor.dead) this.replayActor = null;
    } else {
      if (!this.paused) this.pump(now);
      this.actors.sort((a, b) => a.z - b.z);
      const labelFrom = this.actors.length - (this.narrow ? 3 : 6);
      for (let i = 0; i < this.actors.length; i++) {
        const a = this.actors[i]; a.update(sdt);
        a.draw(ctx, a === this.hover || (a.born >= 0 && this.byAge(a) >= labelFrom));
      }
      this.actors = this.actors.filter((a) => !a.dead);
    }
    this.drawAudience(ctx, dt);
  }
  byAge(a) { if (!this._ages || this._agesFrame !== this.wall) { this._ages = new Map([...this.actors].sort((x, y) => x.born - y.born).map((x, i) => [x, i])); this._agesFrame = this.wall; } return this._ages.get(a); }
  drawAudience(ctx, dt) {
    // Aggregated (backstage) events make the audience bob: a cheap way to show volume without more actors.
    this.aggRecent *= Math.pow(0.5, dt / 1500);
    const excite = clamp(this.aggRecent / 30, 0, 1);
    this.audienceBob += dt * (0.004 + excite * 0.02);
    const y0 = this.h - 2, n = Math.round(this.w / 26);
    ctx.fillStyle = '#0a0604'; ctx.beginPath();
    for (let i = 0; i <= n; i++) {
      const x = i * this.w / n + 6, bob = this.calm ? 0 : Math.sin(this.audienceBob + i * 1.7) * 3 * (0.3 + excite);
      ctx.moveTo(x + 10, y0 - 14 + bob); ctx.arc(x, y0 - 14 + bob, 10, 0, TAU);
      ctx.rect(x - 13, y0 - 8 + bob, 26, 12);
    }
    ctx.fill();
  }
  label(x, y, actor, force) {
    const ctx = this.ctx;
    ctx.font = `${Math.round(10 * this.scale + 2)}px Georgia, serif`; ctx.textAlign = 'center';
    const txt = truncate(actor.ev.title, this.narrow ? 18 : 28);
    const w = ctx.measureText(txt).width + 10;
    ctx.fillStyle = 'rgba(20,10,5,0.72)'; ctx.fillRect(x - w / 2, y - 2, w, 16 * this.scale);
    ctx.fillStyle = actor === this.hover ? '#ffe082' : '#f3e6c4'; ctx.fillText(txt, x, y + 10 * this.scale);
  }
  pick(x, y) {
    if (this.replayActor) return this.replayActor.hit(x, y) ? this.replayActor : null;
    for (let i = this.actors.length - 1; i >= 0; i--) if (this.actors[i].hit(x, y)) return this.actors[i];
    return null;
  }
  fps() { const s = this.fpsSamples.slice(-120); const avg = s.reduce((a, b) => a + b, 0) / (s.length || 1); return 1000 / avg; }
}
export { CUE_LABEL };
