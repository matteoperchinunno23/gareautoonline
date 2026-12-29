// Regia delle sessioni: prove libere, qualifica, gara, weekend completo.
import { Car, DT, collide, drafts, tyreWater } from './physics.js';
import { Driver, speedProfile, lapEstimate } from './ai.js';
import { CARS, TYRES, WEATHER, DRIVERS, LIVERIES } from './data.js';
const clamp = (v, a, b) => v < a ? a : v > b ? b : v, mod = (a, n) => ((a % n) + n) % n;
export const fmt = (t, d = 3) => { if (t == null || !isFinite(t)) return '–:––.–––'; const m = Math.floor(t / 60), s = t - m * 60; return m + ':' + s.toFixed(d).padStart(d ? 3 + d : 2, '0'); };
const shuffle = (a, r) => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1));[a[i], a[j]] = [a[j], a[i]]; } return a; };

export class Weather {
  constructor(id, seed = Math.random()) {
    this.id = id; const w = this.base = WEATHER[id]; this.cloud = w.cloud; this.rain = w.rain; this.fog = w.fog; this.temp = w.temp; this.t = 0; this.seed = seed; this.water = this.eq(w.rain); const a = seed * 6.28; this.wind = [Math.cos(a) * w.wind, Math.sin(a) * w.wind]; this.flash = 0; this.next = 6 + seed * 10;
    this.plan = id === 'dynamic' ? [[0, 0], [50 + seed * 80, 0], [110 + seed * 90, 0.35 + seed * 0.5], [260 + seed * 120, 0.3 + seed * 0.6], [330 + seed * 140, 0], [700, 0]] : null;
  }
  eq(r) { return r <= 0 ? 0 : Math.min(1, 0.12 + Math.pow(r, 0.8) * 0.9); }
  update(dt) {
    this.t += dt; if (this.plan) { const P = this.plan, t = this.t % 700; let i = 0; while (i < P.length - 2 && P[i + 1][0] <= t) i++; const r = P[i][1] + (P[i + 1][1] - P[i][1]) * clamp((t - P[i][0]) / (P[i + 1][0] - P[i][0]), 0, 1); this.rain = r; const ahead = this.rainAt(t + 45); this.cloud += (clamp(0.35 + Math.max(r, ahead) * 1.4, 0, 1) - this.cloud) * dt / 14; this.fog = 0.0004 + r * 0.0017; }
    const e = this.eq(this.rain); this.water += (e - this.water) * dt / (e > this.water ? 45 : 130); this.water = clamp(this.water, 0, 1); this.flash = Math.max(0, this.flash - dt * 3.5); this.thunder = false;
    if (this.rain > 0.75) { this.next -= dt; if (this.next < 0) { this.next = 8 + Math.random() * 16; this.flash = 1; this.thunder = true; } }
    this.env = this.env || { wind: this.wind }; const E = this.env; E.water = this.water; E.rain = this.rain; E.air = this.temp; E.trackT = this.temp + (1 - this.cloud) * 14 * (1 - this.water) + 2; const g = 1 + 0.35 * Math.sin(this.t * 0.7) * Math.sin(this.t * 0.23); E.wind = [this.wind[0] * g, this.wind[1] * g]; return E;
  }
  rainAt(t) { const P = this.plan; for (let i = 0; i < P.length - 1; i++) if (t >= P[i][0] && t < P[i + 1][0]) return P[i][1] + (P[i + 1][1] - P[i][1]) * (t - P[i][0]) / (P[i + 1][0] - P[i][0]); return 0; }
}
export function bestTyre(water) { let b = 'medium', g = 0; for (const k of ['medium', 'inter', 'wet']) { const v = tyreWater(TYRES[k], water) - (k === 'medium' ? 0 : 0.01) - (water > 0.45 ? (water - 0.45) * 0.4 * TYRES[k].aqua : 0); if (v > g) { g = v; b = k; } } return b; }

