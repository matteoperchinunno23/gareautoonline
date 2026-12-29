// Modello geometrico del tracciato: usato in modo identico da fisica, IA e grafica.
// Laterale positivo = destra nel senso di marcia. Curvatura positiva = curva a destra.
import { SHAPES } from './circuits.js';
import { TRACKS } from './data.js';

export const SURF = { ASPHALT: 0, KERB: 1, GRASS: 2, GRAVEL: 3, RUNOFF: 4, PIT: 5 };
const mod = (a, n) => ((a % n) + n) % n;
const smooth = t => t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t);

function hash(ix, iz) { let h = Math.imul(ix, 374761393) + Math.imul(iz, 668265263) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967295; }
export function noise(x, z) {
  const ix = Math.floor(x), iz = Math.floor(z); let u = x - ix, v = z - iz; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v);
  const a = hash(ix, iz), b = hash(ix + 1, iz), c = hash(ix, iz + 1), d = hash(ix + 1, iz + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

export class Track {
  constructor(id) {
    this.id = id; const def = this.def = TRACKS[id];
    // 1. spline chiusa, densa a 1 m, poi filtrata
    const raw = SHAPES[id], P = []; for (let i = 0; i < raw.length; i += 2) P.push([raw[i], raw[i + 1]]);
    let D = [];
    for (let i = 0; i < P.length; i++) {
      const p0 = P[mod(i - 1, P.length)], p1 = P[i], p2 = P[(i + 1) % P.length], p3 = P[(i + 2) % P.length];
      const d01 = Math.sqrt(Math.hypot(p1[0] - p0[0], p1[1] - p0[1])), d12 = Math.sqrt(Math.hypot(p2[0] - p1[0], p2[1] - p1[1])), d23 = Math.sqrt(Math.hypot(p3[0] - p2[0], p3[1] - p2[1]));
      const n = Math.max(1, Math.round(d12 * d12));
      const m = [0, 1].map(k => [
        ((p1[k] - p0[k]) / d01 - (p2[k] - p0[k]) / (d01 + d12) + (p2[k] - p1[k]) / d12) * d12,
        ((p2[k] - p1[k]) / d12 - (p3[k] - p1[k]) / (d12 + d23) + (p3[k] - p2[k]) / d23) * d12]);
      for (let j = 0; j < n; j++) {
        const t = j / n, t2 = t * t, t3 = t2 * t;
        D.push([0, 1].map(k => (2 * t3 - 3 * t2 + 1) * p1[k] + (t3 - 2 * t2 + t) * m[k][0] + (-2 * t3 + 3 * t2) * p2[k] + (t3 - t2) * m[k][1]));
      }
    }
    D = resample(D, Math.round(length(D)));
    D = gauss(D, def.sigma);
    for (let it = 0; it < 200; it++) { // arrotonda solo i punti con raggio troppo piccolo
      const n = D.length; const bad = new Float32Array(n), kmax = 1 / (def.hw + 7); let any = false;
      for (let i = 0; i < n; i++) if (Math.abs(curv(D[mod(i - 4, n)], D[i], D[(i + 4) % n])) > kmax) { any = true; for (let j = -20; j <= 20; j++) bad[mod(i + j, n)] = Math.max(bad[mod(i + j, n)], 1 - Math.abs(j) / 21); }
      if (!any) break;
      const S = gauss(D, 7); D = D.map((p, i) => [p[0] + (S[i][0] - p[0]) * bad[i], p[1] + (S[i][1] - p[1]) * bad[i]]);
      // spinge verso l'esterno i punti ancora troppo stretti
      D = D.map((p, i) => { const a = D[mod(i - 5, n)], b = D[(i + 5) % n], k = curv(a, p, b); if (Math.abs(k) < kmax * 0.9) return p; const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, g = Math.sign(k) * 0.12; return [p[0] + (b[1] - a[1]) / l * g, p[1] - (b[0] - a[0]) / l * g]; });
      if (it % 4 === 3) D = resample(D, Math.round(length(D)));
    }
    const L0 = length(D); if (def.shift) { const c = Math.round(def.shift / L0 * D.length); D = D.slice(c).concat(D.slice(0, c)); }
    const N = this.N = Math.round(L0 / 3); D = resample(D, N); this.length = length(D); const ds = this.ds = this.length / N;
    const F = () => new Float32Array(N);
    this.x = F(); this.z = F(); this.y = F(); this.tx = F(); this.tz = F(); this.k = F(); this.bank = F(); this.slope = F();
    for (let i = 0; i < N; i++) { this.x[i] = D[i][0]; this.z[i] = D[i][1]; }
    for (let i = 0; i < N; i++) { const a = mod(i - 1, N), b = (i + 1) % N; const dx = this.x[b] - this.x[a], dz = this.z[b] - this.z[a], l = Math.hypot(dx, dz); this.tx[i] = dx / l; this.tz[i] = dz / l; }
    const k0 = F(); for (let i = 0; i < N; i++) k0[i] = curv(D[mod(i - 2, N)], D[i], D[(i + 2) % N]);
    this.k = blur(k0, 1);
    // 2. altimetria
    const sh = (def.shift || 0) / L0, el = def.elev;
    for (let i = 0; i < N; i++) this.y[i] = periodic(el, mod(i / N + sh, 1));
    this.y = blur(this.y, Math.round(24 / ds), 3);
    { // le curve strette restano quasi in piano: il dislivello si sposta sui tratti dritti
      const d = F(), wt = F(); let sum = 0, sa = 0; for (let i = 0; i < N; i++) { const kk = Math.abs(this.k[i]); wt[i] = 1 / (1 + (kk * 22) ** 2); } const wb = blur(wt, 5, 2);
      for (let i = 0; i < N; i++) { d[i] = (this.y[(i + 1) % N] - this.y[i]) * wb[i]; sum += d[i]; sa += Math.abs(d[i]); } let y = this.y[0]; for (let i = 0; i < N; i++) { this.y[i] = y; y += d[i] - Math.abs(d[i]) * sum / sa; }
    }
    this.y = blur(this.y, 3, 2);
    for (let i = 0; i < N; i++) this.slope[i] = (this.y[(i + 1) % N] - this.y[mod(i - 1, N)]) / (2 * ds);
    // 3. inclinazione: rialzo esterno proporzionale alla curvatura
    const bk = F(); const bmax = def.theme === 'city' ? 0.02 : 0.05; for (let i = 0; i < N; i++) bk[i] = -Math.max(-bmax, Math.min(bmax, this.k[i] * 5)); this.bank = blur(bk, 8, 2);
    // 4. larghezze, muri, vie di fuga (indice 0 = sinistra, 1 = destra)
    this.hw = def.hw; this.ext = [F(), F()]; this.kerb = [F(), F()]; this.zone = [new Uint8Array(N), new Uint8Array(N)];
    const kw = blur(this.k.map(Math.abs), 6), wmax = F(); for (let i = 0; i < N; i++) { let m = 0; for (let j = -6; j <= 6; j++) m = Math.max(m, Math.abs(this.k[mod(i + j, N)])); wmax[i] = m; }
    for (let side = 0; side < 2; side++) {
      const sg = side ? 1 : -1, e = F();
      for (let i = 0; i < N; i++) {
        const outside = Math.sign(this.k[i]) === -sg; let up = 0; for (let j = 0; j < 30; j += 3) up = Math.max(up, Math.abs(this.k[mod(i - j, N)]) * (Math.sign(this.k[mod(i - j, N)]) === -sg ? 1 : 0));
        let d = def.hw + def.runoff; if (def.theme !== 'city') d += Math.min(1, up * 60) * (def.runoff * 1.1);
        if (Math.sign(this.k[i]) === sg) d = Math.min(d, Math.max(def.hw + 1, 0.78 / Math.max(wmax[i], 1e-4)));
        const rx = -this.tz[i] * sg, rz = this.tx[i] * sg;
        for (let j = 0; j < N; j += 2) {
          let di = Math.abs(i - j); di = Math.min(di, N - di); if (di * ds < 45) continue;
          const dx = this.x[j] - this.x[i], dz = this.z[j] - this.z[i]; const la = dx * rx + dz * rz; if (la <= 0 || la > 160) continue;
          if (Math.abs(dx * this.tx[i] + dz * this.tz[i]) < la * 0.9 + 4) d = Math.min(d, Math.max(def.hw + 0.9, Math.hypot(dx, dz) / 2 - 2.5));
        }
        e[i] = d;
      }
      this.ext[side] = minBlur(e, def.theme === 'city' ? 4 : 9);
    }
    // 5. corsia box
    this.pit = { side: def.pit, a: mod(def.pitA, this.length), len: def.pitB - def.pitA, wallLat: def.hw + 3, lat: def.hw + 8.6, outer: def.hw + 15, ramp: 55 };
    const ps = this.pit.side; for (let i = 0; i < N; i++) { const u = this.pitU(i * ds); if (u >= 0) { const w = Math.min(1, Math.min(u, this.pit.len - u) / 40); this.ext[ps][i] = Math.max(this.ext[ps][i] * (1 - w) + this.pit.outer * w, def.hw + 1); } }
    // 6. cordoli e zone
    const kth = def.theme === 'city' ? 1 / 90 : 1 / 260;
    for (let side = 0; side < 2; side++) {
      const sg = side ? 1 : -1, raw2 = F();
      for (let i = 0; i < N; i++) {
        let on = 0; for (let j = -5; j <= 5; j++) { const kk = this.k[mod(i + j, N)]; if (Math.abs(kk) > kth && Math.sign(kk) === sg) on = 1; }
        for (let j = 0; j <= 14; j++) { const kk = this.k[mod(i - j, N)], kn = this.k[i]; if (Math.abs(kk) > kth * 1.2 && Math.sign(kk) === -sg && Math.abs(kn) < Math.abs(kk) * 0.6) on = 1; }
        if (this.pitU(i * ds) >= 0 && side === ps) on = 0;
        raw2[i] = on; let up = 0; for (let j = 0; j < 34; j += 2) { const kk = this.k[mod(i - j, N)]; if (Math.sign(kk) === -sg) up = Math.max(up, Math.abs(kk)); }
        this.zone[side][i] = def.theme === 'city' ? SURF.RUNOFF : (up > 1 / 330 ? (def.theme === 'airfield' && up < 1 / 120 ? SURF.RUNOFF : SURF.GRAVEL) : SURF.GRASS);
      }
      const b = blur(raw2, 2, 1); for (let i = 0; i < N; i++) this.kerb[side][i] = Math.min(b[i], raw2[i]) * (def.theme === 'city' ? 0.8 : 1.25);
    }
    this.solveLine();
    this.sectors = [this.length / 3, this.length * 2 / 3];
  }
  // progressione dentro la corsia box, -1 se fuori
  pitU(s) { const u = mod(s - this.pit.a, this.length); return u <= this.pit.len ? u : -1; }
  pitLane(u) { const p = this.pit, w = smooth(Math.min(u, p.len - u) / p.ramp); return this.hw - 1.5 + (p.lat - this.hw + 1.5) * w; }

  // Linea ideale con il metodo a curvatura interpolata (K1999, R. Coulom).
  solveLine() {
    const N = this.N, lane = new Float32Array(N), lx = new Float64Array(N), lz = new Float64Array(N), m = this.hw - 1.35;
    const upd = i => { lx[i] = this.x[i] - this.tz[i] * lane[i]; lz[i] = this.z[i] + this.tx[i] * lane[i]; }; for (let i = 0; i < N; i++) upd(i);
    const rinv = (a, x, z, c) => { const x1 = lx[c] - x, z1 = lz[c] - z, x2 = lx[a] - x, z2 = lz[a] - z, x3 = lx[c] - lx[a], z3 = lz[c] - lz[a]; const n = Math.sqrt((x1 * x1 + z1 * z1) * (x2 * x2 + z2 * z2) * (x3 * x3 + z3 * z3)); return n < 1e-9 ? 0 : 2 * (x1 * z2 - z1 * x2) / n; };
    const adjust = (a, i, c, target, sec) => {
      const old = lane[i];
      // proietta sulla corda a-c
      const dx = lx[c] - lx[a], dz = lz[c] - lz[a], rx = -this.tz[i], rz = this.tx[i];
      const den = dx * rz - dz * rx; if (Math.abs(den) < 1e-6) return;
      let l0 = (dx * (lz[a] - this.z[i]) - dz * (lx[a] - this.x[i])) / den; l0 = Math.max(-m * 1.5, Math.min(m * 1.5, l0));
      lane[i] = l0; upd(i); const e = 0.02, d = rinv(a, lx[i] + e * rx, lz[i] + e * rz, c);
      if (Math.abs(d) > 1e-9) { let nl = l0 + e / d * target; const lim = Math.max(0.1, m - sec); if (nl > lim) nl = old > lim ? Math.min(old, nl) : lim; if (nl < -lim) nl = old < -lim ? Math.max(old, nl) : -lim; lane[i] = Math.max(-m, Math.min(m, nl)); }
      else lane[i] = old;
      upd(i);
    };
    for (let step = 64; step > 0; step >>= 1) {
      const M = Math.floor(N / step), at = q => mod(q, M) * step;
      for (let it = 0, I = Math.round(60 * Math.sqrt(step)) + 20; it < I; it++) for (let q = 0; q < M; q++) {
        const i = at(q), p = at(q - 1), pp = at(q - 2), n = at(q + 1), nn = at(q + 2);
        const r0 = rinv(pp, lx[p], lz[p], i), r1 = rinv(i, lx[n], lz[n], nn);
        const a = Math.hypot(lx[i] - lx[p], lz[i] - lz[p]), b = Math.hypot(lx[i] - lx[n], lz[i] - lz[n]);
        adjust(p, i, n, (b * r0 + a * r1) / (a + b), Math.min(0.8, a * b / 800 * 0.02));
      }
      if (step > 1) for (let q = 0; q < M; q++) { const a = at(q), b = at(q + 1), span = q === M - 1 ? N - a : step; for (let j = 1; j < span; j++) { const i = a + j; lane[i] = lane[a] + (lane[b] - lane[a]) * j / span; upd(i); } }
    }
    this.lane = blur(lane, 1); const kl = new Float32Array(N); for (let i = 0; i < N; i++) upd(i);
    for (let i = 0; i < N; i++) { lane[i] = this.lane[i]; upd(i); }
    for (let i = 0; i < N; i++) kl[i] = curv([lx[mod(i - 3, N)], lz[mod(i - 3, N)]], [lx[i], lz[i]], [lx[(i + 3) % N], lz[(i + 3) % N]]);
    this.kline = blur(kl, 2);
  }

  // Proiezione di un punto: q = {i (indice suggerito), s, lat, t}
  locate(x, z, q) {
    const N = this.N; let i = q.i | 0;
    for (let n = 0; n < 60; n++) {
      const t = (x - this.x[i]) * this.tx[i] + (z - this.z[i]) * this.tz[i], c = this.ds;
      if (t < -0.02) i = i ? i - 1 : N - 1; else { const j = i + 1 === N ? 0 : i + 1; const t2 = (x - this.x[j]) * this.tx[j] + (z - this.z[j]) * this.tz[j]; if (t2 >= 0) i = j; else { q.t = Math.max(0, Math.min(1, t / Math.max(0.3, t - t2))); break; } }
    }
    q.i = i; const j = i + 1 === N ? 0 : i + 1, t = q.t; let tx = this.tx[i] + (this.tx[j] - this.tx[i]) * t, tz = this.tz[i] + (this.tz[j] - this.tz[i]) * t; const l = 1 / Math.hypot(tx, tz); tx *= l; tz *= l;
    const cx = this.x[i] + (this.x[j] - this.x[i]) * t, cz = this.z[i] + (this.z[j] - this.z[i]) * t;
    q.tx = tx; q.tz = tz; q.lat = (x - cx) * -tz + (z - cz) * tx; q.s = (i + t) * this.ds; return q;
  }
  find(x, z) { let b = 0, bd = 1e18; for (let i = 0; i < this.N; i++) { const d = (x - this.x[i]) ** 2 + (z - this.z[i]) ** 2; if (d < bd) { bd = d; b = i; } } return this.locate(x, z, { i: b, t: 0 }); }
  lerp(arr, i, t) { const j = i + 1 === this.N ? 0 : i + 1; return arr[i] + (arr[j] - arr[i]) * t; }
  at(arr, s) { const f = mod(s, this.length) / this.ds, i = Math.min(this.N - 1, f | 0); return this.lerp(arr, i, f - i); }

  // Quota base (senza micro-asperità) in funzione di laterale
  profile(i, t, lat) {
    const hw = this.hw, side = lat > 0 ? 1 : 0, a = Math.abs(lat), b = this.lerp(this.bank, i, t); let y = this.lerp(this.y, i, t);
    y += b * Math.sign(lat) * (Math.min(a, hw + 2) + Math.max(0, Math.min(a, hw + 14) - hw - 2) * 0.35);
    if (a > hw) {
      const kw = this.lerp(this.kerb[side], i, t), o = a - hw;
      if (kw > 0.05 && o < kw) y += 0.035 * Math.min(1, kw) * smooth(o / 0.6);
      else if (kw > 0.05 && o < kw + 0.3) y += 0.035 * Math.min(1, kw) * (1 - (o - kw) / 0.3);
      else if (this.def.theme !== 'city' && !(side === this.pit.side && this.pitU((i + t) * this.ds) >= 0)) y -= 0.05 * smooth((o - kw - 0.3) / 3);
    }
    return y;
  }
  // Contatto ruota: riempie o = {h, nx, ny, nz, type, grip, roll}
  surface(x, z, q, o) {
    this.locate(x, z, q); const i = q.i, t = q.t, lat = q.lat, a = Math.abs(lat), side = lat > 0 ? 1 : 0, hw = this.hw;
    let type = SURF.ASPHALT, h = this.profile(i, t, lat), amp = 0.0028 * this.def.bump;
    if (a > hw) {
      const kw = this.lerp(this.kerb[side], i, t), ext = this.lerp(this.ext[side], i, t);
      if (side === this.pit.side && this.pitU(q.s) >= 0) type = SURF.PIT;
      else if (a < hw + kw) { type = SURF.KERB; h += 0.007 * Math.sin(q.s * 12.5); }
      else { const zn = this.zone[side][i]; type = zn === SURF.RUNOFF || (zn === SURF.GRAVEL && a > hw + kw + 2.2) ? zn : SURF.GRASS; }
      if (type === SURF.GRASS) amp = 0.012; else if (type === SURF.GRAVEL) amp = 0.02;
      o.ext = ext;
    }
    h += (noise(x * 0.38, z * 0.38) - 0.5) * amp * 2 + (noise(x * 0.09 + 40, z * 0.09) - 0.5) * amp * 3.2;
    const sl = this.lerp(this.slope, i, t) / Math.max(0.35, 1 - this.lerp(this.k, i, t) * lat), bk = a < hw + 2 ? this.lerp(this.bank, i, t) : 0;
    // normale = (-dh/dx, 1, -dh/dz)
    let nx = -(sl * q.tx + bk * -q.tz), nz = -(sl * q.tz + bk * q.tx); const l = 1 / Math.sqrt(nx * nx + 1 + nz * nz);
    o.nx = nx * l; o.ny = l; o.nz = nz * l; o.h = h; o.type = type; return o;
  }
  pos(s, lat) { const f = mod(s, this.length) / this.ds, i = Math.min(this.N - 1, f | 0), t = f - i; const j = (i + 1) % this.N; let tx = this.tx[i] + (this.tx[j] - this.tx[i]) * t, tz = this.tz[i] + (this.tz[j] - this.tz[i]) * t; const l = Math.hypot(tx, tz); tx /= l; tz /= l; return { i, t, tx, tz, x: this.x[i] + (this.x[j] - this.x[i]) * t - tz * lat, z: this.z[i] + (this.z[j] - this.z[i]) * t + tx * lat, y: this.profile(i, t, lat) }; }
}

function length(D) { let l = 0; for (let i = 0; i < D.length; i++) { const a = D[i], b = D[(i + 1) % D.length]; l += Math.hypot(b[0] - a[0], b[1] - a[1]); } return l; }
function resample(D, n) { const L = length(D), out = []; let acc = 0, i = 0, seg = 0; const d = j => { const a = D[j % D.length], b = D[(j + 1) % D.length]; return Math.hypot(b[0] - a[0], b[1] - a[1]); }; seg = d(0); for (let j = 0; j < n; j++) { const s = L * j / n; while (acc + seg < s && i < D.length - 1) { acc += seg; i++; seg = d(i); } const t = seg ? (s - acc) / seg : 0, a = D[i], b = D[(i + 1) % D.length]; out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); } return out; }
function gauss(D, sig) { const r = Math.ceil(sig * 2.5), w = []; let sum = 0; for (let j = -r; j <= r; j++) { const v = Math.exp(-j * j / (2 * sig * sig)); w.push(v); sum += v; } const n = D.length; return D.map((_, i) => { let x = 0, z = 0; for (let j = -r; j <= r; j++) { const p = D[mod(i + j, n)], v = w[j + r]; x += p[0] * v; z += p[1] * v; } return [x / sum, z / sum]; }); }
function blur(a, r, times = 1) { const n = a.length; let s = Float32Array.from(a); for (let q = 0; q < times; q++) { const o = new Float32Array(n); let sum = 0; for (let j = -r; j <= r; j++) sum += s[mod(j, n)]; for (let i = 0; i < n; i++) { o[i] = sum / (2 * r + 1); sum += s[mod(i + r + 1, n)] - s[mod(i - r, n)]; } s = o; } return s; }
function minBlur(a, r) { const n = a.length, m = new Float32Array(n); for (let i = 0; i < n; i++) { let v = 1e9; for (let j = -r; j <= r; j++) v = Math.min(v, a[mod(i + j, n)]); m[i] = v; } return blur(m, r); }
function curv(a, b, c) { const x1 = b[0] - a[0], z1 = b[1] - a[1], x2 = c[0] - b[0], z2 = c[1] - b[1], x3 = c[0] - a[0], z3 = c[1] - a[1]; const n = Math.hypot(x1, z1) * Math.hypot(x2, z2) * Math.hypot(x3, z3); return n < 1e-9 ? 0 : 2 * (x1 * z2 - z1 * x2) / n; }
function periodic(pts, u) { const n = pts.length; let i = 0; while (i < n - 1 && pts[i + 1][0] <= u) i++; const a = pts[i], b = i === n - 1 ? [pts[0][0] + 1, pts[0][1]] : pts[i + 1]; return a[1] + (b[1] - a[1]) * smooth((u - a[0]) / (b[0] - a[0])); }
