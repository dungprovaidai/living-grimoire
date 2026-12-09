// Every surface texture is painted at load time on 2D canvases.
import * as THREE from 'three';
import { rng, fbm, TAU } from './math.js';

function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d', { willReadFrequently: true })];
}

function toTexture(c, { color = true, repeat = null } = {}) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = 8;
  if (repeat) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(...repeat);
  }
  return t;
}

/** Sobel a height canvas into a tangent-space normal map. */
function normalFromHeight(src, strength = 2) {
  const w = src.width, h = src.height;
  const data = src.getContext('2d').getImageData(0, 0, w, h).data;
  const [c, ctx] = canvas(w, h);
  const out = ctx.createImageData(w, h);
  const H = (x, y) => data[(((y + h) % h) * w + ((x + w) % w)) * 4] / 255;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const dx = (H(x + 1, y) - H(x - 1, y)) * strength;
      const dy = (H(x, y + 1) - H(x, y - 1)) * strength;
      const len = Math.hypot(dx, dy, 1);
      const i = (y * w + x) * 4;
      out.data[i] = ((-dx / len) * 0.5 + 0.5) * 255;
      out.data[i + 1] = ((dy / len) * 0.5 + 0.5) * 255;
      out.data[i + 2] = ((1 / len) * 0.5 + 0.5) * 255;
      out.data[i + 3] = 255;
    }
  }
  ctx.putImageData(out, 0, 0);
  return c;
}

function grain(ctx, w, h, amount, seed = 1, scale = 0.02) {
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  const r = rng(seed);
  // Low-resolution fbm sampled bilinearly keeps this fast.
  const gw = 160, gh = Math.max(2, Math.round((160 * h) / w));
  const grid = new Float32Array((gw + 1) * (gh + 1));
  for (let y = 0; y <= gh; y++) {
    for (let x = 0; x <= gw; x++) {
      grid[y * (gw + 1) + x] = fbm((x * w * scale) / gw + seed, (y * h * scale) / gh, seed, 4) - 0.47;
    }
  }
  for (let y = 0; y < h; y++) {
    const gy = (y / h) * gh, y0 = Math.floor(gy), fy = gy - y0;
    for (let x = 0; x < w; x++) {
      const gx = (x / w) * gw, x0 = Math.floor(gx), fx = gx - x0;
      const a = grid[y0 * (gw + 1) + x0], b = grid[y0 * (gw + 1) + x0 + 1];
      const e = grid[(y0 + 1) * (gw + 1) + x0], f = grid[(y0 + 1) * (gw + 1) + x0 + 1];
      const v = (a + (b - a) * fx) * (1 - fy) + (e + (f - e) * fx) * fy;
      const n = v * amount * 2 + (r() - 0.5) * amount * 0.35;
      const i = (y * w + x) * 4;
      d[i] += n * 255;
      d[i + 1] += n * 240;
      d[i + 2] += n * 215;
    }
  }
  ctx.putImageData(img, 0, 0);
}

function rune(ctx, x, y, w, h, r) {
  ctx.beginPath();
  const sx = x + w * (r() < 0.5 ? 0.25 : 0.5);
  ctx.moveTo(sx, y);
  ctx.lineTo(sx, y + h);
  const n = r.int(1, 3);
  for (let i = 0; i < n; i++) {
    const kind = r.int(0, 3);
    const yy = y + h * r.range(0.05, 0.7);
    if (kind === 0) {
      ctx.moveTo(sx, yy);
      ctx.lineTo(x + w, yy + h * r.range(-0.2, 0.3));
    } else if (kind === 1) {
      ctx.moveTo(sx, yy);
      ctx.lineTo(x + w * 0.95, yy + h * 0.14);
      ctx.lineTo(sx, yy + h * 0.3);
    } else if (kind === 2) {
      ctx.moveTo(x, yy + h * 0.2);
      ctx.lineTo(x + w * 0.9, yy);
    } else {
      ctx.moveTo(sx, yy);
      ctx.lineTo(x, yy + h * 0.25);
    }
  }
  ctx.stroke();
}

