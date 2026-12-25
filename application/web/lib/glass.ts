import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { mergeGeometries, mergeVertices } from "three/addons/utils/BufferGeometryUtils.js";

const MODEL_URL =
  "https://d8j0ntlcm91z4.cloudfront.net/user_38xzZboKViGWJOttwIXH07lWA1P/hf_20260929_212926_92423081-b0e4-4f5a-b650-14af6c05c058.glb";
const X = new THREE.Vector3(1, 0, 0);
const Y = new THREE.Vector3(0, 1, 0);
/** The idle spin turns around an axis leaning 35 degrees, so the cube rolls diagonally. */
const LEAN = THREE.MathUtils.degToRad(35);
const IDLE_AXIS = new THREE.Vector3(Math.sin(LEAN), Math.cos(LEAN), 0);
const IDLE_SPEED = 0.24; // radians per second, about 26 seconds per turn
const CLICK_PAUSE_MS = 2_000;

const glassVertex = /* glsl */ `
varying vec3 vNormal;
varying vec3 vEye;
void main() {
  vec4 mvPos = viewMatrix * modelMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mvPos;
  vNormal = normalize(normalMatrix * normal);
  vEye = normalize(mvPos.xyz);
}`;

const glassFragment = /* glsl */ `
uniform sampler2D uTexture;
uniform vec2 uResolution;
uniform vec3 uLight;
uniform float uIorR, uIorY, uIorG, uIorC, uIorB, uIorP;
uniform float uRefractPower, uChromatic, uSaturation, uShininess, uDiffuseness, uFresnelPower, uBackside;
varying vec3 vNormal;
varying vec3 vEye;
const int LOOP = 16;

float specular(vec3 n, vec3 eye, vec3 light, float shininess, float diffuseness) {
  vec3 lightVec = normalize(-light);
  vec3 halfVec = normalize(-eye + lightVec);
  return pow(max(dot(n, halfVec), 0.0), shininess) + max(0.0, dot(n, lightVec)) * diffuseness;
}

void main() {
  vec2 uv = gl_FragCoord.xy / uResolution;
  vec3 n = normalize(vNormal);
  if (uBackside > 0.5) n = -n; // three.js flips the winding for BackSide, so gl_FrontFacing is not reliable here
  vec3 eye = normalize(vEye);
  vec2 rR = refract(eye, n, 1.0 / uIorR).xy;
  vec2 rY = refract(eye, n, 1.0 / uIorY).xy;
  vec2 rG = refract(eye, n, 1.0 / uIorG).xy;
  vec2 rC = refract(eye, n, 1.0 / uIorC).xy;
  vec2 rB = refract(eye, n, 1.0 / uIorB).xy;
  vec2 rP = refract(eye, n, 1.0 / uIorP).xy;
  vec3 color = vec3(0.0);
  for (int i = 0; i < LOOP; i++) {
    float slide = float(i) / float(LOOP) * 0.045;
    vec3 tR = texture2D(uTexture, uv + rR * (uRefractPower + slide) * uChromatic).xyz;
    vec3 tY = texture2D(uTexture, uv + rY * (uRefractPower + slide) * uChromatic).xyz;
    vec3 tG = texture2D(uTexture, uv + rG * (uRefractPower + slide * 2.0) * uChromatic).xyz;
    vec3 tC = texture2D(uTexture, uv + rC * (uRefractPower + slide * 2.5) * uChromatic).xyz;
    vec3 tB = texture2D(uTexture, uv + rB * (uRefractPower + slide * 3.0) * uChromatic).xyz;
    vec3 tP = texture2D(uTexture, uv + rP * (uRefractPower + slide) * uChromatic).xyz;
    float r = tR.x * 0.5;
    float y = (tY.x * 2.0 + tY.y * 2.0 - tY.z) / 6.0;
    float g = tG.y * 0.5;
    float c = (tC.y * 2.0 + tC.z * 2.0 - tC.x) / 6.0;
    float b = tB.z * 0.5;
    float p = (tP.z * 2.0 + tP.x * 2.0 - tP.y) / 6.0;
    color += vec3(r + (2.0 * p + 2.0 * y - c) / 3.0, g + (2.0 * y + 2.0 * c - p) / 3.0, b + (2.0 * c + 2.0 * p - y) / 3.0);
  }
  color /= float(LOOP);
  color = mix(vec3(dot(color, vec3(0.2125, 0.7154, 0.0721))), color, uSaturation);
  float spec = specular(n, eye, uLight, uShininess, uDiffuseness)
    + 0.6 * specular(n, eye, vec3(1.0, 1.0, -1.0), uShininess * 0.6, uDiffuseness * 0.5);
  color += spec * (uBackside > 0.5 ? 0.35 : 1.0);
  float f = pow(max(1.0 + dot(eye, n), 0.0), uFresnelPower);
  color = mix(color, vec3(1.0), f * (uBackside > 0.5 ? 0.25 : 0.55));
  color += vec3(0.004, 0.005, 0.007);
  gl_FragColor = vec4(color, 1.0);
  #include <colorspace_fragment>
}`;

