import { useEffect, useRef, useState } from "react";
import {
  ACESFilmicToneMapping, AnimationMixer, Box3, DirectionalLight, Group,
  Euler, HemisphereLight, LoopOnce, MathUtils, Mesh, MeshStandardMaterial, PerspectiveCamera, Quaternion, Scene, SkinnedMesh,
  Texture, Vector3, WebGLRenderer,
} from "three";
import type { AnimationAction, Object3D } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import "./Koala3DCanvas.css";

export type KoalaMood = "idle" | "greeting" | "thinking" | "helping" | "celebrating" | "sleeping" | "angry";
type Props = { talking: boolean; chatOpen: boolean; mood: KoalaMood; reducedMotion: boolean; fallbackImage: string; approach: boolean; greetingId: number };
const MODEL_URL = `${import.meta.env.BASE_URL}models/koala/koala.glb?v=companion-2`;
const clips = {
  idle: "Idle", greeting: "Wave", thinking: "Think", helping: "Help",
  celebrating: "Celebrate", sleeping: "Sleep", angry: "Celebrate",
} as const;
const travelTime = 2.88; // Three gait cycles for one excursion.
const eyeFrameCount = 5; // Vertical tiles in each eye material, from open to shut.
const blinkDuration = 180; // milliseconds
const blinkInterval = () => 3000 + Math.random() * 1000;

function disposeModel(model: Object3D) {
  const textures = new Set<Texture>();
  model.traverse((node) => {
    if (!(node instanceof Mesh)) return;
    node.geometry.dispose();
    if (node instanceof SkinnedMesh) node.skeleton.dispose();
    for (const material of Array.isArray(node.material) ? node.material : [node.material]) {
      for (const value of Object.values(material)) if (value instanceof Texture) textures.add(value);
      material.dispose();
    }
  });
  for (const texture of textures) {
    texture.dispose();
    if (typeof ImageBitmap !== "undefined" && texture.image instanceof ImageBitmap) texture.image.close();
  }
}

