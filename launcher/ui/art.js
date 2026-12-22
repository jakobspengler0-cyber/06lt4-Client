'use strict';
// Eigene Pixelbilder: Landschaft auf der Startseite und Spielerfigur aus dem Skin.
const Art = (() => {
  let raf = 0; const rnd = s => () => (s = Math.imul(s ^ s >>> 15, s | 1), s ^= s + Math.imul(s ^ s >>> 7, s | 61), ((s ^ s >>> 14) >>> 0) / 4294967296);
  const css = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim(), hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)), mix = (a, b, t) => `rgb(${a.map((x, i) => Math.round(x + (b[i] - x) * t))})`;
  function scene(c) {
    cancelAnimationFrame(raf); if (!c) return; const W = 320, H = 100, g = c.getContext('2d'); c.width = W; c.height = H; c.style.objectFit = 'cover'; const ac = hex(css('--ac')), ac2 = hex(css('--ac2')), N = [13, 10, 24], r = rnd(6), b = document.createElement('canvas'); b.width = W; b.height = H; const x = b.getContext('2d');
    for (let y = 0; y < H; y += 2) { x.fillStyle = mix(N, ac, Math.pow(y / H, 1.7) * .75); x.fillRect(0, y, W, 2); }
    x.fillStyle = mix(ac2, [255, 255, 255], .65); x.fillRect(206, 12, 16, 16); x.fillStyle = mix(ac2, [255, 255, 255], .35); x.fillRect(209, 15, 4, 4); x.fillRect(216, 21, 3, 3);
    const hills = (base, amp, step, col, top, seed) => { const q = rnd(seed), hs = []; let h = base; for (let i = 0; i < W / step; i++) { h += Math.round((q() - .5) * 2) * 4 * (q() < .6 ? 1 : 0); h = Math.max(base - amp, Math.min(base + amp, h)); hs.push(h); x.fillStyle = col; x.fillRect(i * step, h, step, H); x.fillStyle = top; x.fillRect(i * step, h, step, 2); for (let k = 0; k < 5; k++) { x.fillStyle = 'rgba(0,0,0,.16)'; x.fillRect(i * step + 2 * Math.floor(q() * step / 2), h + 4 + 2 * Math.floor(q() * 20), 2, 2); } } return hs; };
    hills(58, 12, 12, mix(N, ac, .42), mix(N, ac, .55), 21); hills(70, 8, 8, mix(N, ac, .27), mix(N, ac2, .4), 5); const f = hills(82, 6, 8, mix(N, ac, .13), mix(N, ac2, .55), 9);
    for (const i of [14, 21, 25, 33, 37]) { const y = f[i], X = i * 8; x.fillStyle = mix(N, ac, .08); x.fillRect(X + 2, y - 14, 4, 14); for (const [a, o, w, h] of [[-8, -24, 24, 8], [-4, -30, 16, 6], [-4, -16, 16, 4]]) { x.fillStyle = mix(N, ac, .24); x.fillRect(X + a, y + o, w, h); x.fillStyle = mix(N, ac2, .34); x.fillRect(X + a, y + o, w, 2); } }
    for (const [i, h] of [[17, 10], [18, 15], [29, 12], [30, 7]]) { const y = f[i], X = i * 8; x.fillStyle = mix(ac, ac2, .5); x.fillRect(X + 2, y - h, 4, h); x.fillStyle = mix(ac2, [255, 255, 255], .6); x.fillRect(X + 2, y - h, 2, h - 3); }
    const st = Array.from({ length: 70 }, () => [Math.floor(r() * W), Math.floor(r() * 46), r() * 6]), fl = Array.from({ length: 16 }, () => [r() * W, 52 + r() * 36, r() * 6]); let last = 0;
    const draw = t => { g.drawImage(b, 0, 0); for (const [a, y, p] of st) { g.fillStyle = `rgba(255,255,255,${.35 + .35 * Math.sin(t / 900 + p)})`; g.fillRect(a, y, 1, 1); } for (const [a, y, p] of fl) { g.fillStyle = `rgba(${ac2},${.45 + .45 * Math.sin(t / 700 + p)})`; g.fillRect(Math.round(a + 6 * Math.sin(t / 2600 + p)), Math.round(y + 3 * Math.sin(t / 1900 + p * 2)), 1, 1); } };
    const loop = t => { if (!c.isConnected) return; if (t - last > 60 && !document.hidden) { last = t; draw(t); } raf = requestAnimationFrame(loop); }; draw(0); if (!matchMedia('(prefers-reduced-motion:reduce)').matches) raf = requestAnimationFrame(loop);
  }
  const load = (u, f) => { if (!/^https:\/\/textures\.minecraft\.net\//.test(u || '')) return; const i = new Image(); i.onload = () => f(i); i.src = u; };
  // Eigene neutrale Figur, solange niemand angemeldet ist
  function face(c, a) { const g = c.getContext('2d'); g.imageSmoothingEnabled = false; const A = css('--ac'), B = css('--ac2'); g.fillStyle = A; g.fillRect(0, 0, 8, 8); g.fillStyle = B; g.fillRect(1, 2, 6, 5); g.fillStyle = '#16121F'; g.fillRect(2, 4, 1, 1); g.fillRect(5, 4, 1, 1); load(a?.skin, i => { g.clearRect(0, 0, 8, 8); g.drawImage(i, 8, 8, 8, 8, 0, 0, 8, 8); g.drawImage(i, 40, 8, 8, 8, 0, 0, 8, 8); }); }
  function body(c, a) {
    if (!c) return; const g = c.getContext('2d'); g.imageSmoothingEnabled = false; const A = css('--ac'), B = css('--ac2'), C = css('--ac3'), p = (f, ...r) => { g.fillStyle = f; g.fillRect(...r); };
    p(A, 4, 0, 8, 8); p(B, 5, 2, 6, 5); p('#16121F', 6, 4, 1, 1); p('#16121F', 9, 4, 1, 1); p(C, 4, 8, 8, 12); p(B, 7, 11, 2, 4); p(A, 0, 8, 4, 12); p(A, 12, 8, 4, 12); p(B, 0, 18, 4, 2); p(B, 12, 18, 4, 2); p('#2B2140', 4, 20, 4, 12); p('#241B36', 8, 20, 4, 12); p('#16121F', 4, 30, 8, 2);
    load(a?.skin, i => { g.clearRect(0, 0, 16, 32); const n = i.height >= 64, w = a.slim ? 3 : 4, d = (...r) => g.drawImage(i, ...r); d(8, 8, 8, 8, 4, 0, 8, 8); d(20, 20, 8, 12, 4, 8, 8, 12); d(44, 20, w, 12, 4 - w, 8, w, 12); d(4, 20, 4, 12, 4, 20, 4, 12);
      if (n) { d(36, 52, w, 12, 12, 8, w, 12); d(20, 52, 4, 12, 8, 20, 4, 12); d(20, 36, 8, 12, 4, 8, 8, 12); d(44, 36, w, 12, 4 - w, 8, w, 12); d(52, 52, w, 12, 12, 8, w, 12); d(4, 36, 4, 12, 4, 20, 4, 12); d(4, 52, 4, 12, 8, 20, 4, 12); } else { g.save(); g.scale(-1, 1); d(44, 20, 4, 12, -16, 8, 4, 12); d(4, 20, 4, 12, -12, 20, 4, 12); g.restore(); } d(40, 8, 8, 8, 4, 0, 8, 8); });
  }
  return { scene, face, body };
})();
