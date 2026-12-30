import { GATE_X, GROUND, H, idx, MOUTH_X, RUBBLE, SKY, W } from '../sim/grid';
import { FALL, type Game, type GameEvent, strikesAfter } from '../sim/world';
import { ART } from './art';
import { bake } from './bake';
import { Light, Shade } from './light';
import { noise } from './noise';
import { at, DrawPart, Mat, UNIT, visitor } from './puppets';
import * as S from './shaders';

interface Part { tc: WebGLTexture; tn: WebGLTexture; x0: number; y0: number; w: number; h: number }
interface Prog { p: WebGLProgram; u: Record<string, WebGLUniformLocation | null> }
interface Bit { x: number; y: number; vx: number; vy: number; a: number; size: number; kind: 'dust' | 'spark' | 'blood' | 'coin' }
export interface View { spots: { x: number; y: number }[]; hover: { x: number; y: number; n: number; ok: boolean } | null; planning: boolean }
const CHUNK = 12, PX = 34, C0 = -2, C1 = Math.ceil(W / CHUNK) + 1, R0 = -2, R1 = Math.ceil(H / CHUNK) + 1;

export class Renderer {
  cam = { x: 20, y: 12, z: 40 };
  loadMs = 0;
  private gl: WebGL2RenderingContext;
  private W = 0; private H = 0;
  private parts = new Map<string, Part>();
  private chunks = new Map<number, { tc: WebGLTexture; tn: WebGLTexture; stale: boolean; used: number }>();
  private pRock: Prog; private pChunk: Prog; private pPart: Prog; private pLit: Prog; private pFx: Prog;
  private solid: WebGLTexture; private solidData = new Uint8Array(W * H * 2).fill(7);
  private fb: WebGLFramebuffer | null = null; private targets: WebGLTexture[] = []; private bakeFb: WebGLFramebuffer;
  private depth: WebGLRenderbuffer | null = null;
  private shade = new Shade(); private shadeTex: WebGLTexture[];
  private bits: Bit[] = []; private lift = 0; private shake = 0; private time = 0; private rock = -1; private night = 1;

