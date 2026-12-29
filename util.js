// Strumenti condivisi: costruttore di geometrie, texture procedurali, uniform globali.
import * as THREE from './three.module.min.js';
export { THREE };
export const U = { uWet: { value: 0 }, uTime: { value: 0 }, uNight: { value: 0 }, uRain: { value: 0 }, tNoise: { value: null }, uCam: { value: new THREE.Vector3() }, uSun: { value: new THREE.Vector3(0, 1, 0) } };
export const rng = seed => { let s = (seed * 2654435761 >>> 0) % 2147483647 || 1; return () => (s = (s * 16807) % 2147483647) / 2147483647; };
const C = new THREE.Color();
export const lin = c => { C.set(c); return [C.r, C.g, C.b]; };

// Accumula triangoli con normale, colore e uv
export class Geo {
  constructor() { this.p = []; this.n = []; this.c = []; this.u = []; this.i = []; this.m = null; }
  get count() { return this.p.length / 3; }
  set(m) { this.m = m; this.nm = m ? new THREE.Matrix3().getNormalMatrix(m) : null; return this; }
  v(x, y, z, nx = 0, ny = 1, nz = 0, c = [1, 1, 1], u = 0, v = 0) { if (this.m) { const a = T.set(x, y, z).applyMatrix4(this.m); x = a.x; y = a.y; z = a.z; const b = T.set(nx, ny, nz).applyMatrix3(this.nm).normalize(); nx = b.x; ny = b.y; nz = b.z; } this.p.push(x, y, z); this.n.push(nx, ny, nz); this.c.push(c[0], c[1], c[2]); this.rm ? this.u.push(this.rm[0], this.rm[1]) : this.u.push(u, v); return this.count - 1; }
  tri(a, b, c) { this.i.push(a, b, c); }
  quad(a, b, c, d) { this.i.push(a, b, c, a, c, d); }
  face(pts, c, uv) { // poligono piano convesso in senso antiorario
    const [a, b, d] = pts, e = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], f = [d[0] - a[0], d[1] - a[1], d[2] - a[2]]; const n = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]], l = Math.hypot(...n) || 1; const q = uv || [[0, 0], [1, 0], [1, 1], [0, 1]]; const id = pts.map((p, i) => this.v(p[0], p[1], p[2], n[0] / l, n[1] / l, n[2] / l, c, (q[i] || q[0])[0], (q[i] || q[0])[1])); for (let i = 1; i < id.length - 1; i++) this.tri(id[0], id[i], id[i + 1]);
  }
  box(cx, cy, cz, sx, sy, sz, c = [1, 1, 1], uvFn) { const x = sx / 2, y = sy / 2, z = sz / 2; const P = (a, b, d) => [cx + a * x, cy + b * y, cz + d * z]; const F = [[P(-1, -1, 1), P(1, -1, 1), P(1, 1, 1), P(-1, 1, 1)], [P(1, -1, -1), P(-1, -1, -1), P(-1, 1, -1), P(1, 1, -1)], [P(1, -1, 1), P(1, -1, -1), P(1, 1, -1), P(1, 1, 1)], [P(-1, -1, -1), P(-1, -1, 1), P(-1, 1, 1), P(-1, 1, -1)], [P(-1, 1, 1), P(1, 1, 1), P(1, 1, -1), P(-1, 1, -1)], [P(-1, -1, -1), P(1, -1, -1), P(1, -1, 1), P(-1, -1, 1)]]; F.forEach((f, i) => this.face(f, c, uvFn ? uvFn(i, sx, sy, sz) : undefined)); return this; }
  // superficie di rivoluzione attorno all'asse x: prof = [[x, r], ...]
  lathe(prof, seg, c, cfn) { const n = prof.length; for (let j = 0; j < n - 1; j++) { const [x0, r0] = prof[j], [x1, r1] = prof[j + 1]; const dx = x1 - x0, dr = r1 - r0, l = Math.hypot(dx, dr) || 1, nx = -dr / l, nr = dx / l; const col = cfn ? cfn(j) : c; const base = this.count; for (let i = 0; i <= seg; i++) { const a = i / seg * Math.PI * 2, s = Math.sin(a), k = Math.cos(a); this.v(x0, r0 * k, r0 * s, nx, nr * k, nr * s, col, i / seg, 0); this.v(x1, r1 * k, r1 * s, nx, nr * k, nr * s, col, i / seg, 1); } for (let i = 0; i < seg; i++) { const a = base + i * 2; this.quad(a, a + 1, a + 3, a + 2); } } return this; }
  tube(pts, r, seg, c, closed) { // tubo lungo una polilinea
    const n = pts.length, base = this.count, V = pts.map(p => new THREE.Vector3(...p)); let up = new THREE.Vector3(0, 1, 0.01); for (let i = 0; i < n; i++) { const a = V[closed ? (i - 1 + n) % n : Math.max(0, i - 1)], b = V[closed ? (i + 1) % n : Math.min(n - 1, i + 1)], t = b.clone().sub(a).normalize(); const s = t.clone().cross(up).normalize(), w = s.clone().cross(t).normalize(); up = w; const rr = typeof r === 'function' ? r(i / (n - 1)) : r, R = Array.isArray(rr) ? rr : [rr, rr]; for (let j = 0; j <= seg; j++) { const q = j / seg * 6.28319, cs = Math.cos(q), sn = Math.sin(q); this.v(V[i].x + s.x * cs * R[0] + w.x * sn * R[1], V[i].y + s.y * cs * R[0] + w.y * sn * R[1], V[i].z + s.z * cs * R[0] + w.z * sn * R[1], s.x * cs + w.x * sn, s.y * cs + w.y * sn, s.z * cs + w.z * sn, c); } }
    const m = closed ? n : n - 1; for (let i = 0; i < m; i++) for (let j = 0; j < seg; j++) { const a = base + i * (seg + 1) + j, b = base + ((i + 1) % n) * (seg + 1) + j; this.quad(a, a + 1, b + 1, b); } return this;
  }
  build() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2)); g.setIndex(this.count > 65535 ? new THREE.Uint32BufferAttribute(this.i, 1) : new THREE.Uint16BufferAttribute(this.i, 1)); g.computeBoundingSphere(); return g; }
}
const T = new THREE.Vector3();

