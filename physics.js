// Dinamica del veicolo: corpo rigido a 6 gradi di libertà, 4 sospensioni con barre antirollio,
// pneumatici Pacejka con slip combinato, sensibilità al carico, temperatura e usura, aerodinamica,
// trasmissione con frizione, cambio e differenziale autobloccante, freni con temperatura.
// Assi veicolo: +x sinistra, +y alto, +z avanti. Unità SI.
import { TYRES } from './data.js';
import { SURF } from './track.js';

const G = 9.81, RHO = 1.2, clamp = (v, a, b) => v < a ? a : v > b ? b : v;
export const DT = 1 / 300;
const GRIP = [1, 0.95, 0.55, 0.55, 0.93, 0.98];         // per tipo di superficie
const GRIPWET = [1, 0.74, 0.62, 0.92, 0.97, 1];         // penalità ulteriore sul bagnato
const ROLL = [0.013, 0.018, 0.05, 0.10, 0.014, 0.013]; // resistenza al rotolamento
const curveCache = {};
function magic(C) { // Pacejka normalizzata: picco 1 a slip combinato 1
  if (curveCache[C]) return curveCache[C];
  const E = 0.3, phi = Math.tan(Math.PI / (2 * C)); let B = phi; for (let i = 0; i < 30; i++) B = (phi - E * Math.atan(B)) / (1 - E);
  const n = 1024, T = new Float32Array(n + 1); for (let i = 0; i <= n; i++) { const bx = B * i / n * 12; T[i] = Math.sin(C * Math.atan(bx * (1 - E) + E * Math.atan(bx))); }
  return curveCache[C] = { T, k0: B * C };
}
export function tyreWater(t, w) { const a = t.w; return w <= 0.25 ? a[0] + (a[1] - a[0]) * w / 0.25 : w <= 0.6 ? a[1] + (a[2] - a[1]) * (w - 0.25) / 0.35 : a[2] + (a[3] - a[2]) * (w - 0.6) / 0.4; }
export function torqueAt(spec, rpm) { const c = spec.torque; if (rpm <= c[0][0]) return c[0][1]; for (let i = 1; i < c.length; i++) if (rpm < c[i][0]) { const a = c[i - 1], b = c[i]; return a[1] + (b[1] - a[1]) * (rpm - a[0]) / (b[0] - a[0]); } return 0; }

export class Car {
  constructor(spec, track, opts = {}) {
    this.spec = spec; this.track = track; this.tyre = TYRES[opts.tyre || 'medium']; this.compound = opts.tyre || 'medium';
    this.assist = Object.assign({ abs: true, tc: true, esc: false, auto: true, ease: 0, damage: true, wear: 1 }, opts.assist);
    this.p = [0, 0, 0]; this.q = [0, 0, 0, 1]; this.v = [0, 0, 0]; this.w = [0, 0, 0]; this.R = new Float64Array(9);
    this.setup = Object.assign({ wing: 0, bias: 0, stiff: 0 }, opts.setup);
    this.fuel = opts.fuel ?? 30; this.fuelMax = Math.max(this.fuel, 1);
    this.input = { steer: 0, throttle: 0, brake: 0, hand: 0 };
    this.gear = 1; this.rpm = spec.idle; this.shiftT = 0; this.locked = false; this.thr = 0; this.limiter = 0;
    this.damage = 0; this.dirty = 1; this.drag = 1; this.speed = 0; this.vx = 0; this.hit = 0; this.scrape = 0; this.bottom = 0; this.contacts = 4;
    this.pitLimiter = false; this.hold = false; this.accel = [0, 0, 0]; this.gLat = 0; this.gLong = 0; this.escOn = 0; this.tcOn = 0; this.absOn = 0;
    const b = spec.wb * (1 - spec.frontW), a = spec.wb - b; // a: baricentro-asse posteriore... vedi sotto
    this.zf = spec.wb * (1 - spec.frontW); this.zr = -spec.wb * spec.frontW;
    this.wheels = [0, 1, 2, 3].map(i => { const f = i < 2 ? 0 : 1, l = i % 2 === 0; return { f, x: (l ? 1 : -1) * spec.track[f] / 2, z: f ? this.zr : this.zf, r: spec.wheelR[f], om: 0, ang: 0, c: 0, fz: 0, fx: 0, fy: 0, sy: 0, kap: 0, alpha: 0, slip: 0, T: this.tyre.topt - 18, wear: 0, brakeT: 250, type: 0, steer: 0, q: { i: 0, t: 0, lat: 0, s: 0 }, o: {}, slipV: 0, power: 0, cx: 0, cy: 0, cz: 0, brk: 1 }; });
    this.q0 = { i: 0, t: 0, s: 0, lat: 0 };
    this.half = [spec.wid / 2, spec.len / 2]; this.mf = magic(spec.C);
    // offset del corpo rispetto all'interasse
    this.zc = (this.zf + this.zr) / 2;
  }
  place(s, lat, speed = 0) {
    const t = this.track, P = t.pos(s, lat); const yaw = Math.atan2(P.tx, P.tz), sl = t.at(t.slope, s);
    const mass = this.spec.mass + 75 + this.fuel, cs = mass * G / 4 / ((this.spec.spring[0] + this.spec.spring[1]) / 2);
    this.p = [P.x, P.y + this.spec.cg, P.z]; const pt = -Math.atan(sl) / 2, cy = Math.cos(yaw / 2), sy = Math.sin(yaw / 2), cp = Math.cos(pt), sp = Math.sin(pt);
    this.q = [cy * sp, sy * cp, -sy * sp, cy * cp]; this.v = [P.tx * speed, sl * speed, P.tz * speed]; this.w = [0, 0, 0];
    for (const w of this.wheels) { w.om = speed / w.r; w.q.i = P.i; w.sy = 0; w.c = cs; w.fz = 0; } this.q0.i = P.i; this.rot(); t.locate(this.p[0], this.p[2], this.q0);
    this.gear = 1; if (speed > 5) { while (this.gear < this.spec.gears.length && speed / this.spec.wheelR[1] * this.spec.gears[this.gear - 1] * 9.549 > this.spec.redline * 0.9) this.gear++; } this.locked = speed > 8; this.rpm = this.locked ? speed / this.spec.wheelR[1] * this.spec.gears[this.gear - 1] * 9.549 : this.spec.idle; this.shiftT = 0; this.speed = speed; this.vx = speed;
  }
  fit(compound) { this.compound = compound; this.tyre = TYRES[compound]; for (const w of this.wheels) { w.T = this.tyre.topt - 14; w.wear = 0; } }
  rot() { const [x, y, z, w] = this.q, R = this.R; R[0] = 1 - 2 * (y * y + z * z); R[1] = 2 * (x * y - z * w); R[2] = 2 * (x * z + y * w); R[3] = 2 * (x * y + z * w); R[4] = 1 - 2 * (x * x + z * z); R[5] = 2 * (y * z - x * w); R[6] = 2 * (x * z - y * w); R[7] = 2 * (y * z + x * w); R[8] = 1 - 2 * (x * x + y * y); }
  get mass() { return this.spec.mass + 75 + this.fuel; }
  shift(d) { const n = this.gear + d; if (this.shiftT > 0 || n < -1 || n > this.spec.gears.length) return false; if (d < 0 && n > 0 && Math.max(0, this.vx) / this.spec.wheelR[1] * this.spec.gears[n - 1] * 9.549 > this.spec.redline * 1.06) return false; if (n === -1 && this.vx > 3) return false; this.gear = n; this.shiftT = this.spec.shift * (d < 0 ? 1.3 : 1); this.shifted = d; return true; }