function magicCircle(ctx, cx, cy, R, r) {
  const circle = (rad) => {
    ctx.beginPath();
    ctx.arc(cx, cy, rad, 0, TAU);
    ctx.stroke();
  };
  circle(R);
  circle(R * 0.94);
  circle(R * 0.76);
  circle(R * 0.3);
  circle(R * 0.25);
  const count = 30;
  for (let i = 0; i < count; i++) {
    const a = (i / count) * TAU;
    ctx.save();
    ctx.translate(cx + Math.cos(a) * R * 0.85, cy + Math.sin(a) * R * 0.85);
    ctx.rotate(a + Math.PI / 2);
    rune(ctx, -R * 0.03, -R * 0.055, R * 0.06, R * 0.11, r);
    ctx.restore();
  }
  const points = 7;
  ctx.beginPath();
  for (let i = 0; i <= points; i++) {
    const a = ((i * 3) / points) * TAU - Math.PI / 2;
    const x = cx + Math.cos(a) * R * 0.76, y = cy + Math.sin(a) * R * 0.76;
    i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
  }
  ctx.stroke();
  for (let i = 0; i < points; i++) {
    const a = (i / points) * TAU - Math.PI / 2;
    ctx.beginPath();
    ctx.arc(cx + Math.cos(a) * R * 0.76, cy + Math.sin(a) * R * 0.76, R * 0.045, 0, TAU);
    ctx.stroke();
  }
}

