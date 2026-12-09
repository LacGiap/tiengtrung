import { useEffect, useRef } from "react";
import * as THREE from "three";
import { FBXLoader } from "three/examples/jsm/loaders/FBXLoader.js";

export type KenneySkinName =
  | "skaterFemaleA"
  | "skaterMaleA"
  | "cyborgFemaleA"
  | "criminalMaleA";

export type Customer3DMood = "neutral" | "happy" | "angry";

type Props = {
  skin: KenneySkinName;
  mood: Customer3DMood;
};

/**
 * Renders the Kenney 3D Animated Character (characterMedium.fbx + idle/jump.fbx)
 * zoomed in behind the milk tea counter, with lively idle motion and happy/angry reactions.
 */
export default function KenneyCustomer3D({ skin, mood }: Props) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const moodRef = useRef<Customer3DMood>(mood);
  const skinApplyRef = useRef<((skinName: KenneySkinName) => void) | null>(null);
  const playActionRef = useRef<((name: "idle" | "jump") => void) | null>(null);

  moodRef.current = mood;

  useEffect(() => {
    skinApplyRef.current?.(skin);
  }, [skin]);

  useEffect(() => {
    if (mood === "happy") {
      playActionRef.current?.("jump");
    } else {
      playActionRef.current?.("idle");
    }
  }, [mood]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    let disposed = false;
    let rafId = 0;

    const width = host.clientWidth || 320;
    const height = host.clientHeight || 250;

    const scene = new THREE.Scene();
    // Zoomed-in portrait framing for behind-the-counter POV (head + shoulders + torso)
    const camera = new THREE.PerspectiveCamera(32, width / height, 0.1, 1000);
    camera.position.set(0, 1.56, 1.82);
    camera.lookAt(0, 1.48, 0);

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, powerPreference: "low-power" });
    } catch {
      return;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    host.innerHTML = "";
    host.appendChild(renderer.domElement);

    // Bright, even warm shop lighting so textures look super clean
    const ambient = new THREE.AmbientLight(0xffffff, 1.15);
    scene.add(ambient);

    const hemi = new THREE.HemisphereLight(0xfffaf0, 0x8b5a2b, 0.9);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfff5e4, 1.1);
    keyLight.position.set(2.0, 4.0, 3.8);
    scene.add(keyLight);

    const texLoader = new THREE.TextureLoader();
    const fbxLoader = new FBXLoader();

    const loadedTextures = new Map<KenneySkinName, THREE.Texture>();
    const getTexture = (name: KenneySkinName) => {
      const existing = loadedTextures.get(name);
      if (existing) return existing;
      const tex = texLoader.load(`/models/customers/${name}.png`);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.needsUpdate = true;
      loadedTextures.set(name, tex);
      return tex;
    };

    let modelGroup: THREE.Group | null = null;
    let mixer: THREE.AnimationMixer | null = null;
    const actions: Partial<Record<"idle" | "jump", THREE.AnimationAction>> = {};
    let activeAction: THREE.AnimationAction | null = null;

    const switchAction = (name: "idle" | "jump") => {
      const next = actions[name];
      if (!next || next === activeAction) return;
      next.reset().setEffectiveTimeScale(1).setEffectiveWeight(1).play();
      if (activeAction) {
        activeAction.crossFadeTo(next, 0.2, false);
      }
      activeAction = next;
    };
    playActionRef.current = switchAction;

    const applySkinToModel = (skinName: KenneySkinName) => {
      if (!modelGroup) return;
      const tex = getTexture(skinName);
      modelGroup.traverse((child) => {
        if ((child as THREE.Mesh).isMesh) {
          const mesh = child as THREE.Mesh;
          mesh.material = new THREE.MeshStandardMaterial({
            map: tex,
            roughness: 0.7,
            metalness: 0.05,
            side: THREE.DoubleSide,
          });
        }
      });
    };

    skinApplyRef.current = applySkinToModel;

    fbxLoader.load(
      "/models/customers/characterMedium.fbx",
      (fbx) => {
        if (disposed) return;

        // Normalize height to 2.15 units, feet at y = 0, centered on X/Z
        const box = new THREE.Box3().setFromObject(fbx);
        const size = new THREE.Vector3();
        box.getSize(size);
        const scale = size.y > 0.001 ? 2.15 / size.y : 0.01;
        fbx.scale.setScalar(scale);

        const scaledBox = new THREE.Box3().setFromObject(fbx);
        const center = new THREE.Vector3();
        scaledBox.getCenter(center);
        fbx.position.x -= center.x;
        fbx.position.z -= center.z;
        fbx.position.y -= scaledBox.min.y;

        modelGroup = fbx;
        applySkinToModel(skin);
        scene.add(fbx);

        mixer = new THREE.AnimationMixer(fbx);

        // Load idle & jump animations
        fbxLoader.load("/models/customers/idle.fbx", (anim) => {
          if (disposed || !mixer || !anim.animations.length) return;
          actions.idle = mixer.clipAction(anim.animations[0]);
          if (moodRef.current !== "happy") {
            switchAction("idle");
          }
        });

        fbxLoader.load("/models/customers/jump.fbx", (anim) => {
          if (disposed || !mixer || !anim.animations.length) return;
          actions.jump = mixer.clipAction(anim.animations[0]);
          if (moodRef.current === "happy") {
            switchAction("jump");
          }
        });
      },
      undefined,
      () => {
        /* ignore load errors */
      }
    );

    const onResize = () => {
      if (!host || disposed) return;
      const w = host.clientWidth || 320;
      const h = host.clientHeight || 250;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    const ro = new ResizeObserver(onResize);
    ro.observe(host);

    const clock = new THREE.Clock();
    const animate = () => {
      if (disposed) return;
      rafId = window.requestAnimationFrame(animate);
      const dt = Math.min(clock.getDelta(), 0.05);
      if (mixer) mixer.update(dt);

      if (modelGroup) {
        if (moodRef.current === "angry") {
          modelGroup.rotation.y = Math.sin(clock.elapsedTime * 22) * 0.2;
        } else if (moodRef.current === "happy") {
          modelGroup.rotation.y = Math.sin(clock.elapsedTime * 5) * 0.12;
        } else {
          modelGroup.rotation.y = Math.sin(clock.elapsedTime * 1.4) * 0.08;
        }
      }

      renderer.render(scene, camera);
    };
    animate();

    return () => {
      disposed = true;
      window.cancelAnimationFrame(rafId);
      ro.disconnect();
      skinApplyRef.current = null;
      playActionRef.current = null;
      loadedTextures.forEach((t) => t.dispose());
      try {
        renderer.forceContextLoss();
      } catch {
        /* ignore */
      }
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, []);

  return (
    <div className={`mts-customer-3d mood-${mood}`}>
      {mood === "happy" && (
        <div className="mts-mood-badge is-happy">😊 Tuyệt vời! +Tiền boa</div>
      )}
      {mood === "angry" && (
        <div className="mts-mood-badge is-angry">😠 Không đúng rồi!</div>
      )}
      <div ref={hostRef} className="mts-3d-canvas-host" />
    </div>
  );
}