  // env: {water, rain, air, trackT, wind:[x,z]}
  step(env) {
    const S = this.spec, dt = DT, R = this.R, p = this.p, v = this.v, W = this.w, I = S.inertia, m = this.mass, as = this.assist, inp = this.input;
    const vb0 = R[0] * v[0] + R[3] * v[1] + R[6] * v[2], vb2 = R[2] * v[0] + R[5] * v[1] + R[8] * v[2]; // laterale (sx), longitudinale
    const spd = Math.hypot(v[0], v[1], v[2]); this.vx = vb2; this.speed = spd; const yawR = R[1] * W[0] + R[4] * W[1] + R[7] * W[2];
    let Fx = 0, Fy = -m * G, Fz = 0, Tx = 0, Ty = 0, Tz = 0;
    const force = (px, py, pz, fx, fy, fz) => { Fx += fx; Fy += fy; Fz += fz; Tx += py * fz - pz * fy; Ty += pz * fx - px * fz; Tz += px * fy - py * fx; };

    this.water = env.water;
    // ---- comandi e aiuti elettronici
    let thr = inp.throttle, brk = inp.brake; if (this.limiter > 0) { this.limiter -= dt; thr = 0; }
    if (this.pitLimiter) { const vm = 22; if (vb2 > vm) { thr = 0; brk = Math.max(brk, clamp((vb2 - vm - 0.5) * 0.25, 0, 0.8)); } else thr = Math.min(thr, clamp((vm - vb2) * 0.4, 0, 1)); }
    if (this.gear < 0) { /* in retro i pedali restano fisici */ }
    const ml = S.maxSteer * Math.PI / 180, delta = clamp(inp.steer, -1, 1) * ml + (this.damage > 0.25 ? (this.damage - 0.25) * 0.02 : 0); this.delta = delta; // positivo = sinistra
    const ack = Math.tan(delta) * S.wb; const dl = Math.abs(delta) < 1e-4 ? delta : Math.atan(ack / (S.wb - Math.tan(delta) * S.track[0] / 2 * 0.6)), dr = Math.abs(delta) < 1e-4 ? delta : Math.atan(ack / (S.wb + Math.tan(delta) * S.track[0] / 2 * 0.6));
    this.wheels[0].steer = dl; this.wheels[1].steer = dr;
    let escCut = 1; const escB = this._esc || (this._esc = [0, 0, 0, 0]); escB[0] = escB[1] = escB[2] = escB[3] = 0; this.escOn *= 0.98;
    if (as.esc && vb2 > 8) {
      const Kus = 0.0012, ref = vb2 * Math.tan(delta) / (S.wb * (1 + Kus * vb2 * vb2)), lim = 1.25 * S.mu * G / vb2 * (1 + 0.5 * S.cla * RHO * vb2 * vb2 / (m * G)) * this.envGrip(env); const tgt = clamp(ref, -lim, lim), err = yawR - tgt, beta = Math.atan2(vb0, vb2);
      const th = 0.10 + 0.6 / vb2; if (Math.abs(err) > th && Math.abs(yawR) > Math.abs(tgt) * 0.9) { const k = clamp((Math.abs(err) - th) * 3.5, 0, 0.55); escB[err > 0 ? 1 : 0] = k; escCut = 1 - Math.min(0.9, k * 1.8); this.escOn = 1; }
      if (Math.abs(beta) > 0.12) { escCut = Math.min(escCut, 1 - Math.min(0.8, (Math.abs(beta) - 0.12) * 5)); this.escOn = 1; }
    }
    // ---- aerodinamica
    const wx = v[0] - env.wind[0], wz = v[2] - env.wind[1], va = Math.hypot(wx, v[1], wz), q = 0.5 * RHO * va, wingK = 1 + 0.09 * this.setup.wing, dmg = 1 - 0.35 * this.damage;
    const cda = S.cda * (1 + 0.055 * this.setup.wing) * (1 + 0.25 * this.damage) * this.drag; Fx -= q * cda * wx; Fy -= q * cda * 0.6 * v[1]; Fz -= q * cda * wz;
    const vf = Math.max(0, R[2] * wx + R[5] * v[1] + R[8] * wz), yawA = 1 - Math.min(0.5, Math.abs(vb0) / (spd + 1) * 1.2), df = 0.5 * RHO * vf * vf * S.cla * wingK * this.dirty * dmg * yawA * (this.contacts ? 1 : 0.3);
    const dff = df * (S.aeroF - 0.012 * this.setup.wing), dfr = df - dff; this.downforce = df;
    force(R[2] * this.zf, R[5] * this.zf, R[8] * this.zf, -R[1] * dff, -R[4] * dff, -R[7] * dff); force(R[2] * this.zr, R[5] * this.zr, R[8] * this.zr, -R[1] * dfr, -R[4] * dfr, -R[7] * dfr);

    // ---- sospensioni
    const wh = this.wheels, L0 = S.ride + S.travel; const stiff = 1 + 0.12 * this.setup.stiff; this.contacts = 0;
    for (let i = 0; i < 4; i++) {
      const w = wh[i], f = w.f, mg4 = m * G * (f ? 1 - S.frontW : S.frontW) / 2, ks = S.spring[f] * stiff, c0 = mg4 / ks;
      // punto superiore: scelto in modo che a riposo il baricentro sia a quota cg
      const hy = w.r - S.cg + 0.0; const rx = R[0] * w.x + R[2] * w.z, ry = R[3] * w.x + R[5] * w.z, rz = R[6] * w.x + R[8] * w.z;
      this.track.surface(p[0] + rx, p[2] + rz, w.q, w.o); const o = w.o;
      const gap = (p[1] + ry - o.h) * o.ny / Math.max(0.3, R[1] * o.nx + R[4] * o.ny + R[7] * o.nz); // distanza baricentro-suolo lungo l'asse verticale del corpo
      w.type = o.type; w.cPrev = w.c; let c = c0 + (S.cg - gap); w.hub = hy; // compressione
      const cmin = -0.0; if (c <= cmin) { w.c = Math.max(c, -S.travel * 0.6); w.fz = 0; w.air = 1; continue; }
      w.air = 0; this.contacts++; w.c = c;
      w.cx = rx - R[1] * gap; w.cy = ry - R[4] * gap; w.cz = rz - R[7] * gap;
      const vx = v[0] + W[1] * w.cz - W[2] * w.cy, vy = v[1] + W[2] * w.cx - W[0] * w.cz, vz = v[2] + W[0] * w.cy - W[1] * w.cx; w.vx = vx; w.vy = vy; w.vz = vz;
      const cd = clamp(-(vx * o.nx + vy * o.ny + vz * o.nz) + clamp((c - w.cPrev) / dt, -1, 1) * 0.15, -2.5, 2.5); let F = ks * c + S.damp[f] * (cd > 0 ? 0.85 : 1.2) * cd; const bs = c - c0 - S.travel * 0.62; if (bs > 0) F += bs * 3.5e5; w.Fs = F; w.c0 = c0;
    }
    for (let a = 0; a < 2; a++) { const l = wh[a * 2], r = wh[a * 2 + 1], t = S.arb[a] * (1 + (a ? -0.08 : 0.08) * this.setup.stiff) * (l.c - r.c); if (!l.air) l.fz = Math.max(0, l.Fs + t); if (!r.air) r.fz = Math.max(0, r.Fs - t); }

    // ---- trasmissione
    const ng = S.gears.length, g = this.gear > 0 ? S.gears[this.gear - 1] : this.gear < 0 ? -S.gears[0] * 0.95 : 0, rl = wh[2], rr = wh[3], fl = wh[0], fr = wh[1];
    const omD = (rl.om + rr.om) / 2 * (1 - S.split) + (fl.om + fr.om) / 2 * S.split; let slipD = 0; for (let i = S.split ? 0 : 2; i < 4; i++) { const w = wh[i]; if (!w.air && w.kap > slipD) slipD = w.kap; }
    this.tcOn *= 0.97; if (as.tc && this.gear > 0) { const su = (rl.sy + rr.sy) / 2, lim = S.kappaP * (as.ease ? 0.8 : 0.95) * Math.sqrt(1 - Math.min(0.88, su * su)); if (slipD > lim) { thr *= clamp(1 - (slipD - lim) / (S.kappaP * 0.8), 0.05, 1); if (inp.throttle > 0.1) this.tcOn = 1; } }
    thr *= escCut; this.thr += (thr - this.thr) * Math.min(1, dt / (S.engineSound.turbo > 0.5 ? 0.09 : 0.045));
    let Te = 0, Tdrv = 0; const wheelRpm = omD * g * 9.549, launch = S.idle + (S.redline * 0.52 - S.idle) * this.thr;
    if (this.shiftT > 0) { this.shiftT -= dt; const tr = g ? Math.max(S.idle, Math.abs(wheelRpm)) : this.rpm; this.rpm += (tr - this.rpm) * Math.min(1, dt * 28); }
    else if (g === 0) { this.rpm += (S.idle + (S.redline - S.idle) * this.thr - this.rpm) * Math.min(1, dt * 7); }
    else {
      if (this.rpm > S.redline * 1.005 && this.thr > 0.1) this.limiter = 0.03;
      const pw = 1 - 0.3 * Math.max(0, this.damage - 0.3), dry = this.fuel > 0 ? 1 : 0.15;
      if (wheelRpm >= Math.max(S.idle, launch * 0.98) || (this.locked && wheelRpm > S.idle * 1.05)) { this.locked = true; this.rpm = wheelRpm; const mx = torqueAt(S, this.rpm); Te = mx * this.thr * pw * dry - (1 - this.thr) * mx * 0.13 * (0.3 + this.rpm / S.redline); if (this.limiter > 0) Te = -mx * 0.1; }
      else { this.locked = false; this.rpm += (Math.max(launch, S.idle) - this.rpm) * Math.min(1, dt * 12); Te = torqueAt(S, this.rpm) * this.thr * pw * dry * 0.95; }
      Tdrv = Te * g * 0.92;
    }
    this.fuel = Math.max(0, this.fuel - Math.max(0, Te) * this.rpm / 9.549 * 7.0e-8 * dt * as.wear);
    const Ieng = this.locked && g && this.shiftT <= 0 ? S.engI * g * g : 0;
    const lsd = (a, b, T) => { const d = a.om - b.om, mx = S.diff[0] + S.diff[1] * Math.abs(T) * 0.5; return clamp(d * 0.2 * S.wheelI / dt, -mx, mx); };
    const Tr = Tdrv * (1 - S.split), Tf = Tdrv * S.split, kr = lsd(rl, rr, Tr), kf = S.split ? lsd(fl, fr, Tf) : 0; let cc = 0; if (S.split) cc = clamp(((rl.om + rr.om) - (fl.om + fr.om)) * 0.5 * 60, -900, 900);
    const td = [Tf / 2 - kf + cc / 2, Tf / 2 + kf + cc / 2, Tr / 2 - kr - cc / 2, Tr / 2 + kr - cc / 2];

    // ---- pneumatici
    const water = env.water, ty = this.tyre, wetG = tyreWater(ty, water), ease = as.ease, mf = this.mf, vmin = 4; this.absOn *= 0.97; this.slipMax = 0; const brakeBias = 1 + 0.06 * this.setup.bias;
    const apK = (S.alphaP * (1 + 0.35 * water) * (1 + 0.25 * ease)) * Math.PI / 180, kpK = S.kappaP * (1 + 0.2 * water) * (1 + 0.2 * ease), roadT = S.muRoad ? 1 : 0, rearK = S.rearK || 0.93, rearG = S.rearG || 1.025;
    for (let i = 0; i < 4; i++) {
      const w = wh[i], f = w.f, Iw = S.wheelI + (i < 2 ? (S.split ? Ieng * S.split * 0.5 : 0) : Ieng * (1 - S.split) * 0.5);
      const bt = w.brakeT, fade = bt > 850 ? Math.max(0.55, 1 - (bt - 850) / 700) : bt < 200 && !roadT ? 0.85 + 0.15 * bt / 200 : 1;
      let Tb = Math.max(brk * w.brk, 0) * S.brake[f] * (f ? 2 - brakeBias : brakeBias) * fade * (1 + (S.cla > 3 ? Math.min(0.6, df / (m * G) * 0.5) : 0)) + escB[i] * S.brake[f] * 0.7 + (f && inp.hand ? inp.hand * 2600 : 0); if (this.hold) Tb = 5000;
      if (w.air) { w.om += (td[i]) * dt / Iw; const b = Tb * dt / Iw; w.om = Math.abs(w.om) < b ? 0 : w.om - Math.sign(w.om) * b; w.fx = w.fy = 0; w.sy = 0; w.slip = 0; w.kap = 0; w.slipV = 0; w.ang += w.om * dt; continue; }
      const o = w.o, cs = Math.cos(w.steer), sn = Math.sin(w.steer), st = f ? 0 : 1;
      let hx = st ? R[2] * cs + R[0] * sn : R[2], hy = st ? R[5] * cs + R[3] * sn : R[5], hz = st ? R[8] * cs + R[6] * sn : R[8]; // direzione ruota
      let dn = hx * o.nx + hy * o.ny + hz * o.nz; hx -= dn * o.nx; hy -= dn * o.ny; hz -= dn * o.nz; dn = 1 / Math.sqrt(hx * hx + hy * hy + hz * hz); hx *= dn; hy *= dn; hz *= dn;
      const lx = o.ny * hz - o.nz * hy, ly = o.nz * hx - o.nx * hz, lz = o.nx * hy - o.ny * hx; // sinistra ruota = n x h
      const vlo = w.vx * hx + w.vy * hy + w.vz * hz, vla = w.vx * lx + w.vy * ly + w.vz * lz, av = Math.max(Math.abs(vlo), vmin);
      const syT = clamp(vla / av, -3, 3) / Math.tan(f ? apK * rearK : apK); w.sy += (syT - w.sy) * Math.min(1, dt * Math.max(8, av) / 0.28);
      // coefficiente d'attrito effettivo
      const load = w.fz / (m * G * (f ? 1 - S.frontW : S.frontW) / 2) * (S.cla > 3 ? 0.9 : 1),   tn = (w.T - ty.topt) / (w.T < ty.topt ? 95 : 60), tg = Math.max(0.72, 1 - 0.30 * tn * tn), wg = 1 - 0.20 * w.wear * w.wear - 0.06 * w.wear; let mu = S.mu * (f ? rearG : 1) * ty.g * wetG * tg * wg * (1.05 - 0.075 * load) * GRIP[w.type] * (1 + (GRIPWET[w.type] - 1) * Math.min(1, water * 2.5)) * (1 + 0.13 * ease);
      if (roadT && w.type === SURF.GRASS) mu *= 1.12; if (water > 0.45) { const aq = clamp((av - 50 / (0.55 + water * 0.5)) / 45, 0, 0.7) * (water - 0.45) * 1.7 * ty.aqua; mu *= 1 - aq; } w.mu = mu;
      const muF = Math.max(0.05, mu) * w.fz; // slip combinato
      const kapNow = (w.om * w.r - vlo) / av, sxn = kapNow / kpK, rho = Math.hypot(sxn, w.sy), ix = Math.min(11.99, rho) / 12 * 1024, i0 = ix | 0, mfv = mf.T[i0] + (mf.T[i0 + 1] - mf.T[i0]) * (ix - i0), sec = rho < 1e-3 ? mf.k0 : mfv / rho;
      const Kx = muF * sec / (kpK * av), a = 1 + dt / Iw * Kx * w.r * w.r; // integrazione semi-implicita della ruota
      const roll = ROLL[w.type] * w.fz * w.r * clamp(w.om * w.r / 2, -1, 1); let om = (w.om + dt / Iw * (td[i] + Kx * w.r * vlo - roll)) / a;
      if (as.abs && Tb > 0 && vlo > 2.5) { const lim = -kpK * (ease ? 0.95 : 1.12) * (1 - Math.min(0.55, Math.abs(w.sy) * 0.4)); if (kapNow < lim) { w.brk = Math.max(0.12, w.brk - dt * 16); this.absOn = 1; } else w.brk = Math.min(1, w.brk + dt * 7); } else w.brk = 1;
      const b = Tb * dt / (Iw * a); if (Math.abs(om) <= b) om = 0; else om -= Math.sign(om) * b;
      const Flo = Kx * (om * w.r - vlo), lim2 = muF * 1.02, flo = clamp(Flo, -lim2, lim2), fla = -muF * sec * w.sy; w.om = om; w.ang += om * dt; w.kap = kapNow; w.alpha = Math.atan(vla / av); w.fx = flo; w.fy = fla; w.slip = rho;
      const sv = Math.hypot(om * w.r - vlo, vla); w.slipV = sv; if (rho > this.slipMax) this.slipMax = rho;
      const rr0 = w.type === SURF.GRAVEL ? Math.min(w.fz * 0.17, Math.abs(vlo) * 700) * Math.sign(vlo) : w.type === SURF.GRASS ? Math.min(w.fz * 0.05, Math.abs(vlo) * 200) * Math.sign(vlo) : 0;
      force(w.cx, w.cy, w.cz, hx * (flo - rr0) + lx * fla + o.nx * w.fz, hy * (flo - rr0) + ly * fla + o.ny * w.fz, hz * (flo - rr0) + lz * fla + o.nz * w.fz);
      // termica e usura
      const P = Math.abs(flo * (om * w.r - vlo)) + Math.abs(fla * vla); w.power = P; const wetC = 1 + 2.4 * Math.min(1, water * 2);
      w.T += dt * (P * 0.62 + w.fz * av * 0.0045 - (w.T - env.trackT) * (34 + 1.3 * av) * wetC) / 5600; w.T = clamp(w.T, -10, 190); w.wear = Math.min(1, w.wear + P * dt * 2.1e-9 * ty.wear * as.wear * (w.T > ty.topt + 25 ? 1.8 : 1) * (water < 0.2 && ty.aqua < 1 ? 3 : 1));
      w.brakeT += dt * (Tb * Math.abs(om) * 0.00017 * (f ? 1.15 : 1) * 1 - (w.brakeT - env.air) * (0.03 + 0.0026 * av));
    }
    // ---- fondo e carrozzeria a terra
    this.bottom *= 0.9; for (let i = 0; i < 6; i++) {
      const bx = (i % 2 ? -1 : 1) * this.half[0] * 0.8, bz = this.zc + (i < 2 ? 0.94 : i < 4 ? -0.94 : 0) * this.half[1], by = i < 4 ? -S.cg + S.ride * 0.45 : -S.cg + S.ride * 0.45; let rx = R[0] * bx + R[1] * by + R[2] * bz, ry = R[3] * bx + R[4] * by + R[5] * bz, rz = R[6] * bx + R[7] * by + R[8] * bz;
      const near = wh[(i < 2 ? 0 : 2) + (i % 2)]; const h = near.o.h + (near.o.ny ? -(near.o.nx * (rx - (R[0] * near.x + R[2] * near.z)) + near.o.nz * (rz - (R[6] * near.x + R[8] * near.z))) / near.o.ny : 0); const pen = h - (p[1] + ry);
      if (pen > 0) { const vy = v[1] + W[2] * rx - W[0] * rz, F = clamp(pen * 5e5 - vy * 1.4e4, 0, 9e4), mu = 0.35 * F / (spd + 1); force(rx, ry, rz, -v[0] * mu, F, -v[2] * mu); if (spd > 25) this.bottom = Math.min(1, this.bottom + 0.3); }
    }
    if (R[4] < 0.25) { const h = wh[0].o.h; if (p[1] - h < 0.7) { Fy += (0.7 - (p[1] - h)) * 2.5e5 - v[1] * 1.2e4; Fx -= v[0] * 1500; Fz -= v[2] * 1500; Tx -= W[0] * 2000; Ty -= W[1] * 2000; Tz -= W[2] * 2000; } } // capovolta
    // ---- aiuto simcade: smorza l'imbardata eccessiva
    if (ease && spd > 5) { const beta = Math.atan2(vb0, Math.abs(vb2) + 0.1); const damp = clamp(Math.abs(beta) - 0.06, 0, 0.5) * 2; const M = -(yawR - clamp(vb2 * delta / S.wb, -1.2, 1.2)) * I[1] * 3.2 * damp * ease; Tx += R[1] * M; Ty += R[4] * M; Tz += R[7] * M; }

    // ---- integrazione (semi-implicita)
    const ax = Fx / m, ay = Fy / m, az = Fz / m; v[0] += ax * dt; v[1] += ay * dt; v[2] += az * dt; const la = (ax * R[0] + ay * R[3] + az * R[6]), lo = (ax * R[2] + ay * R[5] + az * R[8]); this.gLat += (la / G - this.gLat) * 0.05; this.gLong += (lo / G - this.gLong) * 0.05;
    const tx = R[0] * Tx + R[3] * Ty + R[6] * Tz, tyy = R[1] * Tx + R[4] * Ty + R[7] * Tz, tz = R[2] * Tx + R[5] * Ty + R[8] * Tz; let ox = R[0] * W[0] + R[3] * W[1] + R[6] * W[2], oy = R[1] * W[0] + R[4] * W[1] + R[7] * W[2], oz = R[2] * W[0] + R[5] * W[1] + R[8] * W[2];
    const nx = ox + dt * (tx - (I[2] - I[1]) * oy * oz) / I[0], ny = oy + dt * (tyy - (I[0] - I[2]) * oz * ox) / I[1], nz = oz + dt * (tz - (I[1] - I[0]) * ox * oy) / I[2];
    W[0] = clamp(R[0] * nx + R[1] * ny + R[2] * nz, -12, 12); W[1] = clamp(R[3] * nx + R[4] * ny + R[5] * nz, -12, 12); W[2] = clamp(R[6] * nx + R[7] * ny + R[8] * nz, -12, 12);
    if (this.hold) { v[0] *= 0.9; v[2] *= 0.9; W[1] *= 0.9; }
    p[0] += v[0] * dt; p[1] += v[1] * dt; p[2] += v[2] * dt; const Q = this.q, h = dt / 2, [x, y, z, w0] = Q; Q[0] += h * (W[0] * w0 + W[1] * z - W[2] * y); Q[1] += h * (W[1] * w0 + W[2] * x - W[0] * z); Q[2] += h * (W[2] * w0 + W[0] * y - W[1] * x); Q[3] += h * (-W[0] * x - W[1] * y - W[2] * z); const n = 1 / Math.hypot(Q[0], Q[1], Q[2], Q[3]); Q[0] *= n; Q[1] *= n; Q[2] *= n; Q[3] *= n; this.rot();
    this.track.locate(p[0], p[2], this.q0); this.walls(); this.hit *= 0.97; this.scrape *= 0.95;
    if (as.auto || this.pitLimiter) this.autoGear();
  }
  // limita l'angolo ruota attorno allo slip ottimale dell'avantreno (k = multiplo dello slip di picco)
  steerLimit(d, k) { const f = Math.atan2(this.R[0] * this.v[0] + this.R[6] * this.v[2] + this.w[1] * this.zf, Math.max(4, this.vx)), a = this.spec.alphaP * (1 + 0.3 * (this.water || 0)) * Math.PI / 180 * k; return clamp(d, f - a, f + a); }
  envGrip(env) { return tyreWater(this.tyre, env.water); }
  autoGear() {
    const S = this.spec; if (this.gear < 1 || this.shiftT > 0) return; this.sinceShift = (this.sinceShift || 0) + DT; if (this.sinceShift < 0.18) return; const w = Math.max(0, this.vx) / S.wheelR[1] * 9.549, g = this.gear;
    if (this.rpm > S.redline * 0.965 && g < S.gears.length && w * S.gears[g - 1] > S.redline * 0.86) { if (this.shift(1)) this.sinceShift = 0; }
    else if (g > 1 && w * S.gears[g - 2] < S.redline * (this.input.brake > 0.1 ? 0.90 : this.input.throttle > 0.6 ? 0.80 : 0.62)) { if (this.shift(-1)) this.sinceShift = 0; }
  }
  // impulso in un punto con attrito
  impulse(rx, ry, rz, nx, ny, nz, e, mu, pen) {
    const v = this.v, W = this.w, m = this.mass, I = this.spec.inertia[1]; const vx = v[0] + W[1] * rz, vz = v[2] - W[1] * rx, vn = vx * nx + vz * nz; let J = 0;
    if (vn < 0) { const rn = rz * nx - rx * nz; J = -(1 + e) * vn / (1 / m + rn * rn / I); const tx = -nz, tz = nx, vt = vx * tx + vz * tz, rt = rz * tx - rx * tz; const Jt = clamp(-vt / (1 / m + rt * rt / I), -mu * J, mu * J); const jx = nx * J + tx * Jt, jz = nz * J + tz * Jt; v[0] += jx / m; v[2] += jz / m; W[1] += (rz * jx - rx * jz) / I; }
    this.p[0] += nx * pen; this.p[2] += nz * pen; return J;
  }
  walls() {
    const t = this.track, q = this.q0, lat = q.lat, P = t.pit, side = lat > 0 ? 1 : 0, a = Math.abs(lat), i = q.i, R = this.R; const ext = t.lerp(t.ext[side], i, q.t); let lo = -1e9, hi = ext - 0.15;
    if (side === P.side) { const u = t.pitU(q.s); if (u > P.ramp && u < P.len - P.ramp) { if (a > P.wallLat) lo = P.wallLat + 0.25; else hi = P.wallLat - 0.25; } }
    if (a < hi - 3.2 && a > lo + 3.2) return; const sg = side ? 1 : -1, rx0 = -q.tz * sg, rz0 = q.tx * sg;
    for (let c = 0; c < 4; c++) {
      const bx = (c % 2 ? -1 : 1) * this.half[0], bz = this.zc + (c < 2 ? 1 : -1) * this.half[1], rx = R[0] * bx + R[2] * bz, rz = R[6] * bx + R[8] * bz; const cl = a + rx * rx0 + rz * rz0; let pen = 0, nx = 0, nz = 0; if (cl > hi) { pen = cl - hi; nx = -rx0; nz = -rz0; } else if (cl < lo) { pen = lo - cl; nx = rx0; nz = rz0; } else continue;
      const J = this.impulse(rx, 0, rz, nx, 0, nz, 0.18, 0.28, Math.min(pen, 0.4)); const dv = J / this.mass; if (dv > 0.6) this.crash(dv, bx, bz); this.scrape = Math.min(1, this.scrape + this.speed * 0.01); this.contactPt = [this.p[0] + rx, this.p[1], this.p[2] + rz];
    }
  }
  crash(dv, bx, bz) { this.hit = Math.max(this.hit, Math.min(1, dv / 10)); if (this.assist.damage && dv > 2) this.damage = Math.min(1, this.damage + ((dv - 2) * (dv - 2) * 0.0035 + 0.01) * (this.tough || 1)); }
}