  constructor(private cv: HTMLCanvasElement) {
    const gl = cv.getContext('webgl2', { antialias: false, powerPreference: 'high-performance' }); if (!gl) throw new Error('This game needs WebGL 2, which this browser doesn’t offer.');
    this.gl = gl; const t0 = performance.now();
    this.pRock = this.prog(S.ROCK_V, S.ROCK_F); this.pChunk = this.prog(S.CHUNK_V, S.CHUNK_F); this.pPart = this.prog(S.PART_V, S.PART_F); this.pLit = this.prog(S.LIT_V, S.LIT_F); this.pFx = this.prog(S.FX_V, S.FX_F);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 0, 1, 1, 0, 1, 1]), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    this.solid = this.tex(W, H, null, false, gl.RG8, gl.RG); this.bakeFb = gl.createFramebuffer()!; this.shadeTex = [this.tex(this.shade.w, this.shade.h), this.tex(this.shade.w, this.shade.h)];
    const box = document.createElement('div'); box.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden'; box.innerHTML = ART; document.body.append(box);
    for (const g of box.querySelectorAll('g')) { const big = /^(gate|gatepost|net|hoard|heart)$/.test(g.id), b = bake([...g.querySelectorAll('path')], big ? 0.55 : 0.8); this.parts.set(g.id, { x0: b.x0, y0: b.y0, w: b.w, h: b.h, tc: this.tex(b.W, b.H, b.color, true), tn: this.tex(b.W, b.H, b.facing, true) }); }
    box.remove(); this.resize(); this.loadMs = Math.round(performance.now() - t0);
  }

  private prog(v: string, f: string): Prog {
    const gl = this.gl, p = gl.createProgram()!;
    for (const [t, s] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]] as const) { const o = gl.createShader(t)!; gl.shaderSource(o, '#version 300 es\nprecision highp float;\n' + s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o) ?? 'shader failed'); gl.attachShader(p, o); }
    gl.bindAttribLocation(p, 0, 'q'); gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) ?? 'link failed');
    const u: Prog['u'] = {}; for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i < n; i++) { const a = gl.getActiveUniform(p, i)!.name.replace('[0]', ''); u[a] = gl.getUniformLocation(p, a); }
    return { p, u };
  }
  private tex(w: number, h: number, d: Uint8Array | null = null, mip = false, inner: number = this.gl.RGBA8, fmt: number = this.gl.RGBA) {
    const gl = this.gl, t = gl.createTexture()!; gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, inner, w, h, 0, fmt, gl.UNSIGNED_BYTE, d); if (mip) gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mip ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); return t;
  }
  resize() {
    const gl = this.gl, D = Math.min(2, devicePixelRatio || 1), r = this.cv.getBoundingClientRect(); this.W = Math.max(2, Math.round(r.width * D)); this.H = Math.max(2, Math.round(r.height * D)); this.cv.width = this.W; this.cv.height = this.H;
    this.targets.forEach(t => gl.deleteTexture(t)); if (this.fb) gl.deleteFramebuffer(this.fb); this.fb = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, this.fb);
    this.targets = [0, 1, 2].map(i => { const t = this.tex(this.W, this.H); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, t, 0); return t; }); gl.drawBuffers([0, 1, 2].map(i => gl.COLOR_ATTACHMENT0 + i));
    if (this.depth) gl.deleteRenderbuffer(this.depth); this.depth = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, this.depth); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, this.W, this.H); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, this.depth);
  }
  get size() { const r = this.cv.getBoundingClientRect(); return { w: r.width, h: r.height }; }
  toTile(px: number, py: number): [number, number] { const { w, h } = this.size; return [(px - w / 2) / this.cam.z + this.cam.x, (py - h / 2) / this.cam.z + this.cam.y]; }
  toScreen(x: number, y: number): [number, number] { const { w, h } = this.size; return [(x - this.cam.x) * this.cam.z + w / 2, (y - this.cam.y) * this.cam.z + h / 2]; }

  /** Forget the rock, for a new dungeon. */
  reset() { this.rock = -1; this.bits = []; this.lift = 0; }

  events(list: GameEvent[]) {
    const puff = (x: number, y: number, n: number, kind: Bit['kind'], v: number) => { for (let i = 0; i < n && this.bits.length < 260; i++) this.bits.push({ x: x + 0.5 + (Math.random() - 0.5) * 0.9, y: y + 0.5 + (Math.random() - 0.5) * 0.9, vx: (Math.random() - 0.5) * v, vy: -Math.random() * v * 0.8, a: 0.4 + Math.random() * 0.7, size: kind === 'dust' ? 0.35 + Math.random() * 0.5 : 0.09, kind }); };
    for (const e of list) {
      if (e.type === 'dig') puff(e.x, e.y, 5, 'dust', 2.2);
      if (e.type === 'trap') { puff(e.x, e.y, 26, 'dust', 6); puff(e.x, e.y, 10, 'spark', 7); this.shake = 0.35; }
      if (e.type === 'hit') puff(e.x, e.y - 0.6, 8, 'blood', 5);
      if (e.type === 'grab') puff(e.x, e.y - 0.3, 14, 'coin', 5);
      if (e.type === 'gate') { puff(e.x, e.y, 14, 'dust', 3); this.shake = 0.12; }
    }
  }

  private syncRock(g: Game) {
    if (this.rock === g.rockVersion) return; this.rock = g.rockVersion; const gl = this.gl, d = this.solidData, t = g.w.tiles;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = idx(x, y), v = t[i], a = v === 1 || v === 3 ? 255 : 0, b = v === SKY ? 255 : 0; if (d[i * 2] === a && d[i * 2 + 1] === b) continue; d[i * 2] = a; d[i * 2 + 1] = b;
      for (const cx of new Set([Math.floor((x - 2) / CHUNK), Math.floor((x + 2) / CHUNK)])) for (const cy of new Set([Math.floor((y - 2) / CHUNK), Math.floor((y + 2) / CHUNK)])) { const c = this.chunks.get(cy * 100 + cx); if (c) c.stale = true; }
      if (x === 0 || y === 0 || x === W - 1 || y === H - 1) for (const [k, c] of this.chunks) { const cy = Math.round(k / 100), cx = k - cy * 100; if (cx < 0 || cy < 0 || cx * CHUNK >= W || cy * CHUNK >= H) c.stale = true; }
    }
    gl.bindTexture(gl.TEXTURE_2D, this.solid); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, W, H, gl.RG, gl.UNSIGNED_BYTE, d);
  }
  private paintChunk(cx: number, cy: number) {
    const gl = this.gl, k = cy * 100 + cx, N = CHUNK * PX; let c = this.chunks.get(k); if (c) c.used = this.time; if (c && !c.stale) return c;
    if (!c) { c = { tc: this.tex(N, N), tn: this.tex(N, N), stale: true, used: this.time }; this.chunks.set(k, c); }
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.bakeFb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, c.tc, 0); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT1, gl.TEXTURE_2D, c.tn, 0); gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
    gl.viewport(0, 0, N, N); gl.disable(gl.BLEND); gl.useProgram(this.pRock.p); gl.uniform4f(this.pRock.u.box, cx * CHUNK, cy * CHUNK, CHUNK, CHUNK); gl.uniform2f(this.pRock.u.dim, W, H); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.solid); gl.uniform1i(this.pRock.u.solid, 0); gl.drawArrays(gl.TRIANGLES, 0, 6);
    c.stale = false; return c;
  }
  private part: DrawPart = (id, m, look = {}) => {
    const t = this.parts.get(id); if (!t) throw new Error(`no art called "${id}"`);
    const gl = this.gl, u = this.pPart.u, [r, g, b] = look.tint ?? [1, 1, 1];
    gl.uniform4f(u.box, t.x0, t.y0, t.w, t.h); gl.uniform2f(u.ma, m[0], m[1]); gl.uniform2f(u.mb, m[2], m[3]); gl.uniform2f(u.mt, m[4], m[5]); gl.uniform4f(u.look, look.z ?? 0.5, look.shade ?? 1, look.glow ?? 1, look.alpha ?? 1); gl.uniform3f(u.tint, r, g, b);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, t.tc); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, t.tn); gl.drawArrays(gl.TRIANGLES, 0, 6);
  };

  draw(g: Game, view: View, dt: number) {
    const gl = this.gl, w = g.w, T = (this.time += dt), { cam } = this, D = this.W / this.size.w;
    this.syncRock(g); this.shake = Math.max(0, this.shake - dt); this.lift += ((w.gate.open ? 1 : 0) - this.lift) * (1 - Math.exp(-dt * 5)); this.night += ((view.planning ? 1 : 0) - this.night) * (1 - Math.exp(-dt * 2));
    const sx = this.shake ? (Math.random() - 0.5) * this.shake * 0.35 : 0, cxx = cam.x + sx, cyy = cam.y + sx * 0.6, kx = (2 * cam.z * D) / this.W, ky = (2 * cam.z * D) / this.H, cu = (p: Prog) => gl.uniform4f(p.u.cam, cxx, cyy, kx, ky);
    const hw = 1 / kx, hh = 1 / ky, seen = (x: number, y: number, m = 3) => Math.abs(x - cam.x) < hw + m && Math.abs(y - cam.y) < hh + m;
    const xs = Math.max(C0, Math.floor((cam.x - hw) / CHUNK)), xe = Math.min(C1, Math.floor((cam.x + hw) / CHUNK)), ys = Math.max(R0, Math.floor((cam.y - hh) / CHUNK)), ye = Math.min(R1, Math.floor((cam.y + hh) / CHUNK)), show: [number, number, { tc: WebGLTexture; tn: WebGLTexture }][] = [];
    for (let y = ys; y <= ye; y++) for (let x = xs; x <= xe; x++) show.push([x, y, this.paintChunk(x, y)]);

    // each chunk holds about 2.7 MB of video memory, so let go of the ones not seen lately
    if (this.chunks.size > 60) for (const [k, c] of this.chunks) if (T - c.used > 5) { gl.deleteTexture(c.tc); gl.deleteTexture(c.tn); this.chunks.delete(k); }

    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fb); gl.viewport(0, 0, this.W, this.H); gl.clearColor(0, 0, 0, 0); gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.useProgram(this.pChunk.p); cu(this.pChunk); gl.uniform1i(this.pChunk.u.tc, 0); gl.uniform1i(this.pChunk.u.tn, 1);
    for (const [x, y, c] of show) { gl.uniform4f(this.pChunk.u.box, x * CHUNK, y * CHUNK, CHUNK, CHUNK); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, c.tc); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, c.tn); gl.drawArrays(gl.TRIANGLES, 0, 6); }

    gl.depthMask(false); gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.useProgram(this.pPart.p); cu(this.pPart); gl.uniform1i(this.pPart.u.tc, 0); gl.uniform1i(this.pPart.u.tn, 1);
    const U = UNIT, lights: Light[] = [], put = (x: number, y: number, s = 1, r = 0, flip = 1): Mat => at([flip * U * s, 0, 0, U * s, x, y], 0, 0, r);
    for (const d of w.decor) {
      if (!seen(d.x, d.y, 8)) continue; const x = d.x + 0.5, floor = !g.blocked(d.x, d.y) && g.blocked(d.x, d.y + 1), hang = !g.blocked(d.x, d.y) && [-1, 0, 1].every(i => g.blocked(d.x + i, d.y - 1)) && !g.blocked(d.x - 1, d.y) && !g.blocked(d.x + 1, d.y), f = d.r > 0.5 ? 1 : -1;
      if (d.kind === 'stalactite') { if (hang) this.part('stalactite', put(x, d.y - 0.1, 1.15 + d.r * 0.9, 0, f), { z: 0.3 }); }
      else if (floor) { this.part(d.kind, put(x, d.y + 1.1, d.kind === 'mushroom' ? 1.3 + d.r * 0.7 : d.kind === 'bones' ? 1 : 1 + d.r * 0.8, 0, f), { z: 0.3, glow: 0.75 }); if (d.kind === 'mushroom') lights.push({ key: `m${d.x},${d.y}`, x, y: d.y + 0.5, z: 0.5, reach: 2.5 + d.r * 0.6, rgb: [0.12, 0.62, 0.55] }); }
    }
    for (let y = 1; y < H; y++) { if (Math.abs(y - cam.y) > hh + 2) continue; for (let x = 1; x < W; x++) { const c = w.climb[idx(x, y)]; if (!c || Math.abs(x - cam.x) > hw + 2) continue;
      // roots grow down from the ceiling, so carry them up past where people climb
      if (c === 1 && w.climb[idx(x, y - 1)] !== 1) for (let k = y - 1; k > 0 && !g.blocked(x, k); k--) this.part('roots', put(x + 0.5, k + 1, 1, 0, (x * 7 + k * 3) % 2 ? -1 : 1), { z: 0.25, shade: 0.8 });
      this.part(c === 2 ? 'ladder' : 'roots', put(x + 0.5, y + 1, 1, 0, c === 1 && (x * 7 + y * 3) % 2 ? -1 : 1), { z: 0.25 }); } }
    for (const p of w.pieces) {
      const x = p.x + 0.5, y = p.y + 1; if (!seen(p.x, p.y, 10)) continue;
      if (p.kind === 'heart') { const b = 1 + Math.max(0, Math.sin(T * 3.4)) ** 6 * 0.07 + Math.max(0, Math.sin(T * 3.4 - 0.7)) ** 8 * 0.05; this.part('heart', at(put(x, y + 0.12, 1.75), 0, 0, 0, b), { z: 0.35, glow: 0.12 }); lights.push({ key: 'heart', x, y: y - 0.9, z: 0.62, reach: 3.6 * b, rgb: [1.0 * b, 0.16, 0.14] }); }
      if (p.kind === 'hoard') { if (w.gold > 0) { const s = 0.75 + Math.min(1, w.gold / 300) * 0.55; this.part('hoard', put(x, y + 0.04, s), { z: 0.35, glow: 0.5 }); } lights.push({ key: 'hoard', x, y: y - 0.9, z: 0.7, reach: 2.9, rgb: [0.8, 0.52, 0.17] }); }
      if (p.kind === 'spikes') this.part(p.ready ? 'spikesDown' : 'spikes', put(x, y - 0.02), { z: 0.55 });
      if (p.kind === 'rockfall') {
        if (p.ready) this.part('net', put(x, p.top + 0.42 + Math.sin(T * 0.9 + p.x) * 0.01, 0.98), { z: 0.45 });
        else for (let i = 0; i < 6; i++) { const r = noise(p.id * 3 + i, 2.5), r2 = noise(p.id * 5 + i, 9.5), hit = strikesAfter(p), land = y - 0.12 - (i % 3 === 1 ? 0.28 : 0), q = Math.max(0, p.since - (i ? r2 * 0.1 : 0)), fy = Math.min(land, p.top + 0.4 + q * q * FALL), after = q - hit, bounce = fy >= land ? Math.abs(Math.sin(Math.min(1, Math.max(0, after) * 4) * Math.PI)) * 0.25 : 0; this.part('rock', put(x + (i - 2.5) * 0.72 + (r - 0.5) * 0.5, fy - bounce, 0.8 + r * 0.8, Math.min(q, hit) * 5 * (r - 0.5) + r2 * 6), { z: 0.55 }); }
      }
    }
    for (let y = GROUND - 3; y < GROUND; y++) for (let x = MOUTH_X; x < MOUTH_X + 3; x++) if (w.tiles[idx(x, y)] === RUBBLE) { const r = noise(x * 3.1, y * 5.7); this.part('rock', put(x + 0.5 + (r - 0.5) * 0.2, y + 0.55, 1.62 + r * 0.25, r * 6.2, r > 0.5 ? 1 : -1), { z: 0.55 }); }
    if (w.gate.built) { const y = GROUND + 0.02; this.part('gate', put(GATE_X + 0.5, y - this.lift * 2.35), { z: 0.5 }); this.part('gatepost', put(GATE_X + 0.5, y), { z: 0.55 }); }
    gl.disable(gl.DEPTH_TEST); // people walk in front of the rock's edge
    if (w.party) {
      let carried = 0; const alive = (m: { mood: string }) => m.mood !== 'dead' && m.mood !== 'gone';
      for (const m of [...w.party.members].sort((a, b) => +alive(a) - +alive(b))) {
        if (m.mood === 'gone' || !seen(m.x, m.y, 8)) continue; const lit = alive(m) && carried < 2; if (lit) carried++;
        const [lx, ly] = visitor(this.part, m, T, lit); if (!lit) continue; const fl = 0.9 + noise(T * 7, m.id) * 0.25;
        lights.push({ key: `v${m.id}`, x: lx, y: ly, z: 0.86, reach: (m.kind === 'knight' ? 3.6 : 4) * Math.sqrt(fl), rgb: [1.6 * fl, 1.1 * fl, 0.7 * fl], cast: true });
        this.flames.push([lx, ly, m.kind === 'knight' ? 0 : 1]);
      }
    }
    if (w.tiles[idx(MOUTH_X, GROUND - 1)] !== RUBBLE) lights.push({ key: 'day', x: MOUTH_X - 0.6, y: GROUND - 2, z: 0.9, reach: 4.6, rgb: [0.62, 0.62, 0.78] });

    // the eight lights nearest the middle of the screen, with carried ones first
    const rank = (l: Light) => Math.hypot(l.x - cam.x, l.y - cam.y) - (l.cast ? 50 : l.key === 'heart' || l.key === 'hoard' ? 25 : 0), used = lights.filter(l => seen(l.x, l.y, l.reach * 2.2)).sort((a, b) => rank(a) - rank(b)).slice(0, S.LIGHTS);
    if (this.shade.update(w, used, g.rockVersion)) this.shadeTex.forEach((t, i) => { gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, t); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, this.shade.w, this.shade.h, gl.RGBA, gl.UNSIGNED_BYTE, this.shade.data[i]); });
    const L = new Float32Array(S.LIGHTS * 4), K = new Float32Array(S.LIGHTS * 4); used.forEach((l, i) => { L.set([l.x, l.y, l.z, l.reach], i * 4); K.set([...l.rgb, l.cast ? 1 : 0], i * 4); });
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.disable(gl.BLEND); gl.useProgram(this.pLit.p); cu(this.pLit); const u = this.pLit.u;
    [...this.targets, ...this.shadeTex].forEach((t, i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t); }); ['tc', 'tn', 'tm', 'va', 'vb'].forEach((n, i) => gl.uniform1i(u[n], i));
    const nt = this.night, far = Math.max(0, Math.min(1, (26 - cam.z) / 16)); gl.uniform4fv(u.L, L); gl.uniform4fv(u.K, K); gl.uniform3f(u.night, 0.30 + nt * 0.34, 0.32 + nt * 0.36, 0.44 + nt * 0.42); gl.uniform2f(u.dim, W, H); gl.uniform1f(u.gain, 1.3 + far * 0.7); gl.uniform1f(u.time, T % 1000); gl.drawArrays(gl.TRIANGLES, 0, 6);

    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.useProgram(this.pFx.p); cu(this.pFx); gl.uniform1f(this.pFx.u.time, T % 1000);
    const fx = (kind: number, x: number, y: number, rw: number, rh: number, r: number, gg: number, b: number, a: number) => { gl.uniform1f(this.pFx.u.kind, kind); gl.uniform4f(this.pFx.u.box, x, y, rw, rh); gl.uniform4f(this.pFx.u.col, r, gg, b, a); gl.drawArrays(gl.TRIANGLES, 0, 6); };
    for (const l of used) if (l.key !== 'day') { const s = l.cast ? 0.75 : 1.3; fx(0, l.x, l.y, s, s, l.rgb[0], l.rgb[1], l.rgb[2], l.cast ? 0.3 : 0.2); }
    for (const [x, y, k] of this.flames) if (k) fx(1, x, y - 0.12, 0.2, 0.36, 1, 1, 1, 1); this.flames.length = 0;
    for (const s of view.spots) fx(2, s.x + 0.5, s.y + 0.5, 0.48, 0.48, 0.95, 0.72, 0.3, 0.3 + 0.16 * Math.sin(T * 4 - s.x * 0.5));
    if (view.hover) { const h = view.hover; fx(2, h.x, h.y, h.n / 2, h.n / 2, h.ok ? 0.9 : 0.9, h.ok ? 0.85 : 0.3, h.ok ? 0.65 : 0.25, 0.75); }
    for (const b of this.bits) {
      b.a -= dt; b.x += b.vx * dt; b.y += b.vy * dt; if (b.kind !== 'dust') b.vy += 16 * dt; else { b.vx *= 1 - 3 * dt; b.vy *= 1 - 3 * dt; b.size += dt * 0.5; } if (b.a <= 0) continue; const a = Math.min(1, b.a * 2);
      if (b.kind === 'dust') fx(3, b.x, b.y, b.size, b.size, 0.42, 0.42, 0.5, a * 0.8); else fx(b.kind === 'blood' ? 3 : 0, b.x, b.y, b.size * (b.kind === 'blood' ? 1 : 1.8), b.size * (b.kind === 'blood' ? 1 : 1.8), ...((b.kind === 'blood' ? [0.42, 0.04, 0.06] : b.kind === 'coin' ? [1, 0.75, 0.3] : [1, 0.7, 0.35]) as [number, number, number]), b.kind === 'blood' ? a * 1.9 : a * 2);
    }
    this.bits = this.bits.filter(b => b.a > 0);
  }
  private flames: [number, number, number][] = [];
  get chunkCount() { return this.chunks.size; }
}