export function canvas(w, h, fn) { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); fn(g, w, h); return c; }
export function ctex(w, h, fn, o = {}) { const t = new THREE.CanvasTexture(canvas(w, h, fn)); t.colorSpace = o.data ? THREE.NoColorSpace : THREE.SRGBColorSpace; t.wrapS = o.wrapS || (o.repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping); t.wrapT = o.repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping; t.anisotropy = 8; return t; }

// Rumore periodico a 4 canali: grana fine, fbm medio, fbm largo, vermi/crepe
export function noiseTexture(size = 512) {
  const r = rng(91), d = new Uint8Array(size * size * 4); const lattice = n => { const a = new Float32Array(n * n); for (let i = 0; i < a.length; i++) a[i] = r(); return a; };
  const layer = (n, a) => (x, y) => { const u = x / size * n, v = y / size * n, i = Math.floor(u), j = Math.floor(v); let f = u - i, g = v - j; f = f * f * (3 - 2 * f); g = g * g * (3 - 2 * g); const A = a[(j % n) * n + i % n], B = a[(j % n) * n + (i + 1) % n], C = a[((j + 1) % n) * n + i % n], D = a[((j + 1) % n) * n + (i + 1) % n]; return A + (B - A) * f + (C - A) * g + (A - B - C + D) * f * g; };
  const fb = (s, o) => { const L = []; for (let i = 0; i < o; i++) L.push(layer(s << i, lattice(s << i))); return (x, y) => { let v = 0, a = 0.5, t = 0; for (const l of L) { v += l(x, y) * a; t += a; a *= 0.55; } return v / t; }; };
  const A = fb(128, 2), B = fb(16, 5), D = fb(4, 6), E = fb(8, 5); const st = v => Math.max(0, Math.min(255, ((v - 0.5) * 1.7 + 0.5) * 255));
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) { const i = (y * size + x) * 4; d[i] = st(A(x, y) * 0.55 + r() * 0.45); d[i + 1] = st(B(x, y)); d[i + 2] = st(D(x, y)); d[i + 3] = 255 * Math.min(1, Math.abs(E(x, y) - 0.5) * 9); }
  const t = new THREE.DataTexture(d, size, size, THREE.RGBAFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true; return t;
}
// Applica modifiche GLSL a un materiale standard
export function patch(mat, { uniforms = {}, vPars = '', vMain = '', fPars = '', color = '', rough = '', normal = '', emissive = '', alpha = '', key }) {
  mat.onBeforeCompile = s => {
    Object.assign(s.uniforms, uniforms); s.vertexShader = vPars + '\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n' + vMain);
    let f = fPars + '\n' + s.fragmentShader; if (color) f = f.replace('#include <color_fragment>', '#include <color_fragment>\n' + color); if (rough) f = f.replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n' + rough); if (normal) f = f.replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + normal); if (emissive) f = f.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' + emissive); if (alpha) f = f.replace('#include <opaque_fragment>', '#include <opaque_fragment>\ngl_FragColor.a = ' + alpha + ';'); s.fragmentShader = f;
  }; mat.customProgramCacheKey = () => key; return mat;
}
export const keepAlpha = m => { m.blending = THREE.CustomBlending; m.blendEquation = THREE.AddEquation; m.blendSrc = THREE.SrcAlphaFactor; m.blendDst = m.userData.add ? THREE.OneFactor : THREE.OneMinusSrcAlphaFactor; m.blendSrcAlpha = THREE.ZeroFactor; m.blendDstAlpha = THREE.OneFactor; return m; };
export function mulberryNormal() { return `
vec3 pertN(vec3 n, vec3 grad){ return normalize(n - grad); }`; }

// Illuminazione coerente con altezza del sole e copertura nuvolosa
export function daylight(el, cloud) {
  if (el < -6) return { color: [0.75, 0.82, 1], sun: 0.55, expo: 1.9, env: 1.0 };
  const m = 1 / (Math.max(0, Math.sin(el * Math.PI / 180)) + 0.06), T = [0.055, 0.13, 0.27].map(k => Math.exp(-k * m)), mx = T[0]; const low = Math.max(0, 1 - el / 25);
  return { color: T.map(v => v / mx), sun: 8.5 * T[0] * Math.pow(1 - cloud, 1.15), expo: 1.12 + low * 0.85 + cloud * 0.6, env: 1.15 };
}