// Collisioni auto-auto (OBB sul piano orizzontale) e scie
export function collide(cars) {
  for (let i = 0; i < cars.length; i++) for (let j = i + 1; j < cars.length; j++) {
    const A = cars[i], B = cars[j]; if (A.ghost || B.ghost) continue; const dx = B.p[0] - A.p[0], dz = B.p[2] - A.p[2]; if (dx * dx + dz * dz > 34 || Math.abs(A.p[1] - B.p[1]) > 1.6) continue;
    const ax = [[A.R[2], A.R[8]], [A.R[0], A.R[6]], [B.R[2], B.R[8]], [B.R[0], B.R[6]]]; const cA = [A.p[0] + A.R[2] * A.zc, A.p[2] + A.R[8] * A.zc], cB = [B.p[0] + B.R[2] * B.zc, B.p[2] + B.R[8] * B.zc], D = [cB[0] - cA[0], cB[1] - cA[1]]; let best = 1e9, nx = 0, nz = 0, sep = false;
    for (const n of ax) { const l = Math.hypot(n[0], n[1]), x = n[0] / l, z = n[1] / l; const r = (C, h) => Math.abs(C.R[2] * x + C.R[8] * z) * h[1] + Math.abs(C.R[0] * x + C.R[6] * z) * h[0]; const d = D[0] * x + D[1] * z, o = r(A, A.half) + r(B, B.half) - Math.abs(d); if (o <= 0) { sep = true; break; } if (o < best) { best = o; const s = d > 0 ? 1 : -1; nx = x * s; nz = z * s; } }
    if (sep) continue;
    // punto di contatto: media degli spigoli compenetrati
    let px = 0, pz = 0, n = 0; const corners = (C, O, cO) => { for (let c = 0; c < 4; c++) { const bx = (c % 2 ? -1 : 1) * C.half[0], bz = C.zc + (c < 2 ? 1 : -1) * C.half[1], x = C.p[0] + C.R[0] * bx + C.R[2] * bz, z = C.p[2] + C.R[6] * bx + C.R[8] * bz, ex = x - cO[0], ez = z - cO[1]; if (Math.abs(ex * O.R[2] + ez * O.R[8]) <= O.half[1] + 0.05 && Math.abs(ex * O.R[0] + ez * O.R[6]) <= O.half[0] + 0.05) { px += x; pz += z; n++; } } }; corners(A, B, cB); corners(B, A, cA); if (n) { px /= n; pz /= n; } else { px = (cA[0] + cB[0]) / 2; pz = (cA[1] + cB[1]) / 2; }
    const mA = A.mass, mB = B.mass, IA = A.spec.inertia[1], IB = B.spec.inertia[1], ra = [px - A.p[0], pz - A.p[2]], rb = [px - B.p[0], pz - B.p[2]];
    const vx = B.v[0] + B.w[1] * rb[1] - A.v[0] - A.w[1] * ra[1], vz = B.v[2] - B.w[1] * rb[0] - A.v[2] + A.w[1] * ra[0], vn = vx * nx + vz * nz; const tot = mA + mB; const c = Math.min(best, 0.25); A.p[0] -= nx * c * mB / tot; A.p[2] -= nz * c * mB / tot; B.p[0] += nx * c * mA / tot; B.p[2] += nz * c * mA / tot;
    if (vn < 0) { const na = ra[1] * nx - ra[0] * nz, nb = rb[1] * nx - rb[0] * nz, k = 1 / mA + 1 / mB + na * na / IA + nb * nb / IB, J = -1.12 * vn / k; const tx = -nz, tz = nx, vt = vx * tx + vz * tz, Jt = clamp(-vt * 0.3 / k, -0.15 * J, 0.15 * J), jx = nx * J + tx * Jt, jz = nz * J + tz * Jt; A.v[0] -= jx / mA; A.v[2] -= jz / mA; A.w[1] -= (ra[1] * jx - ra[0] * jz) / IA; B.v[0] += jx / mB; B.v[2] += jz / mB; B.w[1] += (rb[1] * jx - rb[0] * jz) / IB; if (J / mA > 0.5) { A.crash(J / mA * 0.8); B.crash(J / mB * 0.8); A.contactPt = B.contactPt = [px, A.p[1], pz]; A.scrape = Math.min(1, A.scrape + 0.4); } }
  }
}
export function drafts(cars) {
  for (const A of cars) { let d = 1, t = 1; for (const B of cars) { if (A === B) continue; const dx = B.p[0] - A.p[0], dz = B.p[2] - A.p[2], f = dx * A.R[2] + dz * A.R[8]; if (f < 3 || f > 55) continue; const l = Math.abs(dx * A.R[0] + dz * A.R[6]); if (l > 2.4) continue; const k = (1 - l / 2.4) * Math.exp(-(f - 4) / 26) * Math.min(1, B.speed / 40); d = Math.min(d, 1 - 0.38 * k); t = Math.min(t, 1 - 0.18 * k); } A.drag += (d - A.drag) * 0.1; A.dirty += (t - A.dirty) * 0.1; A.draft = 1 - A.drag; }
}