/** One page of aged vellum plus a matching mask of its glowing runes. */
export function parchment(seed) {
  const W = 800, H = 1040;
  const [c, ctx] = canvas(W, H);
  const [e, ex] = canvas(W, H);
  const r = rng(seed);
  ctx.fillStyle = '#e8d2a6';
  ctx.fillRect(0, 0, W, H);
  for (let i = 0; i < 90; i++) {
    const x = r() * W, y = r() * H, rad = r.range(20, 170);
    const g = ctx.createRadialGradient(x, y, 0, x, y, rad);
    const dark = r() < 0.55;
    g.addColorStop(0, dark ? 'rgba(150,105,55,0.17)' : 'rgba(255,240,205,0.2)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }
  grain(ctx, W, H, 0.12, seed, 0.016);
  for (let i = 0; i < 260; i++) {
    ctx.fillStyle = `rgba(110,70,35,${r.range(0.08, 0.35)})`;
    ctx.beginPath();
    ctx.arc(r() * W, r() * H, r.range(0.6, 3.2), 0, TAU);
    ctx.fill();
  }
  // Scorched, handled edges.
  for (let k = 0; k < 14; k++) {
    ctx.strokeStyle = `rgba(105,62,28,${0.032 + k * 0.0016})`;
    ctx.lineWidth = 6 + (14 - k) * 4;
    ctx.strokeRect(0, 0, W, H);
  }

  ex.fillStyle = '#000';
  ex.fillRect(0, 0, W, H);
  const ink = (target, style, width, seedRunes) => {
    const rr = rng(seedRunes);
    target.strokeStyle = style;
    target.lineWidth = width;
    target.lineCap = 'round';
    target.lineJoin = 'round';
    target.strokeRect(44, 44, W - 88, H - 88);
    target.strokeRect(56, 56, W - 112, H - 112);
    for (let row = 0; row < 5; row++) {
      for (let col = 0; col < 27; col++) {
        if (rr() < 0.13) continue;
        rune(target, 82 + col * 23.8, 84 + row * 35, 12, 22, rr);
        rune(target, 82 + col * 23.8, 800 + row * 35, 12, 22, rr);
      }
    }
    magicCircle(target, W / 2, H / 2, W * 0.34, rr);
  };
  ink(ctx, 'rgba(84,48,24,0.62)', 3, seed + 100);
  ink(ex, '#fff', 3.4, seed + 100);
  return { map: toTexture(c), glow: toTexture(e) };
}

/** Compressed leaves seen from the side. */
export function pageEdges(seed = 5) {
  const W = 1024, H = 256;
  const [c, ctx] = canvas(W, H);
  const r = rng(seed);
  ctx.fillStyle = '#ead3a8';
  ctx.fillRect(0, 0, W, H);
  // Few, bold leaves: finer ruling would average away at viewing distance.
  let y = 6;
  while (y < H) {
    const step = r.range(17, 30);
    const wave = (x) => Math.sin(x * 0.011 + y) * 2.4 + Math.sin(x * 0.031 + y * 3) * 1.2;
    const band = (top, height, style) => {
      ctx.fillStyle = style;
      ctx.beginPath();
      ctx.moveTo(0, top + wave(0));
      for (let x = 32; x <= W; x += 32) ctx.lineTo(x, top + wave(x));
      for (let x = W; x >= 0; x -= 32) ctx.lineTo(x, top + height + wave(x));
      ctx.fill();
    };
    band(y, step * 0.55, `rgba(255,240,206,${r.range(0.35, 0.85)})`);
    band(y + step * 0.62, r.range(3, 5.5), `rgba(128,82,42,${r.range(0.5, 0.82)})`);
    if (r() < 0.6) band(y + step * 0.28, 2.2, `rgba(160,116,68,${r.range(0.3, 0.55)})`);
    y += step;
  }
  grain(ctx, W, H, 0.1, seed, 0.03);
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, 'rgba(255,236,196,0.28)');
  g.addColorStop(0.35, 'rgba(0,0,0,0)');
  g.addColorStop(1, 'rgba(90,48,18,0.34)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  return toTexture(c, { repeat: [1, 1] });
}

export function leather() {
  const S = 512;
  const [c, ctx] = canvas(S, S);
  const [h, hx] = canvas(S, S);
  const r = rng(12);
  ctx.fillStyle = '#6b2420';
  ctx.fillRect(0, 0, S, S);
  hx.fillStyle = '#808080';
  hx.fillRect(0, 0, S, S);
  for (let i = 0; i < 4200; i++) {
    const x = r() * S, y = r() * S, rad = r.range(2, 7);
    hx.fillStyle = r() < 0.5 ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.14)';
    hx.beginPath();
    hx.ellipse(x, y, rad, rad * r.range(0.5, 1), r() * TAU, 0, TAU);
    hx.fill();
  }
  grain(ctx, S, S, 0.12, 31, 0.025);
  for (let i = 0; i < 160; i++) {
    ctx.strokeStyle = r() < 0.5 ? 'rgba(255,170,130,0.12)' : 'rgba(20,0,0,0.25)';
    ctx.lineWidth = r.range(0.6, 2);
    const x = r() * S, y = r() * S;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + r.range(-30, 30), y + r.range(-30, 30), x + r.range(-50, 50), y + r.range(-50, 50));
    ctx.stroke();
  }
  return {
    map: toTexture(c, { repeat: [0.5, 0.5] }),
    normalMap: toTexture(normalFromHeight(h, 2.2), { color: false, repeat: [0.5, 0.5] }),
  };
}