const headlineVertex = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`;
const headlineFragment = /* glsl */ `
uniform sampler2D uTex;
uniform float uFade;
varying vec2 vUv;
void main() {
  gl_FragColor = vec4(texture2D(uTex, vUv).rgb * uFade, 1.0);
  #include <colorspace_fragment>
}`;

export interface Glass {
  spin(direction: 1 | -1): void;
  setLines(lines: readonly string[]): void;
  destroy(): void;
}

/** The hero scene from ui.md: a headline drawn on a canvas, refracted by a glass cube in two passes. */
export function createGlass(canvas: HTMLCanvasElement, firstLines: readonly string[], onModel: () => void): Glass {
  const hero = canvas.parentElement!;
  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false });
  renderer.setClearColor(0x000000);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.autoClear = false;
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 100);
  camera.position.z = 10;

  // Headline
  let lines = firstLines;
  let pending: readonly string[] | null = null;
  const text = document.createElement("canvas");
  const pen = text.getContext("2d")!;
  let headline = new THREE.CanvasTexture(text);
  const bgMat = new THREE.ShaderMaterial({
    vertexShader: headlineVertex,
    fragmentShader: headlineFragment,
    uniforms: { uTex: { value: headline }, uFade: { value: 1 } },
    depthTest: false,
    depthWrite: false,
  });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), bgMat);
  quad.frustumCulled = false;
  const bgScene = new THREE.Scene().add(quad);

  // Cube
  const rtBack = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType });
  const rtFront = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType });
  const resolution = new THREE.Vector2(1, 1);
  const glass = (texture: THREE.Texture, backside: boolean) =>
    new THREE.ShaderMaterial({
      vertexShader: glassVertex,
      fragmentShader: glassFragment,
      side: backside ? THREE.BackSide : THREE.FrontSide,
      uniforms: {
        uTexture: { value: texture },
        uResolution: { value: resolution },
        uLight: { value: new THREE.Vector3(-1, 1, 1) },
        uIorR: { value: 1.15 },
        uIorY: { value: 1.16 },
        uIorG: { value: 1.18 },
        uIorC: { value: 1.22 },
        uIorB: { value: 1.22 },
        uIorP: { value: 1.22 },
        uRefractPower: { value: backside ? 0.22 : 0.3 },
        uChromatic: { value: 0.5 },
        uSaturation: { value: 1.08 },
        uShininess: { value: 90 },
        uDiffuseness: { value: 0.02 },
        uFresnelPower: { value: 5 },
        uBackside: { value: backside ? 1 : 0 },
      },
    });
  const backMat = glass(rtBack.texture, true);
  const frontMat = glass(rtFront.texture, false);
  const scene = new THREE.Scene();
  const pivot = new THREE.Group();
  const spinner = new THREE.Group();
  spinner.rotation.set(-0.42, 0.62, 0.18);
  scene.add(pivot.add(spinner));
  let cube: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial> | null = null;
  let dead = false;

  function addCube(geometry: THREE.BufferGeometry) {
    if (dead) return geometry.dispose();
    geometry.computeBoundingBox();
    const box = geometry.boundingBox!;
    const center = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3());
    const scale = 1 / Math.max(size.x, size.y, size.z);
    geometry.translate(-center.x, -center.y, -center.z).scale(scale, scale, scale);
    cube = new THREE.Mesh(geometry, frontMat);
    spinner.add(cube);
    onModel();
  }
  new GLTFLoader().loadAsync(MODEL_URL).then(
    (gltf) => {
      gltf.scene.updateMatrixWorld(true);
      const parts: THREE.BufferGeometry[] = [];
      gltf.scene.traverse((node) => {
        if (!(node instanceof THREE.Mesh)) return;
        let part = (node.geometry as THREE.BufferGeometry).clone();
        for (const name of ["uv", "color", "tangent"]) part.deleteAttribute(name);
        part = mergeVertices(part, 1e-4);
        part.computeVertexNormals();
        parts.push(part.applyMatrix4(node.matrixWorld));
      });
      addCube(mergeGeometries(parts));
    },
  ).catch(() => addCube(new RoundedBoxGeometry(1, 1, 1, 8, 0.12)));

  let width = 0;
  let height = 0;
  function drawHeadline() {
    const dpr = renderer.getPixelRatio();
    const mobile = width < 768 || width / height < 1;
    text.width = Math.round(width * dpr);
    text.height = Math.round(height * dpr);
    pen.setTransform(dpr, 0, 0, dpr, 0, 0);
    pen.fillStyle = "#000";
    pen.fillRect(0, 0, width, height);
    let size = Math.min(height * 0.21, width * (mobile ? 0.21 : 0.118));
    const font = () => (pen.font = `800 ${size}px Poppins, sans-serif`);
    font();
    const widest = Math.max(...lines.map((line) => pen.measureText(line).width));
    const limit = width * (mobile ? 0.9 : 0.5);
    if (widest > limit) {
      size *= limit / widest;
      font();
    }
    pen.fillStyle = "#e9e9e9";
    pen.textAlign = "center";
    pen.textBaseline = "alphabetic";
    const cx = width * (mobile ? 0.5 : 0.505);
    const cy = height * (mobile ? 0.45 : 0.468);
    lines.forEach((line, i) => pen.fillText(line, cx, cy + (size * 0.7) / 2 + (i - 1) * size * 1.07));
    // A texture cannot change size once uploaded, so each redraw gets a new one.
    headline.dispose();
    headline = new THREE.CanvasTexture(text);
    headline.colorSpace = THREE.SRGBColorSpace;
    headline.minFilter = headline.magFilter = THREE.LinearFilter;
    headline.generateMipmaps = false;
    bgMat.uniforms.uTex!.value = headline;
  }

  function layout() {
    width = hero.clientWidth;
    height = hero.clientHeight;
    if (!width || !height) return;
    const mobile = width < 768 || width / height < 1;
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.setSize(width, height, false);
    renderer.getDrawingBufferSize(resolution);
    rtBack.setSize(resolution.x, resolution.y);
    rtFront.setSize(resolution.x, resolution.y);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    const visH = 2 * Math.tan(THREE.MathUtils.degToRad(15)) * 10;
    pivot.position.set(((mobile ? 0.5 : 0.517) - 0.5) * visH * camera.aspect, (0.5 - (mobile ? 0.45 : 0.488)) * visH, 0);
    pivot.scale.setScalar((Math.min(height * 0.44, width * (mobile ? 0.45 : 0.29)) / height) * visH);
    drawHeadline();
  }

  // Interaction
  const turn = new THREE.Quaternion();
  const rotate = (x: number, y: number) => {
    spinner.quaternion.premultiply(turn.setFromAxisAngle(Y, x));
    spinner.quaternion.premultiply(turn.setFromAxisAngle(X, y));
  };
  let dragging = false;
  let press = { x: 0, y: 0, t: 0, moved: false };
  let velocity = { x: 0, y: 0 };
  let last = { x: 0, y: 0, t: 0 };
  let idle = 1;
  let resumeAt = 0; // when the idle spin may start again
  let remaining = 0;
  const down = (e: PointerEvent) => {
    if (e.button !== 0) return;
    dragging = true;
    remaining = 0;
    velocity = { x: 0, y: 0 };
    last = { x: e.clientX, y: e.clientY, t: performance.now() };
    press = { ...last, moved: false };
    canvas.setPointerCapture(e.pointerId);
    canvas.classList.add("dragging");
  };
  const move = (e: PointerEvent) => {
    if (!dragging) return;
    if (Math.hypot(e.clientX - press.x, e.clientY - press.y) > 5) press.moved = true;
    const now = performance.now();
    const frames = Math.max(now - last.t, 1) / 16.67;
    const dx = (e.clientX - last.x) * 0.008;
    const dy = (e.clientY - last.y) * 0.008;
    rotate(dx, dy);
    velocity = { x: dx / frames, y: dy / frames };
    last = { x: e.clientX, y: e.clientY, t: now };
  };
  const up = (e: PointerEvent) => {
    if (!dragging) return;
    dragging = false;
    idle = 0;
    const now = performance.now();
    const clicked = e.type === "pointerup" && !press.moved && now - press.t < 300;
    resumeAt = now + (clicked ? CLICK_PAUSE_MS : 600);
    if (clicked || now - last.t > 80) velocity = { x: 0, y: 0 }; // clicked, or held still before letting go
    canvas.classList.remove("dragging");
  };
  canvas.addEventListener("pointerdown", down);
  canvas.addEventListener("pointermove", move);
  canvas.addEventListener("pointerup", up);
  canvas.addEventListener("pointercancel", up);

  let before = 0;
  function frame(time: number) {
    const elapsed = (time - before) / 1_000;
    const dt = Math.min(elapsed, 0.05);
    // The idle spin uses real time, so slow devices skip frames instead of turning slower.
    const idleDt = Math.min(elapsed, 0.25);
    before = time;
    const frames = dt * 60;
    if (!dragging) {
      rotate(velocity.x * frames, velocity.y * frames);
      const damp = 0.94 ** frames;
      velocity = { x: velocity.x * damp, y: velocity.y * damp };
      if (time > resumeAt) idle = Math.min(1, idle + idleDt);
      spinner.quaternion.premultiply(turn.setFromAxisAngle(IDLE_AXIS, IDLE_SPEED * idle * idleDt));
      if (remaining) {
        const step = Math.abs(remaining) < 0.0005 ? remaining : remaining * Math.min(1, 0.09 * frames);
        rotate(step, 0);
        remaining -= step;
      }
    }
    const fade = bgMat.uniforms.uFade!;
    if (pending) {
      fade.value -= dt / 0.16;
      if (fade.value <= 0 || calm) {
        fade.value = calm ? 1 : 0;
        lines = pending;
        pending = null;
        drawHeadline();
      }
    } else if (fade.value < 1) fade.value = Math.min(1, fade.value + dt / 0.24);

    renderer.setRenderTarget(rtBack);
    renderer.clear();
    renderer.render(bgScene, camera);
    renderer.setRenderTarget(rtFront);
    renderer.clear();
    renderer.render(bgScene, camera);
    if (cube) {
      cube.material = backMat;
      renderer.render(scene, camera);
      cube.material = frontMat;
    }
    renderer.setRenderTarget(null);
    renderer.clear();
    renderer.render(bgScene, camera);
    renderer.clearDepth();
    renderer.render(scene, camera);
  }

  // The scene only runs while the hero is on screen.
  let started = false;
  let visible = true;
  const update = () => {
    before = performance.now();
    renderer.setAnimationLoop(started && visible && !dead ? frame : null);
  };
  const seen = new IntersectionObserver(([entry]) => {
    visible = entry!.isIntersecting;
    update();
  });
  seen.observe(hero);
  const resized = new ResizeObserver(() => started && layout());
  resized.observe(hero);
  const fontsChanged = () => started && drawHeadline();
  document.fonts.addEventListener("loadingdone", fontsChanged);
  const wait = new Promise((resolve) => setTimeout(resolve, 2_500));
  Promise.race([Promise.all([document.fonts.load("800 100px Poppins"), document.fonts.ready]), wait])
    .catch(() => null)
    .then(() => {
      if (dead) return;
      started = true;
      layout();
      update();
    });

  return {
    spin(direction) {
      velocity = { x: 0, y: 0 };
      remaining += (direction * Math.PI) / 2;
    },
    setLines(next) {
      if (next !== lines || pending) pending = next;
    },
    destroy() {
      dead = true;
      renderer.setAnimationLoop(null);
      seen.disconnect();
      resized.disconnect();
      document.fonts.removeEventListener("loadingdone", fontsChanged);
      canvas.removeEventListener("pointerdown", down);
      canvas.removeEventListener("pointermove", move);
      canvas.removeEventListener("pointerup", up);
      canvas.removeEventListener("pointercancel", up);
      cube?.geometry.dispose();
      quad.geometry.dispose();
      for (const item of [headline, bgMat, backMat, frontMat, rtBack, rtFront, renderer]) item.dispose();
    },
  };
}
