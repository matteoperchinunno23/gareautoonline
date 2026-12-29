// Pilota automatico: segue la linea ideale con la stessa fisica del giocatore.
import { tyreWater, torqueAt } from './physics.js';
const G = 9.81, clamp = (v, a, b) => v < a ? a : v > b ? b : v, mod = (a, n) => ((a % n) + n) % n;

// Profilo di velocità limite sulla linea ideale (passate avanti e indietro)
export function speedProfile(track, spec, k = 1, setup = {}) {
  const N = track.N, v = new Float32Array(N), ds = track.ds, m = spec.mass + 100, mu = spec.mu * (spec.muRoad ? 0.85 : 0.89) * k, cl = 0.6 * spec.cla * (1 + 0.09 * (setup.wing || 0)), cd = 0.6 * spec.cda; const vm = 112;
  for (let i = 0; i < N; i++) { const c = Math.abs(track.kline[i]), bk = -track.bank[i] * Math.sign(track.kline[i]); const den = c * m - mu * cl * 0.93; v[i] = den <= 0 ? vm : Math.min(vm, Math.sqrt(mu * m * G * (1 + bk * 1.2) / den)); }
  const P = spec.power * 735 * 0.88;
  for (let q = 0; q < 2 * N; q++) { const i = mod(N - 1 - q, N), n = (i + 1) % N, vn = v[n], F = mu * (m * G + cl * vn * vn), lat = m * vn * vn * Math.abs(track.kline[i]); const a = Math.sqrt(Math.max(0, F * F - lat * lat)) / m * 0.84 + cd * vn * vn / m + G * track.slope[i]; v[i] = Math.min(v[i], Math.sqrt(vn * vn + 2 * a * ds)); }
  const brakeOnly = Float32Array.from(v); const drv = spec.split ? 0.92 : 0.62;
  for (let q = 0; q < 2 * N; q++) { const i = q % N, n = (i + 1) % N, vv = v[i], F = mu * (m * G * drv + cl * vv * vv * 0.57), lat = m * vv * vv * Math.abs(track.kline[i]) * 0.8; const a = Math.min(P / Math.max(vv, 12), Math.sqrt(Math.max(0, F * F - lat * lat))) / m - cd * vv * vv / m - G * track.slope[i]; v[n] = Math.min(v[n], Math.sqrt(Math.max(9, vv * vv + 2 * a * ds))); }
  return { v, limit: brakeOnly };
}
export const lapEstimate = (track, prof) => { let t = 0; for (let i = 0; i < track.N; i++) t += track.ds / prof.v[i]; return t; };

