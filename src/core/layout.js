// Shared dimensions of the grimoire. Everything that sits on the pages reads
// from here so the realms follow the curve of the paper exactly.

export const COVER = { halfW: 3.0, halfD: 2.0, T: 0.15 };
export const PAGE = { halfW: 2.8, halfD: 1.84 };
export const PEDESTAL_TOP = -1.05;

// Height of the page surface above the cover, by distance from the spine.
const PROFILE = [
  [0.0, 0.075], [0.06, 0.2], [0.16, 0.35], [0.32, 0.47], [0.55, 0.545],
  [0.9, 0.575], [1.4, 0.54], [2.0, 0.485], [2.8, 0.44],
];

const SAMPLES = 281;
const table = new Float32Array(SAMPLES);
for (let i = 0; i < SAMPLES; i++) {
  const u = (i / (SAMPLES - 1)) * PAGE.halfW;
  let k = 0;
  while (k < PROFILE.length - 2 && u > PROFILE[k + 1][0]) k++;
  const p0 = PROFILE[Math.max(0, k - 1)];
  const p1 = PROFILE[k];
  const p2 = PROFILE[k + 1];
  const p3 = PROFILE[Math.min(PROFILE.length - 1, k + 2)];
  const h = p2[0] - p1[0];
  const t = Math.min(1, Math.max(0, (u - p1[0]) / h));
  // Cubic Hermite with finite-difference tangents.
  const m1 = ((p2[1] - p0[1]) / Math.max(1e-4, p2[0] - p0[0])) * h;
  const m2 = ((p3[1] - p1[1]) / Math.max(1e-4, p3[0] - p1[0])) * h;
  const t2 = t * t;
  const t3 = t2 * t;
  table[i] =
    (2 * t3 - 3 * t2 + 1) * p1[1] + (t3 - 2 * t2 + t) * m1 +
    (-2 * t3 + 3 * t2) * p2[1] + (t3 - t2) * m2;
}

export function pageProfile(x) {
  const u = Math.min(PAGE.halfW, Math.abs(x)) / PAGE.halfW * (SAMPLES - 1);
  const i = Math.floor(u);
  const f = u - i;
  return table[i] * (1 - f) + table[Math.min(SAMPLES - 1, i + 1)] * f;
}

/** World height of the page surface at book-space x (the spine runs along z). */
export function pageY(x) {
  return COVER.T + pageProfile(x);
}

export const CAMERA = {
  azimuth: -29 * Math.PI / 180,
  elevation: 35.5 * Math.PI / 180,
  distance: 17.9,
  fov: 22,
  target: [0, 0.32, 0],
};
