// Pulse, the DevPulse mascot: a rigged 3D robot (generated with Tripo) that acts out the
// health of every monitored service. It idles when all is well, looks around when
// something is degraded, panics when a service is down and celebrates a recovery.
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";

const MODEL_URL = "/pulse.glb";

// Animation clips baked into pulse.glb, by the mood that plays them.
const CLIPS = {
  healthy: "idle",
  watch: "look_around",
  alarm: "scared_01",
  celebrate: "victory_celebration",
  greet: "greet_01",
  idle: "idle",
};
const MOOD_COLOR = { healthy: "#4cc38a", watch: "#e2a03f", alarm: "#e5484d", idle: "#6cb6ff" };
const FACING = -Math.PI / 2; // the model faces +X; turn it to face the camera
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");

const plural = (n, one, many = one + "s") => `${n} ${n === 1 ? one : many}`;
const list = (names) =>
  names.length <= 2 ? names.join(" and ") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
const code = (s) => (s.code ? ` (HTTP ${s.code})` : s.error ? " (no response)" : "");

// What Pulse says, and which mood it is in, for a status board.
function read(board) {
  if (!board.length) return { mood: "idle", line: "Add a service and I'll keep an eye on it.", sub: "" };
  const down = board.filter((s) => s.status === "down");
  const degraded = board.filter((s) => s.status === "degraded");
  const up = board.filter((s) => s.status === "up").length;
  if (down.length) {
    return {
      mood: "alarm",
      line: down.length === 1 ? `${down[0].name} is down${code(down[0])}.` : `${list(down.map((s) => s.name))} are down.`,
      sub: `${up} of ${plural(board.length, "service")} up. The incident below names the suspect deploy.`,
    };
  }
  if (degraded.length) {
    return {
      mood: "watch",
      line: degraded.length === 1 ? `${degraded[0].name} is degraded${code(degraded[0])}.` : `${plural(degraded.length, "service")} degraded.`,
      sub: `Everything else is up. I'm watching it.`,
    };
  }
  const unchecked = board.length - up;
  if (unchecked) return { mood: "idle", line: `${up} of ${plural(board.length, "service")} up.`, sub: `${unchecked} not checked yet. Press Run checks.` };
  return { mood: "healthy", line: `All ${plural(board.length, "service")} are up.`, sub: "Nothing needs you right now." };
}

// Some motion presets walk while they play. Keep the hips over the same spot on the
// floor so the robot never strolls out of its card; up-and-down movement stays.
function pinInPlace(clip, root) {
  const v = new THREE.Vector3();
  for (const track of clip.tracks) {
    if (!track.name.endsWith(".position")) continue;
    const bone = root.getObjectByName(track.name.slice(0, -".position".length));
    if (!bone?.parent) continue;
    bone.parent.updateWorldMatrix(true, false);
    const toWorld = bone.parent.matrixWorld.clone();
    const toLocal = toWorld.clone().invert();
    const values = track.values;
    const start = v.fromArray(values, 0).applyMatrix4(toWorld).clone();
    const end = v.fromArray(values, values.length - 3).applyMatrix4(toWorld).clone();
    if (Math.hypot(end.x - start.x, end.z - start.z) < 0.1) continue; // swaying in place is fine
    for (let i = 0; i < values.length; i += 3) {
      v.fromArray(values, i).applyMatrix4(toWorld);
      v.x = start.x;
      v.z = start.z;
      v.applyMatrix4(toLocal).toArray(values, i);
    }
  }
}