function cracks(ctx, S, r, n, style, width) {
  ctx.strokeStyle = style;
  ctx.lineCap = 'round';
  for (let i = 0; i < n; i++) {
    let x = r() * S, y = r() * S, a = r() * TAU;
    ctx.lineWidth = r.range(width * 0.4, width);
    ctx.beginPath();
    ctx.moveTo(x, y);
    const steps = r.int(3, 11);
    for (let k = 0; k < steps; k++) {
      a += r.range(-0.8, 0.8);
      x += Math.cos(a) * r.range(6, 22);
      y += Math.sin(a) * r.range(6, 22);
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
}

function stoneBase(ctx, hx, S, seed) {
  const r = rng(seed);
  ctx.fillStyle = '#7d7c80';
  ctx.fillRect(0, 0, S, S);
  for (let i = 0; i < 140; i++) {
    const x = r() * S, y = r() * S, rad = r.range(14, 120);
    const g = ctx.createRadialGradient(x, y, 0, x, y, rad);
    g.addColorStop(0, r() < 0.55 ? 'rgba(40,34,34,0.22)' : 'rgba(190,180,170,0.17)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }
  grain(ctx, S, S, 0.16, seed, 0.03);
  hx.fillStyle = '#a0a0a0';
  hx.fillRect(0, 0, S, S);
  for (let i = 0; i < 2600; i++) {
    hx.fillStyle = r() < 0.5 ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.16)';
    hx.beginPath();
    hx.arc(r() * S, r() * S, r.range(1, 7), 0, TAU);
    hx.fill();
  }
  cracks(ctx, S, rng(seed + 1), 34, 'rgba(24,18,20,0.55)', 2.6);
  cracks(hx, S, rng(seed + 1), 34, 'rgba(0,0,0,0.6)', 3.4);
}

export function stone() {
  const S = 512;
  const [c, ctx] = canvas(S, S);
  const [h, hx] = canvas(S, S);
  stoneBase(ctx, hx, S, 44);
  return {
    map: toTexture(c, { repeat: [1, 1] }),
    normalMap: toTexture(normalFromHeight(h, 2.4), { color: false, repeat: [1, 1] }),
  };
}

/** The carved capstone. thetaStart matches the octagon geometry's first vertex. */
export function pedestalTop(thetaStart) {
  const S = 1024, C = S / 2, R = S / 2;
  const [c, ctx] = canvas(S, S);
  const [h, hx] = canvas(S, S);
  const [glow, gx] = canvas(S, S);
  stoneBase(ctx, hx, S, 71);
  gx.fillStyle = '#000';
  gx.fillRect(0, 0, S, S);

  const pattern = (t, style, width) => {
    t.strokeStyle = style;
    t.lineWidth = width;
    t.lineCap = 'round';
    t.lineJoin = 'round';
    const at = (rad, a) => [C + Math.cos(a) * rad * R, C - Math.sin(a) * rad * R];
    const poly = (rad) => {
      t.beginPath();
      for (let i = 0; i <= 8; i++) {
        const p = at(rad, thetaStart + (i * TAU) / 8);
        i ? t.lineTo(...p) : t.moveTo(...p);
      }
      t.stroke();
    };
    const circle = (rad) => {
      t.beginPath();
      t.arc(C, C, rad * R, 0, TAU);
      t.stroke();
    };
    poly(0.92);
    circle(0.64);
    circle(0.57);
    circle(0.43);
    // Zig-zag band of triangles.
    const n = 20;
    t.beginPath();
    for (let i = 0; i <= n * 2; i++) {
      const p = at(i % 2 ? 0.56 : 0.44, (i / (n * 2)) * TAU);
      i ? t.lineTo(...p) : t.moveTo(...p);
    }
    t.stroke();
    // Paired scrolls facing each side of the octagon.
    for (let k = 0; k < 8; k++) {
      const a = thetaStart + ((k + 0.5) * TAU) / 8;
      t.save();
      t.translate(...at(0.74, a));
      t.rotate(Math.PI / 2 - a);
      const u = R * 0.062;
      for (const side of [-1, 1]) {
        t.beginPath();
        t.moveTo(side * u * 0.25, u * 0.7);
        t.bezierCurveTo(side * u * 1.2, u * 0.9, side * u * 2.3, u * 0.5, side * u * 2.2, -u * 0.3);
        t.bezierCurveTo(side * u * 2.1, -u * 1.1, side * u * 0.9, -u * 1.0, side * u * 1.0, -u * 0.25);
        t.bezierCurveTo(side * u * 1.05, u * 0.2, side * u * 1.6, u * 0.15, side * u * 1.55, -u * 0.25);
        t.stroke();
      }
      t.beginPath();
      t.moveTo(0, -u * 0.8);
      t.lineTo(u * 0.55, -u * 0.1);
      t.lineTo(0, u * 0.6);
      t.lineTo(-u * 0.55, -u * 0.1);
      t.closePath();
      t.stroke();
      t.restore();
    }
    // Central seal.
    circle(0.17);
    t.beginPath();
    for (let i = 0; i <= 8; i++) {
      const p = at(0.36, thetaStart + ((i * 3) / 8) * TAU);
      i ? t.lineTo(...p) : t.moveTo(...p);
    }
    t.stroke();
  };

  hx.save();
  hx.filter = 'blur(2.5px)';
  pattern(hx, '#181818', 19);
  hx.restore();
  // Painted bevel: a dark groove with a light lip below it.
  ctx.save();
  ctx.translate(0, 4);
  pattern(ctx, 'rgba(232,226,220,0.62)', 17);
  ctx.restore();
  pattern(ctx, 'rgba(18,15,18,0.86)', 16);
  gx.save();
  gx.filter = 'blur(2px)';
  pattern(gx, '#ffffff', 6);
  gx.restore();
  return {
    map: toTexture(c),
    normalMap: toTexture(normalFromHeight(h, 4.2), { color: false }),
    glow: toTexture(glow),
  };
}

/** Engraved gilt used on the corner plates and spine. */
export function gilt() {
  const S = 512;
  const [c, ctx] = canvas(S, S);
  const [h, hx] = canvas(S, S);
  ctx.fillStyle = '#c4923c';
  ctx.fillRect(0, 0, S, S);
  grain(ctx, S, S, 0.09, 8, 0.02);
  hx.fillStyle = '#909090';
  hx.fillRect(0, 0, S, S);
  const draw = (t, style, width) => {
    t.strokeStyle = style;
    t.lineWidth = width;
    t.lineCap = 'round';
    // A lattice of paired curls so any crop of the plate reads as filigree.
    for (let gy = 0; gy < 4; gy++) {
      for (let gx = 0; gx < 4; gx++) {
        const x = gx * 128 + 64, y = gy * 128 + 64;
        t.save();
        t.translate(x, y);
        t.rotate(((gx + gy) % 4) * (Math.PI / 2));
        for (const s of [-1, 1]) {
          t.beginPath();
          t.moveTo(0, 54);
          t.bezierCurveTo(s * 10, 10, s * 58, 22, s * 52, -18);
          t.bezierCurveTo(s * 46, -52, s * 8, -40, s * 18, -14);
          t.bezierCurveTo(s * 24, 2, s * 40, -8, s * 32, -20);
          t.stroke();
        }
        t.beginPath();
        t.arc(0, -46, 7, 0, TAU);
        t.stroke();
        t.restore();
      }
    }
  };
  hx.save();
  hx.filter = 'blur(2px)';
  draw(hx, '#303030', 10);
  hx.restore();
  ctx.save();
  ctx.translate(2, 3);
  draw(ctx, 'rgba(255,236,170,0.45)', 7);
  ctx.restore();
  draw(ctx, 'rgba(92,52,10,0.62)', 8);
  return {
    map: toTexture(c, { repeat: [1.2, 1.2] }),
    normalMap: toTexture(normalFromHeight(h, 2.4), { color: false, repeat: [1.2, 1.2] }),
  };
}

/** Gilded corner flourish printed on the cosmic star chart. */
export function filigreeCorner() {
  const S = 512;
  const [c, ctx] = canvas(S, S);
  ctx.strokeStyle = '#fff';
  ctx.lineCap = 'round';
  ctx.lineWidth = 6;
  const curl = (x, y, dx, dy, s) => {
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.bezierCurveTo(x + dx * s, y, x + dx * s * 1.2, y + dy * s * 0.8, x + dx * s * 0.6, y + dy * s * 0.8);
    ctx.bezierCurveTo(x + dx * s * 0.2, y + dy * s * 0.8, x + dx * s * 0.3, y + dy * s * 0.35, x + dx * s * 0.6, y + dy * s * 0.45);
    ctx.stroke();
  };
  ctx.beginPath();
  ctx.moveTo(30, 470);
  ctx.lineTo(30, 30);
  ctx.lineTo(470, 30);
  ctx.stroke();
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(52, 400);
  ctx.lineTo(52, 52);
  ctx.lineTo(400, 52);
  ctx.stroke();
  ctx.lineWidth = 5;
  curl(60, 60, 1, 1, 150);
  curl(170, 52, 1, 1, 90);
  curl(52, 170, 1, 1, 80);
  curl(260, 52, 1, 1, 55);
  curl(52, 260, 1, 1, 55);
  ctx.beginPath();
  ctx.moveTo(60, 60);
  ctx.lineTo(210, 210);
  ctx.arc(218, 218, 11, 0, TAU);
  ctx.stroke();
  return toTexture(c, { color: false });
}
