// Renderer, lights, reflections and post-processing.
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';

const GRADE = {
  uniforms: {
    tDiffuse: { value: null }, uTime: { value: 0 }, uFlash: { value: 0 }, uFlashColor: { value: new THREE.Color() },
    uVoid: { value: new THREE.Vector4() }, uAspect: { value: 1.78 },
  },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uTime, uFlash;
    uniform vec3 uFlashColor;
    uniform vec4 uVoid;   // screen x, y, radius (in heights), strength
    uniform float uAspect;
    varying vec2 vUv;
    float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    vec3 shoulder(vec3 x){
      const float a = 0.68;
      vec3 over = a + (1.0 - a) * (1.0 - exp(-(x - a) / (1.0 - a)));
      return mix(x, over, step(a, x));
    }
    void main(){
      vec3 c = texture2D(tDiffuse, vUv).rgb;
      // Prevent invalid HDR samples from turning the complete graded frame black.
      c = vec3((isnan(c.r) || isinf(c.r)) ? 0.0 : c.r,
               (isnan(c.g) || isinf(c.g)) ? 0.0 : c.g,
               (isnan(c.b) || isinf(c.b)) ? 0.0 : c.b);
      c = max(c, 0.0);
      vec2 p = vUv - vec2(0.5, 0.52);
      float peak = max(c.r, max(c.g, c.b));
      c = mix(c, vec3(peak), smoothstep(1.8, 7.0, peak) * 0.45);
      c = shoulder(c);
      // Light that strays into the black hole does not come back out.
      if (uVoid.w > 0.0) {
        float d = length((vUv - uVoid.xy) * vec2(uAspect, 1.0)) / uVoid.z;
        c *= 1.0 - uVoid.w * (1.0 - smoothstep(0.8, 0.99, d));
      }
      float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
      c = max(mix(vec3(l), c, 1.07), 0.0);
      c *= 1.0 - smoothstep(0.34, 0.86, length(p * vec2(1.0, 0.92))) * 0.34;
      c += uFlashColor * uFlash * exp(-dot(p, p) * 5.0);
      c = mix(c * 12.92, 1.055 * pow(max(c, 0.0), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
      c += (h(gl_FragCoord.xy + fract(uTime * 7.0) * 97.0) - 0.5) * 0.014;
      gl_FragColor = vec4(c, 1.0);
    }
  `,
};

/** A tiny painted sky used only for reflections on the gilding. */
function reflectionMap(renderer) {
  const scene = new THREE.Scene();
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(10, 32, 16),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: `
        varying vec3 vP;
        void main(){
          float h = normalize(vP).y;
          vec3 c = mix(vec3(0.05, 0.03, 0.025), vec3(0.32, 0.22, 0.16), smoothstep(-0.6, 0.1, h));
          c = mix(c, vec3(0.2, 0.22, 0.34), smoothstep(0.2, 0.95, h));
          gl_FragColor = vec4(c, 1.0);
        }
      `,
    }),
  );
  scene.add(dome);
  const panel = (color, power, pos, size) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power), side: THREE.DoubleSide }));
    m.position.set(...pos);
    m.lookAt(0, 0, 0);
    scene.add(m);
  };
  panel('#fff0d0', 4, [-5, 6, 4], 4);
  panel('#ffc880', 2.4, [3, 2, 7], 3);
  panel('#a0b8ff', 1.8, [6, 3, -5], 4);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const tex = pmrem.fromScene(scene, 0.02).texture;
  pmrem.dispose();
  return tex;
}

export function createStage(canvas) {
  const safe = new URLSearchParams(location.search).has('safe');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', alpha: false });
  const gl = renderer.getContext();
  let usePost = !safe && !!gl.getExtension('EXT_color_buffer_float');
  renderer.shadowMap.enabled = !safe;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.setClearColor(0x0c0a10);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(22, 16 / 9, 0.5, 120);
  const env = usePost ? reflectionMap(renderer) : null;

  const hemi = new THREE.HemisphereLight(0xffffff, 0x222222, 1);
  const key = new THREE.DirectionalLight(0xffffff, 2);
  key.position.set(-5.5, 9, 4.5);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  Object.assign(key.shadow.camera, { left: -5.2, right: 5.2, top: 5.2, bottom: -5.2, near: 3, far: 24 });
  key.shadow.bias = -0.0006;
  key.shadow.normalBias = 0.025;
  key.shadow.radius = 3.5;
  key.shadow.intensity = 0.72;
  const rim = new THREE.DirectionalLight(0xffffff, 1.5);
  rim.position.set(6, 3.5, -6.5);
  const fill = new THREE.DirectionalLight(0xfff0e0, 0.95);
  fill.position.set(2, 3, 9);
  const under = new THREE.PointLight(0xffffff, 4, 6, 2);
  under.position.set(0, -0.52, 0.5);
  // A fixed pool of lamps the realms borrow, so shaders never recompile.
  const lamps = [0, 1, 2].map(() => new THREE.PointLight(0xffffff, 0, 6, 2));
  scene.add(hemi, key, rim, fill, under, ...lamps);

  // Half-float MSAA is not portable on all WebGL2 GPUs. Avoid that combination.
  const grade = new ShaderPass(GRADE);
  const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.35, 0.42, 1.0);
  let composer = null;
  if (usePost) {
    const target = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 0 });
    composer = new EffectComposer(renderer, target);
    composer.addPass(new RenderPass(scene, camera));
    composer.addPass(bloom);
    composer.addPass(grade);
  }
  const fallback = () => {
    usePost = false;
    renderer.setRenderTarget(null);
    renderer.resetState();
    console.warn('[Grimoire] Using direct rendering compatibility mode.');
  };
  let quality = safe ? 0.75 : 1;
  const size = { w: 1, h: 1 };
  const resize = () => {
    const w = Math.max(1, canvas.clientWidth || window.innerWidth);
    const h = Math.max(1, canvas.clientHeight || window.innerHeight);
    size.w = w;
    size.h = h;
    const ratio = Math.min(window.devicePixelRatio || 1, 1.75) * quality;
    renderer.setPixelRatio(ratio);
    renderer.setSize(w, h, false);
    if (usePost) {
      composer.setPixelRatio(ratio);
      composer.setSize(w, h);
      try {
        for (const rt of [composer.renderTarget1, composer.renderTarget2]) {
          renderer.setRenderTarget(rt);
          if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error("Incomplete HDR framebuffer");
        }
        renderer.setRenderTarget(null);
      } catch (err) { console.warn(err); fallback(); }
    }
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    grade.uniforms.uAspect.value = w / h;
  };

  return {
    renderer, scene, camera, composer, bloom, grade, env, size,
    lights: { hemi, key, rim, fill, under, lamps },
    resize,
    get quality() { return quality; },
    setQuality(q) {
      quality = q;
      resize();
    },
    apply(atmo) {
      hemi.color.copy(atmo.hemiSky);
      hemi.groundColor.copy(atmo.hemiGround);
      hemi.intensity = atmo.hemi;
      key.color.copy(atmo.keyColor);
      key.intensity = atmo.key;
      rim.color.copy(atmo.rimColor);
      rim.intensity = atmo.rim;
      under.color.copy(atmo.underColor);
      under.intensity = atmo.under;
      bloom.strength = atmo.bloom;
    },
    render() {
      if (gl.isContextLost()) return;
      if (usePost) {
        try { composer.render(); return; }
        catch (err) { console.warn(err); fallback(); }
      }
      renderer.setRenderTarget(null);
      renderer.render(scene, camera);
    },
  };
}