export function mountPulse(card) {
  const stage = card.querySelector(".pulse-stage");
  const lineEl = card.querySelector(".pulse-line");
  const subEl = card.querySelector(".pulse-sub");

  let mood = "idle";
  let last = null; // previous status per service, to spot recoveries
  let oneShot = false;

  const speak = ({ line, sub }) => {
    if (lineEl.textContent === line && subEl.textContent === sub) return;
    lineEl.textContent = line;
    subEl.textContent = sub;
    card.classList.remove("spoke");
    void card.offsetWidth; // restart the fade
    card.classList.add("spoke");
  };
  const setMood = (m) => {
    mood = m;
    card.dataset.mood = m;
  };

  // ── 3D ──────────────────────────────────────────────
  let three = null;
  try {
    three = setup3d();
  } catch {
    card.classList.add("no-3d"); // no WebGL: keep the words, drop the robot
  }

  function setup3d() {
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "low-power" });
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    stage.append(renderer.domElement);

    const scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environmentIntensity = 0.85;
    const key = new THREE.DirectionalLight(0xffffff, 2.2);
    key.position.set(3, 5, 4);
    const fill = new THREE.DirectionalLight(0xffffff, 0.5);
    fill.position.set(-3, 1, 4);
    // The rim light carries the mood colour: green, amber or red behind the robot.
    const rim = new THREE.DirectionalLight(MOOD_COLOR.idle, 3);
    rim.position.set(-3, 3, -4);
    const rim2 = new THREE.DirectionalLight(MOOD_COLOR.idle, 2);
    rim2.position.set(3, 2, -4);
    scene.add(key, fill, rim, rim2);

    const camera = new THREE.PerspectiveCamera(28, 1, 0.01, 100);
    const clock = new THREE.Clock();
    const target = new THREE.Color(MOOD_COLOR.idle);
    const state = { mixer: null, actions: {}, current: null, visible: true };

    const resize = () => {
      const { width, height } = stage.getBoundingClientRect();
      if (!width || !height) return;
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
    };
    new ResizeObserver(() => { resize(); draw(); }).observe(stage);

    new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).load(MODEL_URL, (gltf) => {
      const root = gltf.scene;
      root.rotation.y = FACING;
      root.traverse((o) => { if (o.isMesh) o.frustumCulled = false; });
      scene.add(root);

      // Frame the bind pose with headroom for jumps and waving arms.
      root.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(root);
      const size = box.getSize(new THREE.Vector3());
      const center = box.getCenter(new THREE.Vector3());
      const fov = THREE.MathUtils.degToRad(camera.fov);
      const dist = (size.y * 1.3) / 2 / Math.tan(fov / 2) + size.z;
      camera.position.set(center.x, center.y + size.y * 0.06, center.z + dist);
      camera.lookAt(center.x, center.y - size.y * 0.02, center.z);

      state.mixer = new THREE.AnimationMixer(root);
      for (const clip of gltf.animations) {
        pinInPlace(clip, root);
        state.actions[clip.name] = state.mixer.clipAction(clip);
      }
      state.mixer.addEventListener("finished", () => { oneShot = false; play(mood); });
      card.classList.add("ready");
      if (oneShot) play("greet", true); else play(mood);
      resize();
      draw();
    }, undefined, () => card.classList.add("no-3d"));

    function play(name, once = false) {
      if (once && reducedMotion.matches) { oneShot = false; name = mood; once = false; } // no jumping about
      const clipName = CLIPS[name] || CLIPS.healthy;
      const next = state.actions[clipName] || Object.values(state.actions)[0];
      target.set(name === "celebrate" ? MOOD_COLOR.healthy : MOOD_COLOR[mood] || MOOD_COLOR.idle);
      if (!next || (next === state.current && !once)) return draw();
      next.reset();
      next.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, Infinity);
      next.clampWhenFinished = once;
      if (state.current && state.current !== next) next.crossFadeFrom(state.current, 0.35, false);
      next.play();
      state.current = next;
      draw();
    }

    function draw() {
      const dt = Math.min(clock.getDelta(), 0.1);
      rim.color.lerp(target, reducedMotion.matches ? 1 : Math.min(1, dt * 3));
      rim2.color.copy(rim.color);
      if (state.mixer) state.mixer.update(reducedMotion.matches ? 0 : dt);
      renderer.render(scene, camera);
    }

    // Only animate while the card is on screen and the tab is visible.
    new IntersectionObserver(([e]) => { state.visible = e.isIntersecting; }).observe(stage);
    renderer.setAnimationLoop(() => {
      if (!state.visible || document.hidden || reducedMotion.matches) return;
      draw();
    });

    return { play, draw };
  }

  // ── reactions ───────────────────────────────────────
  function react(board) {
    const now = read(board);
    const before = last;
    last = Object.fromEntries(board.map((s) => [s.name, s.status]));
    const recovered = before
      ? board.filter((s) => s.status === "up" && (before[s.name] === "down" || before[s.name] === "degraded")).map((s) => s.name)
      : [];

    setMood(now.mood);
    if (recovered.length) {
      oneShot = true;
      speak({
        line: `${list(recovered)} ${recovered.length === 1 ? "is" : "are"} back up!`,
        sub: now.mood === "healthy" ? now.line : now.line + " " + now.sub,
      });
      three?.play("celebrate", true);
      return;
    }
    speak(now);
    if (!oneShot) three?.play(now.mood);
  }

  function greet() {
    oneShot = true;
    three?.play("greet", true);
  }

  stage.addEventListener("click", greet);
  speak({ line: "Checking in…", sub: "" });
  greet();
  return { react, greet };
}