export class Session {
  // cfg: {car, livery, name, mode, opponents, laps, minutes, difficulty, multi, assist, setup, tyre, damage, wear}
  constructor(track, weather, cfg, kind, grid) {
    this.track = track; this.weather = weather; this.cfg = cfg; this.kind = kind; this.time = 0; this.acc = 0; this.msgs = []; this.over = false; this.entries = []; this.env = weather.update(0); this.state = 'run'; this.flagLap = false; this.bestS = [null, null, null]; this.bestLap = null;
    const rnd = (() => { let s = Math.floor((grid ? grid.seed : Math.random()) * 1e9) || 7; return () => (s = (s * 16807) % 2147483647) / 2147483647; })(); const n = cfg.opponents;
    const field = grid ? grid.order : (() => { // composizione del campo partenti
      const names = shuffle(DRIVERS, rnd), liv = shuffle(LIVERIES.map((_, i) => i).filter(i => i !== cfg.livery), rnd); const pool = Object.keys(CARS); const f = [{ name: cfg.name, player: true, carId: cfg.car, livery: cfg.livery, num: 27 }];
      for (let i = 0; i < n; i++) f.push({ name: names[i % names.length], player: false, carId: cfg.multi ? pool[Math.floor(rnd() * pool.length)] : cfg.car, livery: liv[i % liv.length], num: 2 + Math.floor(rnd() * 96), skill: 0.80 + 0.19 * cfg.difficulty / 100 + (rnd() - 0.5) * 0.035 }); return f;
    })();
    this.field = field; const L = track.length, race = kind === 'race'; let order = field;
    if (race && !grid) { const others = field.filter(f => !f.player), at = cfg.gridPos === 'first' ? 0 : cfg.gridPos === 'last' ? n : Math.floor(n / 2); order = others.slice(); order.splice(at, 0, field.find(f => f.player)); }
    const start = bestTyre(this.env.water);
    order.forEach((f, i) => {
      const spec = CARS[f.carId], tyre = f.player ? (cfg.tyre === 'auto' ? start : cfg.tyre) : start === 'medium' && race ? ['soft', 'medium', 'medium', 'hard'][Math.floor(rnd() * 4)] : start;
      const car = new Car(spec, track, { tyre, fuel: race ? 14 + cfg.laps * L / 1000 * 0.62 : 18, assist: f.player ? { ...cfg.assist, damage: cfg.damage, wear: cfg.wear } : { damage: cfg.damage, wear: cfg.wear }, setup: f.player ? cfg.setup : {} });
      const e = { ...f, car, idx: i, lap: 0, cp: 0, lapStart: 0, last: null, best: null, valid: true, sec: [null, null, null], cur: [null, null, null], bestSec: [null, null, null], pos: i + 1, gridPos: i + 1, finished: false, warnings: 0, penalty: 0, stops: 0, prevS: 0, roll: 0, trace: new Float32Array(track.N), ref: null, pitReq: null, topSpeed: 0, sector: 0, offT: 0 };
      if (!f.player) car.tough = 0.5; if (!f.player) e.driver = new Driver(car, f.skill, i + 1 + rnd());
      if (race) { const s = -9 - i * 8.5; car.place(s, (i % 2 ? 1 : -1) * track.hw * 0.42, 0); car.hold = true; e.prevS = mod(s, L); e.cp = 7; }
      else if (f.player) this.toBox(e); else { const s = mod(L * (0.12 + 0.8 * i / Math.max(1, n + 1)), L); car.place(s, track.at(track.lane, s), Math.min(60, 0.75 * speedAt(track, spec, s))); for (const w of car.wheels) w.T = car.tyre.topt - 8; e.prevS = s; e.cp = s > L * 2 / 3 ? 7 : 0; e.valid = false; }
      this.entries.push(e);
    });
    this.player = this.entries.find(e => e.player); this.cars = this.entries.map(e => e.car); this.rank();
    if (race) { this.state = 'grid'; this.lights = 0; this.lightT = -1.5; this.goAt = 5.6 + rnd() * 2; } else this.left = cfg.minutes * 60;
    this.msg(race ? 'Preparati al via' : kind === 'quali' ? 'Qualifica: conta il giro migliore' : 'Prove libere: buona guida', 'info');
  }
  msg(t, type = 'info') { this.msgs.push({ t, type, at: this.time }); }
  boxU(e) { const p = this.track.pit, a = p.ramp + 14, b = p.len - p.ramp - 8; return b - (b - a) * (this.entries.length ? e.idx / Math.max(1, this.cfg.opponents) : 0.5); }
  toBox(e) { const p = this.track.pit, u = this.boxU(e), sg = p.side ? 1 : -1; e.car.place(p.a + u, sg * (p.lat + 2.4), 0); e.car.damage = 0; e.car.hold = false; e.prevS = e.car.q0.s; e.cp = 0; e.valid = false; e.pit = e.pit || {}; this.attach(e, 'out'); e.fromBox = true; e.lapStart = this.time; }
  attach(e, state) { if (!e.driver) { const as = { ...e.car.assist }; e.auto = new Driver(e.car, 0.9, 1); e.car.assist = as; } const d = e.driver || e.auto; d.pit = { state, stopU: this.boxU(e), t: 0 }; e.car.ghost = true; if (state === 'in' || state === 'out') e.car.pitLimiter = false; }
  requestPit(e, tyre) { if (e.pitReq && !tyre) e.pitReq = null; else e.pitReq = { tyre: tyre || bestTyre(this.weather.water) }; if (e.player) this.msg(e.pitReq ? `Sosta prenotata: ${TYRES[e.pitReq.tyre].name}. Entra in corsia box ${this.track.pit.side ? 'a destra' : 'a sinistra'}` : 'Sosta annullata', 'info'); }
  reset(e) { const c = e.car, s = c.q0.s; if (e.auto) return; const T = c.wheels.map(w => [w.T, w.wear]); c.place(s, this.track.at(this.track.lane, s), 0); c.wheels.forEach((w, i) => { w.T = T[i][0]; w.wear = T[i][1]; }); e.ghostT = 3; c.ghost = true; e.valid = false; }