export const TUNE = { ph: 0, pk: 0.05, g: 4.2, ke: 3.8, yd: 0.115, us: 0.0002, gy: 0.0026, sl: 1.12, p0: -2.2 };
export class Driver {
  constructor(car, skill = 0.95, seed = 1) { this.car = car; this.skill = skill; this.seed = seed; this.off = 0; this.offT = 0; this.k = -1; this.stuck = 0; this.reverse = 0; this.pit = null; Object.assign(car.assist, { abs: true, tc: true, esc: true, auto: true, ease: 0 }); this.err = 0; this.t = seed * 10; }
  refresh(env) { // ricalcola il profilo quando cambiano le condizioni
    const c = this.car, w = c.wheels, wear = (w[0].wear + w[1].wear + w[2].wear + w[3].wear) / 4, T = (w[0].T + w[1].T + w[2].T + w[3].T) / 4 - c.tyre.topt; const g = Math.pow(tyreWater(c.tyre, env.water), 1) * c.tyre.g * (1 - 0.2 * wear * wear - 0.06 * wear) * (1 - 0.25 * Math.min(1, (T / 95) ** 2)) * (1 - 0.2 * c.damage) * (1 - (env.water > 0.45 ? (env.water - 0.45) * 0.25 * c.tyre.aqua : 0)) * (1 - Math.min(1, env.water * 2.5) * (c.spec.muRoad ? (c.spec.split ? 0.10 : 0.16) : 0.05)); const k = Math.round(g * this.skill * (c.spec.aiK || 1) * 60) / 60;
    if (Math.abs(k - this.k) > 0.012) { this.k = k; this.prof = speedProfile(c.track, c.spec, k, c.setup); }
  }
  // cars: tutte le vetture; ritorna gli input. box: {s, stop} se deve fermarsi ai box
  update(dt, env, cars) {
    const c = this.car, t = c.track, S = c.spec, q = c.q0, v = Math.max(0, c.vx), inp = c.input; this.t += dt; if (!this.prof || (this.tick = (this.tick || 0) + dt) > 3) { this.tick = 0; this.refresh(env); }
    const half = c.half[0], room = t.hw - half - 0.25 - Math.min(0.5, env.water); const pu = t.pitU(q.s), inPit = this.pit && pu >= 0 && this.pit.state !== 'done';
    // --- traffico
    let want = 0, vCap = 1e9; const lane0 = t.lerp(t.lane, q.i, q.t);
    if (!inPit) for (const o of cars) {
      if (o === c || o.ghost) continue; let ds = o.q0.s - q.s; if (ds > t.length / 2) ds -= t.length; if (ds < -t.length / 2) ds += t.length; if (ds < -7 || ds > 14 + v * 1.6) continue; const ol = o.q0.lat, w = half + o.half[0] + 0.45; const dv = v - Math.max(0, o.vx); const beside = Math.abs(ds) < 5.2;
      const ttc = ds > 4.8 ? (ds - 4.8) / Math.max(0.5, dv) : 0; if (!beside && (ttc > 3 && ds > 18)) continue; if (Math.abs(ol) > t.hw + 3) continue;
      const myT = lane0 + this.offT; if (Math.abs(ol - myT) < w || (beside && Math.abs(ol - q.lat) < w)) {
        if (beside) { const sd = q.lat >= ol ? 1 : -1; want = clamp(ol + sd * w, -room, room) - lane0; if (Math.abs(ds) < 5 && Math.abs(q.lat - ol) < w * 0.85) vCap = Math.min(vCap, Math.max(5, o.vx - (ds > 0 ? 1 : -1))); }
        else { const L = ol - w, Rr = ol + w; const cl = L > -room, cr = Rr < room; let sd = cl && cr ? (Math.abs(L - lane0) < Math.abs(Rr - lane0) ? -1 : 1) : cl ? -1 : cr ? 1 : 0; if (this.side && ((this.side < 0 && cl) || (this.side > 0 && cr))) sd = this.side; this.side = sd; if (sd) want = (sd < 0 ? L : Rr) - lane0; const ov = Math.max(0, o.vx); if (!sd || Math.abs(q.lat - ol) < w * 0.92) vCap = Math.min(vCap, Math.sqrt(ov * ov + 2 * (this.dec || 7) * Math.max(0, ds - 6.2 - v * 0.06)) + (ds > 7 ? 0.5 : -0.5)); }
      }
    }
    if (!want) this.side = 0; this.dec = 7.5 * this.k; this.offT = want; this.off += clamp(want - this.off, -dt * (want ? 3.4 : 1.6), dt * (want ? 3.4 : 1.6));
    // --- traiettoria
    const clampLat = l => clamp(l, -room, room); const ps = t.pit.side ? 1 : -1; let vt;
    const target = s => { // laterale desiderato a una certa progressiva
      if (inPit) { const u = clamp(pu + (s - q.s), 0, t.pit.len); let l = t.pitLane(u); if (this.pit.state === 'in' && this.pit.stopU !== undefined) l += 2.4 * clamp(1 - Math.abs(this.pit.stopU - u) / 13, 0, 1); return ps * l; }
      let l = clampLat(t.at(t.lane, s) + this.off); if (this.pit && this.pit.state === 'in') { const d = mod(t.pit.a - s, t.length); if (d < 220) l += (ps * (t.hw - 1.8) - l) * clamp(1 - (d - 60) / 160, 0, 1); else if (d > t.length - 30) l = ps * (t.hw - 1.5); } return l; };
    const s0 = q.s + 0.5 + v * TUNE.ph, s1 = q.s + TUNE.p0 + v * TUNE.pk, A = t.pos(s0, target(s0)), B = t.pos(s0 + 4, target(s0 + 4)), beta = Math.atan2(c.R[0] * c.v[0] + c.R[6] * c.v[2], Math.max(3, v));
    const hd = Math.atan2(B.x - A.x, B.z - A.z), hc = Math.atan2(c.R[2], c.R[8]) + (v > 4 ? beta : 0); let dh = hd - hc; dh -= Math.round(dh / (2 * Math.PI)) * 2 * Math.PI;
    const el = q.lat - target(q.s), kl = -t.at(t.kline, s1), latA = kl * v * v; // el > 0: troppo a destra, sterza a sinistra
    const gn = Math.min(0.95, TUNE.g * S.wb * (1 + TUNE.gy * v * v) / Math.max(v, 4));
    let d = S.wb * kl + clamp(latA * TUNE.us * (S.muRoad ? 1.5 : 1), -0.05, 0.05) + gn * (dh + Math.atan(clamp(el, -4, 4) * TUNE.ke / (v + 6))) - (c.w[1] - kl * v) * TUNE.yd; const sr = (c.wheels[2].sy + c.wheels[3].sy) / 2; if (Math.abs(beta) > 0.07) d += beta * 0.6; const l = dh;
    if (v > 5) d = c.steerLimit(d, TUNE.sl); const ml = S.maxSteer * Math.PI / 180, st = clamp(d / ml, -1, 1); inp.steer += clamp(st - inp.steer, -dt * 5.5, dt * 5.5);
    // --- velocità
    this.err += ((Math.sin(this.t * 0.37 + this.seed * 7) + Math.sin(this.t * 0.11 + this.seed)) * 0.5 * (1 - this.skill) * 0.25 - this.err) * dt; const sv = q.s + v * 0.12 + 1; vt = t.at(this.prof.limit, sv) * (1 + this.err); const devi = Math.abs(q.lat - clampLat(lane0 + this.off)); vt *= 1 - clamp((devi - 0.9) * 0.05, 0, 0.3); if (Math.abs(this.off) > 0.5) vt *= 0.985; vt = Math.min(vt, vCap);
    if (this.pit && this.pit.state === 'in' && !inPit) { const dd = mod(t.pit.a - q.s, t.length); if (dd < 400) vt = Math.min(vt, Math.sqrt(21 * 21 + 2 * 8 * Math.max(0, dd - 8))); }
    if (inPit) { vt = 21; if (this.pit.state === 'in' && this.pit.stopU !== undefined) { const r = this.pit.stopU - pu; vt = Math.min(vt, r > 0.2 ? Math.sqrt(2 * 3.2 * r) + 0.3 : 0); if (r < 1.2 && v < 0.6) this.pit.state = 'stop'; } if (this.pit.state === 'stop') vt = 0; }
    const e = vt - v; inp.throttle = clamp(e * 0.55 + (e > -1 ? 0.25 : 0), 0, 1); inp.brake = e < -0.6 ? clamp((-e - 0.4) * 0.28, 0, 1) : 0; if (vt === 0) { inp.throttle = 0; inp.brake = 1; } const use = Math.max(Math.abs(sr), Math.abs(c.wheels[0].sy + c.wheels[1].sy) * 0.5 - 0.12); if (use > 0.6 && v > 6) inp.throttle *= clamp(1.75 - use * (1.1 + Math.min(0.5, env.water)), 0.08, 1); inp.hand = 0; if (devi > 1.4 && Math.abs(c.wheels[0].sy) > 0.85) inp.throttle *= clamp(1.5 - devi * 0.35, 0.12, 1);
    if (Math.abs(q.lat) > t.hw + 1) { inp.throttle = Math.min(inp.throttle, 0.55); }
    // --- sblocco
    if (c.gear < 0) { this.reverse -= dt; inp.steer = -Math.sign(l) * 0.8; inp.throttle = c.vx > -4.5 ? 0.45 : 0; inp.brake = 0; if (this.reverse <= 0) { c.gear = 0; c.shiftT = 0; c.shift(1); } }
    else if (!c.hold && v < 1.2 && vt > 3) { this.stuck += dt; if (this.stuck > 2.2) { this.stuck = 0; this.reverse = 1.8; this.tries = (this.tries || 0) + 1; c.gear = 0; c.shiftT = 0; c.shift(-1); } } else { this.stuck = Math.max(0, this.stuck - dt); if (v > 15) this.tries = 0; }
    return inp;
  }
}
