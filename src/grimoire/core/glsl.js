export const NOISE = /* glsl */ `
float lgHash(vec3 p){
  p = fract(p * 0.3183099 + vec3(0.1, 0.2, 0.3));
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}
float vnoise(vec3 x){
  vec3 i = floor(x);
  vec3 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(lgHash(i + vec3(0,0,0)), lgHash(i + vec3(1,0,0)), f.x),
                 mix(lgHash(i + vec3(0,1,0)), lgHash(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(lgHash(i + vec3(0,0,1)), lgHash(i + vec3(1,0,1)), f.x),
                 mix(lgHash(i + vec3(0,1,1)), lgHash(i + vec3(1,1,1)), f.x), f.y), f.z);
}
float fbm3(vec3 p){
  float a = 0.5, s = 0.0;
  for (int i = 0; i < 4; i++) { s += a * vnoise(p); p = p * 2.03 + vec3(1.7, 9.2, 3.1); a *= 0.5; }
  return s;
}
float fbm2o(vec3 p){
  return 0.65 * vnoise(p) + 0.35 * vnoise(p * 2.07 + vec3(4.1, 1.3, 7.7));
}
`;

// Materialising / dissolving a realm: it grows out of the page and burns away
// back into it, with a bright rim on the moving edge.
export const REVEAL = /* glsl */ `
uniform float uReveal;
uniform vec3 uEdge;
float lgRevealEdge(vec3 p){
  if (uReveal >= 0.999) return 0.0;
  float h = clamp((p.y - 0.3) / 3.0, 0.0, 1.0);
  float t = h * 0.62 + vnoise(p * 5.0) * 0.38;
  float d = uReveal * 1.08 - t;
  if (d < 0.0) discard;
  return (1.0 - smoothstep(0.0, 0.065, d)) * 0.42;
}
`;