export default function Koala3DCanvas({ mood, reducedMotion, fallbackImage, approach, talking, chatOpen, greetingId }: Props) {
  const mountRef = useRef<HTMLSpanElement>(null);
  const state = useRef({ mood, reducedMotion, approach, talking, chatOpen, greetingId });
  const [status, setStatus] = useState<"loading" | "ready" | "failed">("loading");
  useEffect(() => { state.current = { mood, reducedMotion, approach, talking, chatOpen, greetingId }; }, [mood, reducedMotion, approach, talking, chatOpen, greetingId]);
  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;
    const host = mount;
    const character = mount.closest<HTMLElement>(".koala-character");
    let renderer: WebGLRenderer;
    try {
      renderer = new WebGLRenderer({ alpha: true, antialias: true, powerPreference: "low-power" });
    } catch { setStatus("failed"); return; }

    let alive = true, frame = 0, lastTime = 0, progress = 0, moodTime = 0;
    let frozen = false, unavailable = false;
    let seenGreeting = state.current.greetingId;
    let lastMood: KoalaMood | undefined;
    let model: Object3D | undefined, mixer: AnimationMixer | undefined;
    let active: AnimationAction | undefined;
    const mouths: number[][] = [];
    const eyes = new Map<string, Texture>();
    let nextBlink = 0, blinkStart = 0, winkEye = "";
    const actions = new Map<string, AnimationAction>();
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    let head: Object3D | undefined;
    const baseHead = new Quaternion(), glance = new Quaternion(), attention = new Quaternion(), angles = new Euler();
    let nextLook = 0, lookYaw = 0, lookPitch = 0, lookRoll = 0, gestureRate = 1;
    let syllableTime = 0, mouthTarget = 0, mouthOpen = 0;
    function lookAtPointer(event: PointerEvent) {
      if (event.pointerType !== "mouse") return;
      const box = host.getBoundingClientRect();
      lookYaw = MathUtils.clamp((event.clientX - box.left) / box.width - .5, -.5, .5) * .4;
      lookPitch = MathUtils.clamp((event.clientY - box.top) / box.height - .5, -.5, .5) * .21;
      nextLook = performance.now() + 1300;
    }
    character?.addEventListener("pointermove", lookAtPointer);
    renderer.setPixelRatio(MathUtils.clamp(window.devicePixelRatio || 1, 1.5, 2));
    renderer.setClearAlpha(0);
    renderer.toneMapping = ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.07;
    renderer.domElement.className = "koala-3d-webgl";
    mount.appendChild(renderer.domElement);
    const scene = new Scene(), facing = new Group(), fit = new Group();
    scene.add(facing); facing.add(fit);
    facing.rotation.y = Math.PI;
    scene.add(new HemisphereLight(0xfffaf5, 0xc0b8c5, 2.3));
    const key = new DirectionalLight(0xfff6ec, 2.1);
    key.position.set(-3, 5, 6); scene.add(key);
    const camera = new PerspectiveCamera(32, 1, .1, 30);
    camera.position.set(0, 1.40, 5.9); camera.lookAt(0, 1.40, 0);
    function resize() {
      if (!mount) return;
      const w = Math.max(1, mount.clientWidth), h = Math.max(1, mount.clientHeight);
      renderer.setSize(w, h, false); camera.aspect = w / h;
      camera.updateProjectionMatrix(); renderer.render(scene, camera);
    }
    resize();
    const observer = new ResizeObserver(resize); observer.observe(mount);
    function animateEyes(now: number, still: boolean, sleeping: boolean, joyful: boolean, angry: boolean) {
      let closure = 0;
      if (still || sleeping || joyful) {
        closure = (sleeping || joyful) && !still ? 1 : 0;
        nextBlink = 0;
        blinkStart = 0;
        winkEye = "";
      } else if (angry) {
        // Half-narrowed angry glare (frame 2/4 = 0.5 closure)
        closure = 0.55;
        nextBlink = 0;
        blinkStart = 0;
        winkEye = "";
      } else {
        if (!nextBlink) nextBlink = now + blinkInterval();
        if (now >= nextBlink) {
          blinkStart = now;
          nextBlink = now + blinkInterval();
          winkEye = Math.random() < .25 ? (Math.random() < .5 ? "EyeLeft" : "EyeRight") : "";
        }
        if (blinkStart) {
          const phase = (now - blinkStart) / blinkDuration;
          closure = MathUtils.clamp(Math.min(phase / .35, (1 - phase) / .55), 0, 1);
        }
      }
      const frame = Math.round(closure * (eyeFrameCount - 1));
      for (const [side, map] of eyes) {
        map.offset.y = (!winkEye || side === winkEye) ? frame / eyeFrameCount : 0;
      }
    }
    function animate(now: number) {
      if (!alive || unavailable || !mixer || document.hidden) return;
      frame = requestAnimationFrame(animate);
      const dt = lastTime ? Math.min((now-lastTime)/1000, .07) : 0;

      lastTime = now;
      const current = state.current;
      if (seenGreeting !== current.greetingId) {
        seenGreeting = current.greetingId;
        moodTime = 0;
        if (active === actions.get("Wave")) active?.reset();
      }
      const still = current.reducedMotion || media.matches;
      if (still && frozen) return;
      frozen = still;
      if (lastMood !== current.mood) {
        moodTime = 0; lastMood = current.mood; gestureRate = MathUtils.randFloat(.88, 1.09);
      }
      else moodTime += dt;
      const target = current.approach ? 1 : 0;
      const direction = Math.sign(target-progress);
      const walking = !still && direction !== 0;
      if (walking) moodTime = 0;
      const gesture = clips[current.mood];
      const duration = actions.get(gesture)!.getClip().duration / gestureRate;
      const settled = gesture !== "Sleep" && gesture !== "Idle" && moodTime >= duration;
      const name = still ? "Idle" : walking ? "Walk" : settled ? "Idle" : gesture;
      host.dataset.clip = still ? "Paused" : name;
      const next = actions.get(name)!;
      if (next !== active) {
        next.reset().setEffectiveTimeScale(1).setEffectiveWeight(1).play();
        if (active) {
          if (still) active.stop();
          else next.crossFadeFrom(active, .23, false);
        }
        active = next;
      }
      if (head) head.quaternion.copy(baseHead);
      if (still) {
        progress = 0; facing.rotation.y = Math.PI;
        mixer.stopAllAction(); next.reset().play(); mixer.update(0);
      } else {
        // Slow both the stride and the ground travel at the ends of the excursion.
        const pace = .58 + .42 * MathUtils.smoothstep(Math.min(progress, 1 - progress), 0, .18);
        next.setEffectiveTimeScale(walking ? pace : gestureRate);
        progress += direction * Math.min(Math.abs(target - progress), dt * pace / travelTime);
        // The character faces -Z in the source GLB. Turn toward its direction of travel.
        const yaw = Math.PI + (walking ? -.39 * direction : 0);
        facing.rotation.y = MathUtils.damp(facing.rotation.y, yaw, 8, dt);
        mixer.update(dt);
      }
      if (head) {
        baseHead.copy(head.quaternion);
        if (current.mood === "angry" && !still) {
          // Angry head shake + slight forward tilt
          lookYaw = Math.sin(now * 0.022) * 0.28;
          lookPitch = 0.14;
          lookRoll = Math.cos(now * 0.018) * 0.12;
        } else if (now >= nextLook) {
          const attentive = current.chatOpen || current.talking;
          lookYaw = MathUtils.randFloat(-.14, .14) * (attentive ? .35 : 1);
          lookPitch = MathUtils.randFloat(-.055, .065);
          lookRoll = MathUtils.randFloat(-.055, .055);
          nextLook = now + MathUtils.randFloat(1700, 5400);
        }
        const resting = !still && name !== "Sleep";
        angles.set(resting ? lookPitch : 0, resting ? lookYaw : 0, resting ? lookRoll : 0);
        const targetLook = glance.setFromEuler(angles);
        const blend = still ? 1 : current.mood === "angry" ? 0.45 : 1 - Math.exp(-3.8 * dt);
        attention.slerp(targetLook, blend);
        head.quaternion.multiply(attention);
      }
      const speaking = current.talking && !still;
      if (speaking && now >= syllableTime) {
        mouthTarget = mouthTarget > .4 ? Math.random() * .23 : MathUtils.randFloat(.48, .96);
        syllableTime = now + MathUtils.randFloat(70, 160);
      }
      const moodMouth =
        current.mood === "angry" ? .45 + Math.abs(Math.sin(now * 0.016)) * .45 :
        current.mood === "celebrating" ? .85 :
        current.mood === "greeting" ? .55 :
        current.mood === "helping" ? .35 :
        current.mood === "thinking" ? .12 : 0;
      const desiredMouth = speaking ? mouthTarget : moodMouth;
      mouthOpen = still ? 0 : MathUtils.damp(mouthOpen, desiredMouth, 14, dt);
      for (const weights of mouths) weights[0] = 1 - mouthOpen;
      host.dataset.talking = String(speaking);
      const joyfulSquint = current.mood === "celebrating" && moodTime < 2.2;
      const isAngry = current.mood === "angry";
      animateEyes(now, still, name === "Sleep", joyfulSquint, isAngry);
      character?.style.setProperty("--koala-step", String(progress));
      renderer.render(scene, camera);
    }
    function resume() {
      cancelAnimationFrame(frame); lastTime = 0;
      nextBlink = 0; blinkStart = 0;
      if (!document.hidden && alive && mixer) frame = requestAnimationFrame(animate);
    }
    function failed() {
      if (!alive) return;
      unavailable = true;
      cancelAnimationFrame(frame);
      character?.style.removeProperty("--koala-step");
      setStatus("failed");
    }
    const contextLost = (e: Event) => { e.preventDefault(); failed(); };
    renderer.domElement.addEventListener("webglcontextlost", contextLost);
    document.addEventListener("visibilitychange", resume);
    new GLTFLoader().load(MODEL_URL, (gltf) => {
      if (!alive) { disposeModel(gltf.scene); return; }
      model = gltf.scene;
      head = model.getObjectByName("Head");
      if (head) baseHead.copy(head.quaternion);
      model.traverse((node) => {
        if (!(node instanceof Mesh)) return;
        if (node.morphTargetDictionary?.MouthRest === 0 && node.morphTargetInfluences) {
          mouths.push(node.morphTargetInfluences);
        }
        const mat = node.material;
        if (mat instanceof MeshStandardMaterial && mat.map && ["EyeLeft", "EyeRight"].includes(mat.name)) {
          eyes.set(mat.name, mat.map);
        }
      });
      const required = [...Object.values(clips), "Walk"];
      const tracks = new Map(gltf.animations.map((clip) => [clip.name, clip]));
      if (required.some((name) => !tracks.has(name))) { failed(); return; }
      const box = new Box3().setFromObject(model);
      const size = box.getSize(new Vector3()), center = box.getCenter(new Vector3());
      if (!size.y) { failed(); return; }
      // Keep the original framing so shortening the legs doesn't enlarge the head.
      const framingHeight = model.getObjectByName("Xiaoyu")?.userData.framingHeight ?? size.y;
      const scale = 2.70 / Math.max(framingHeight, size.x * .98);
      fit.scale.setScalar(scale);
      fit.position.set(-center.x*scale, -box.min.y*scale, -center.z*scale);
      fit.add(model);
      mixer = new AnimationMixer(model);
      for (const name of required) {
        const action = mixer.clipAction(tracks.get(name)!);
        if (!["Walk", "Idle", "Sleep"].includes(name)) {
          action.setLoop(LoopOnce, 1); action.clampWhenFinished = true;
        }
        actions.set(name, action);
      }
      setStatus("ready"); resume();
    }, undefined, failed);
    return () => {
      alive = false; cancelAnimationFrame(frame); observer.disconnect();
      character?.removeEventListener("pointermove", lookAtPointer);
      document.removeEventListener("visibilitychange", resume);
      renderer.domElement.removeEventListener("webglcontextlost", contextLost);
      mixer?.stopAllAction();
      if (model) { mixer?.uncacheRoot(model); disposeModel(model); }
      character?.style.removeProperty("--koala-step");
      renderer.dispose(); renderer.domElement.remove();
    };
  }, []);

  return (
    <span className="koala-3d-stage" data-koala-version="P4" data-model-status={status} aria-hidden="true">
      <span ref={mountRef} className="koala-3d-mount" hidden={status === "failed"} />
      {status !== "ready" && <img src={fallbackImage} alt="" className="koala-3d-loading" draggable={false} />}
      {status === "failed" && <span className="koala-model-error">3D chưa tải</span>}
    </span>
  );
}