  step(dt) { // dt reale; avanza a passo fisso
    if (this.over) return; this.acc = Math.min(this.acc + dt, 0.1); while (this.acc >= DT) { this.acc -= DT; this.tick(); if (this.over) break; }
  }
  tick() {
    this.time += DT; this.n = (this.n || 0) + 1; const T = this.track, L = T.length;
    if (this.n % 5 === 0) { const h = DT * 5; this.env = this.weather.update(h); for (const e of this.entries) { const d = e.driver || e.auto; if (d) d.update(h, this.env, this.cars); this.pitLogic(e, h); } drafts(this.cars); }
    if (this.state === 'grid') { this.lightT += DT; const l = clamp(Math.floor(this.lightT), 0, 5); if (l !== this.lights) { this.lights = l; this.beep = l ? 1 : 0; } if (this.lightT > this.goAt) { this.state = 'run'; this.lights = 0; this.beep = 2; this.raceStart = this.time; for (const e of this.entries) { e.car.hold = false; e.lapStart = this.time; if (e.driver) e.react = 0.12 + Math.random() * 0.25; } this.msg('Via!', 'go'); } }
    for (const e of this.entries) { if (e.react > 0) { e.react -= DT; e.car.input.throttle = 0.3; e.car.input.brake = 1; } e.car.step(this.env); }
    collide(this.cars);
    if (this.n % 3 === 0) for (const e of this.entries) this.laps(e, DT * 3);
    if (this.n % 30 === 0) { this.rank(); this.flags(); }
    if (this.left !== undefined && this.state === 'run') { this.left -= DT; if (this.left <= 0 && !this.flagLap) { this.flagLap = true; this.msg('Tempo scaduto: ultimo giro', 'flag'); if (this.player.auto) this.finish(); } if (this.flagLap && this.left < -240) this.finish(); }
  }
  laps(e, h) {
    const T = this.track, L = T.length, c = e.car, s = c.q0.s; let ds = s - e.prevS; if (ds < -L / 2) ds += L; if (ds > L / 2) ds -= L; const wrapped = e.prevS > L * 0.85 && s < L * 0.15 && ds > 0; e.prevS = s; e.topSpeed = Math.max(e.topSpeed, c.speed); if (e.done) return;
    e.dist = (e.lap - 1) * L + s + (e.lap === 0 ? 0 : 0);
    const third = Math.min(2, Math.floor(s / L * 3)); if (third === 0 && !(e.cp & 1) && e.cp === 0) e.cp |= 1; if (third === 1 && (e.cp & 1)) { if (!(e.cp & 2)) { e.cp |= 2; this.sector(e, 0); } } if (third === 2 && (e.cp & 2)) { if (!(e.cp & 4)) { e.cp |= 4; this.sector(e, 1); if (e.driver) this.strategy(e); } }
    const t = this.time - e.lapStart; if (e.lap > 0) e.trace[c.q0.i] = t; if (e.ref && e.lap > 0) e.delta = t - e.ref[c.q0.i];
    // limiti di pista: tutte e quattro le ruote oltre il cordolo
    const side = c.q0.lat > 0 ? 1 : 0; let out = true; for (const w of c.wheels) { const kw = T.lerp(T.kerb[side], w.q.i, w.q.t); if (Math.abs(w.q.lat) < T.hw + kw + 0.1) { out = false; break; } } const inPit = !!(e.auto || (e.driver && e.driver.pit)); if (out && !inPit && this.state === 'run' && T.def.theme !== 'city') { if (!e.out) { e.out = true; if (e.valid && e.lap > 0) { e.valid = false; if (e.player) { if (this.kind === 'race') { if (c.vx > 15 && ++e.warnings > 3) { e.penalty += 5; this.msg('Penalità +5 s: limiti di pista', 'bad'); } else this.msg(`Limiti di pista: avviso ${Math.min(3, e.warnings)}/3`, 'warn'); } else this.msg('Giro annullato: limiti di pista', 'warn'); } } } } else e.out = false;
    if (c.ghost && e.ghostT > 0) { e.ghostT -= h; if (e.ghostT <= 0) c.ghost = false; }
    if (c.R[4] < 0.35 || (e.driver && e.driver.tries >= 2)) { e.roll += h; if (e.roll > (e.player ? 4 : 2.5)) { e.roll = 0; this.reset(e); if (e.driver) e.driver.tries = 0; } } else e.roll = 0;
    if (!wrapped) return; const full = e.cp === 7; e.cp = 1;
    if (e.lap > 0 && full) {
      this.sector(e, 2); e.last = t; e.lastValid = e.valid && !e.fromBox; if (e.valid && !e.fromBox) { if (e.player && this.bestLap != null && t < this.bestLap) this.msg('Giro più veloce! ' + fmt(t), 'purple'); else if (e.player && (e.best == null || t < e.best)) this.msg('Miglior giro personale ' + fmt(t), 'go'); if (e.best == null || t < e.best) { e.best = t; e.ref = Float32Array.from(e.trace); let m = 0; for (let i = 0; i < T.N; i++) { if (!e.ref[i]) e.ref[i] = m; m = e.ref[i]; } } if (this.bestLap == null || t < this.bestLap) this.bestLap = t; } e.trace.fill(0);
    }
    e.fromBox = false; e.lap++; e.lapStart = this.time; e.valid = true; e.cur = [null, null, null];
    if (this.kind === 'race') {
      if (e.lap > this.cfg.laps || (this.flagLap && e.lap > 1)) { e.done = true; e.finished = true; e.total = this.time - this.raceStart + e.penalty; e.finishOrder = this.fin = (this.fin || 0) + 1; if (!this.flagLap) { this.flagLap = true; } if (e.player) { this.msg('Bandiera a scacchi', 'flag'); this.endAt = this.time + 6; e.car.assist.auto = true; e.auto = new Driver(e.car, 0.7, 1); } }
      else if (e.player && e.lap === this.cfg.laps) this.msg('Ultimo giro', 'flag'); if (e.driver) this.strategy(e);
    } else if (this.flagLap && e.player) this.finish(); else if (e.driver) this.strategy(e);
  }
  sector(e, i) { const t = this.time - e.lapStart; if (e.lap < 1) return; const base = i ? (e.cur[0] || 0) + (i > 1 ? e.cur[1] || 0 : 0) : 0, v = t - base; e.cur[i] = v; e.sec[i] = v; e.sectorCol = e.sectorCol || []; if (!e.valid || e.fromBox) { e.sectorCol[i] = 'none'; return; } e.sectorCol[i] = this.bestS[i] == null || v < this.bestS[i] ? 'purple' : e.bestSec[i] == null || v < e.bestSec[i] ? 'green' : 'yellow'; if (e.bestSec[i] == null || v < e.bestSec[i]) e.bestSec[i] = v; if (this.bestS[i] == null || v < this.bestS[i]) this.bestS[i] = v; }
  strategy(e) { const c = e.car, w = this.weather.water, best = bestTyre(w); const cur = tyreWater(c.tyre, w), alt = tyreWater(TYRES[best], w); const wear = Math.max(...c.wheels.map(q => q.wear)); const left = this.kind === 'race' ? this.cfg.laps - e.lap : 9; if (left < 1 || e.driver.pit) return; if ((alt - cur > 0.07 && c.compound !== best) || (wear > 0.55 && left > 1) || (c.damage > 0.45 && left > 1)) { e.pitReq = { tyre: best === 'medium' && left < 5 ? 'soft' : best }; e.driver.pit = { state: 'in', stopU: this.boxU(e), t: 0 }; } }
  pitLogic(e, h) {
    const T = this.track, P = T.pit, c = e.car, pu = T.pitU(c.q0.s), sg = P.side ? 1 : -1, la = c.q0.lat * sg; if (e.done) return;
    if (e.player && !e.auto && pu >= 0 && this.state === 'run') { if ((e.pitReq && la > T.hw - 2.4 && pu < P.len * 0.3) || (la > P.wallLat + 0.6 && pu > P.ramp * 0.6 && pu < P.len - P.ramp - 20)) { if (!e.pitReq) e.pitReq = { tyre: bestTyre(this.weather.water) }; this.attach(e, 'in'); this.msg('Corsia box: guida automatica', 'info'); } }
    const d = e.driver || e.auto; if (!d || !d.pit) return; const p = d.pit; if (pu >= 0) c.ghost = true;
    if (p.state === 'stop') { p.t += h; c.hold = true; const need = 2.8 + c.damage * 7 + e.idx % 3 * 0.4; p.need = need; if (p.t > need) { c.hold = false; c.fit((e.pitReq && e.pitReq.tyre) || 'medium'); c.damage = 0; c.fuel = Math.max(c.fuel, c.fuelMax * (this.kind === 'race' ? 0.5 : 1)); e.stops++; e.pitReq = null; p.state = 'out'; if (e.player) this.msg('Vai, vai, vai!', 'go'); } }
    else if (p.state === 'in' && pu > p.stopU + 6) p.state = 'out';
    if (p.state === 'out' && (pu < 0 || pu > P.len - 10)) { d.pit = null; c.ghost = false; e.ghostT = 0; if (e.player && !e.done) { e.auto = null; c.input = { steer: 0, throttle: 0.4, brake: 0, hand: 0 }; this.msg('Pista libera, a te i comandi', 'go'); } }
  }
  flags() { const p = this.player, L = this.track.length; this.yellow = false; if (this.state !== 'run' || this.time - (this.raceStart || 0) < 8) return; for (const e of this.entries) { if (e === p || e.car.ghost) continue; const d = mod(e.car.q0.s - p.car.q0.s, L); if (d > 15 && d < 380 && e.car.speed < 9) this.yellow = true; } }
  rank() {
    const E = this.entries.slice(); if (this.kind === 'race') E.sort((a, b) => a.finished && b.finished ? a.total - b.total : a.finished ? -1 : b.finished ? 1 : this.prog(b) - this.prog(a)); else E.sort((a, b) => (a.best ?? 1e9) - (b.best ?? 1e9) || a.idx - b.idx); E.forEach((e, i) => { if (this.kind === 'race' && e.player && i + 1 < e.pos && this.state === 'run') e.gain = this.time; e.pos = i + 1; }); this.order = E;
    if (this.kind === 'race') { const ld = E[0]; for (const e of E) e.gap = e === ld ? 0 : e.finished ? e.total - ld.total : (this.prog(ld) - this.prog(e)) / Math.max(18, e.car.speed * 0.5 + 22); }
  }
  prog(e) { const L = this.track.length; return e.lap === 0 ? (e.prevS > L / 2 ? e.prevS - L : e.prevS) : (e.lap - 1) * L + e.prevS; }
  frame() { if (this.endAt && this.time > this.endAt) this.finish(); }
  // chiude la sessione e completa i tempi mancanti con una stima coerente
  finish() {
    if (this.over) return; this.over = true; const T = this.track;
    if (this.kind === 'race') { const lead = this.order[0]; for (const e of this.entries) if (!e.finished) { const est = lapEstimate(T, speedProfile(T, e.car.spec, (e.skill || 0.9) * tyreWater(e.car.tyre, this.weather.water))), rem = (this.cfg.laps * T.length - this.prog(e)) / T.length; e.total = this.time - this.raceStart + rem * est + e.penalty; e.est = true; e.dnf = e.player; } this.entries.sort((a, b) => (a.dnf ? 1 : 0) - (b.dnf ? 1 : 0) || a.total - b.total); void lead; }
    else { for (const e of this.entries) if (!e.player) { const est = lapEstimate(T, speedProfile(T, e.car.spec, e.skill * tyreWater(e.car.tyre, this.weather.water))) * (1.028 + 0.012 * Math.abs(Math.sin(e.num * 12.9))); if (e.best == null || est < e.best) { e.best = est; } } this.entries.sort((a, b) => (a.best ?? 1e9) - (b.best ?? 1e9)); }
    this.entries.forEach((e, i) => e.pos = i + 1); this.order = this.entries.slice();
  }
  grid() { return { seed: Math.random(), order: this.order.map(e => ({ name: e.name, player: e.player, carId: e.carId, livery: e.livery, num: e.num, skill: e.skill })) }; }
}
const cache = new Map(); function speedAt(track, spec, s) { const k = track.id + spec.name; if (!cache.has(k)) cache.set(k, speedProfile(track, spec, 0.9)); return track.at(cache.get(k).v, s); }
