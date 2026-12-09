import { useEffect, useRef, useState } from "react";
import {
  ACESFilmicToneMapping,
  AnimationMixer,
  Box3,
  BoxGeometry,
  CircleGeometry,
  ConeGeometry,
  CylinderGeometry,
  DirectionalLight,
  DoubleSide,
  Euler,
  Group,
  HemisphereLight,
  LoopOnce,
  MathUtils,
  Mesh,
  MeshStandardMaterial,
  PerspectiveCamera,
  Quaternion,
  RingGeometry,
  Scene,
  SkinnedMesh,
  SphereGeometry,
  SRGBColorSpace,
  Texture,
  TextureLoader,
  TorusGeometry,
  Vector3,
  WebGLRenderer,
} from "three";
import type { AnimationAction, Object3D } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import "./Koala3DCanvas.css";

export type KoalaMood =
  | "idle"
  | "greeting"
  | "thinking"
  | "helping"
  | "celebrating"
  | "sleeping"
  | "angry"
  | "love"
  | "ear_twitch"
  | "ticklish"
  | "dizzy"
  | "sad";

type Props = {
  talking: boolean;
  chatOpen: boolean;
  mood: KoalaMood;
  reducedMotion: boolean;
  fallbackImage: string;
  approach: boolean;
  greetingId: number;
  skinId?: string;
};

const MODEL_URL = `${import.meta.env.BASE_URL}models/koala/koala.glb?v=companion-2`;
const clips: Record<KoalaMood, string> = {
  idle: "Idle",
  greeting: "Wave",
  thinking: "Think",
  helping: "Help",
  celebrating: "Celebrate",
  sleeping: "Sleep",
  angry: "Walk",
  love: "Help",
  ear_twitch: "Wave",
  ticklish: "Walk",
  dizzy: "Walk",
  sad: "Idle",
};
const travelTime = 2.88;
const eyeFrameCount = 5;
const blinkDuration = 180;
const blinkInterval = () => 3000 + Math.random() * 1000;

function disposeModel(model: Object3D) {
  const textures = new Set<Texture>();
  model.traverse((node) => {
    if (!(node instanceof Mesh)) return;
    node.geometry.dispose();
    if (node instanceof SkinnedMesh) node.skeleton.dispose();
    for (const material of Array.isArray(node.material) ? node.material : [node.material]) {
      for (const value of Object.values(material)) {
        if (value instanceof Texture) textures.add(value);
      }
      material.dispose();
    }
  });
  for (const texture of textures) {
    texture.dispose();
    if (typeof ImageBitmap !== "undefined" && texture.image instanceof ImageBitmap) {
      texture.image.close();
    }
  }
}

function disposeGroup(group: Group) {
  group.traverse((child) => {
    if (child instanceof Mesh) {
      child.geometry.dispose();
      if (Array.isArray(child.material)) {
        child.material.forEach((m) => m.dispose());
      } else {
        child.material.dispose();
      }
    }
  });
}

/**
 * Builds complete 3D headwear (Head bone), 3D chest/collar details (Spine bone),
 * and 3D hand props (LowPaw bone) for all 12 Koala outfits so every outfit is
 * uniquely designed and moves naturally with the 3D Koala skeleton!
 */
function attach3DSkinProps(
  skinId: string,
  headBone: Object3D | undefined,
  spineBone: Object3D | undefined,
  pawBone: Object3D | undefined
): Group[] {
  const createdGroups: Group[] = [];
  if (!skinId || skinId === "default") return createdGroups;

  const headGroup = new Group();
  const spineGroup = new Group();
  const pawGroup = new Group();

  const mat = (color: number, metalness = 0.12, roughness = 0.52, opacity = 1) =>
    new MeshStandardMaterial({
      color,
      metalness,
      roughness,
      transparent: opacity < 1,
      opacity,
      side: DoubleSide,
    });

  // Helper: 3D Eyeglasses on Head bone (Koala faces -Z in local bone space)
  const addGlasses = (colorHex: number) => {
    const g = new Group();
    g.position.set(0, 0.205, -0.225);
    const rimMat = mat(colorHex, 0.65, 0.22);
    const leftRim = new Mesh(new TorusGeometry(0.068, 0.0095, 10, 28), rimMat);
    leftRim.position.set(-0.088, 0, 0);
    const rightRim = new Mesh(new TorusGeometry(0.068, 0.0095, 10, 28), rimMat);
    rightRim.position.set(0.088, 0, 0);
    const bridge = new Mesh(new CylinderGeometry(0.007, 0.007, 0.046, 8), rimMat);
    bridge.rotation.z = Math.PI / 2;
    g.add(leftRim, rightRim, bridge);
    headGroup.add(g);
  };

  if (skinId === "student") {
    // 1. Học trò chăm chỉ: Kính tròn + Huy hiệu trường trên ngực + Sách giáo trình HSK 1
    addGlasses(0x1e293b);
    const badge = new Mesh(new BoxGeometry(0.042, 0.048, 0.012), mat(0xfacc15, 0.6, 0.3));
    badge.position.set(0.075, 0.105, -0.205);
    spineGroup.add(badge);

    const book = new Group();
    book.position.set(0.03, -0.02, -0.06);
    book.rotation.set(0.3, -0.4, 0.2);
    const cover = new Mesh(new BoxGeometry(0.115, 0.145, 0.03), mat(0x2563eb, 0.15, 0.45));
    const pages = new Mesh(new BoxGeometry(0.102, 0.136, 0.024), mat(0xffffff, 0, 0.8));
    pages.position.x = 0.006;
    book.add(cover, pages);
    pawGroup.add(book);
  } else if (skinId === "graduate") {
    // 2. Tân cử nhân: Mũ cử nhân vuông đen + Tua rua vàng + Cổ áo cử nhân vàng + Bằng tốt nghiệp cuộn tròn
    const cap = new Group();
    cap.position.set(0, 0.425, -0.04);
    cap.rotation.x = -0.08;
    const skull = new Mesh(new CylinderGeometry(0.13, 0.145, 0.07, 24), mat(0x18181b, 0.1, 0.7));
    const board = new Mesh(new BoxGeometry(0.37, 0.018, 0.37), mat(0x18181b, 0.15, 0.55));
    board.position.y = 0.042;
    const button = new Mesh(new CylinderGeometry(0.02, 0.02, 0.016, 12), mat(0xfacc15, 0.7, 0.25));
    button.position.y = 0.052;
    const tassel = new Mesh(new CylinderGeometry(0.008, 0.016, 0.16, 10), mat(0xfacc15, 0.6, 0.3));
    tassel.position.set(0.155, -0.02, -0.06);
    tassel.rotation.z = -0.25;
    cap.add(skull, board, button, tassel);
    headGroup.add(cap);

    // Golden graduation stole V-band on chest
    const stoleL = new Mesh(new BoxGeometry(0.032, 0.16, 0.014), mat(0xfacc15, 0.5, 0.3));
    stoleL.position.set(-0.045, 0.09, -0.205);
    stoleL.rotation.z = 0.22;
    const stoleR = new Mesh(new BoxGeometry(0.032, 0.16, 0.014), mat(0xfacc15, 0.5, 0.3));
    stoleR.position.set(0.045, 0.09, -0.205);
    stoleR.rotation.z = -0.22;
    spineGroup.add(stoleL, stoleR);

    const scroll = new Group();
    scroll.position.set(0.02, -0.02, -0.065);
    scroll.rotation.set(0.4, 0.2, 0.6);
    const paper = new Mesh(new CylinderGeometry(0.025, 0.025, 0.165, 18), mat(0xfef9c3, 0, 0.55));
    const ribbon = new Mesh(new CylinderGeometry(0.028, 0.028, 0.03, 18), mat(0xdc2626, 0.15, 0.4));
    scroll.add(paper, ribbon);
    pawGroup.add(scroll);
  } else if (skinId === "hoodie") {
    // 3. Hoodie đường phố: Tai nghe chụp tai tím + Dây rút hoodie trắng + Ly trà sữa trân châu
    const hp = new Group();
    hp.position.set(0, 0.24, -0.05);
    const band = new Mesh(
      new TorusGeometry(0.245, 0.02, 12, 32, Math.PI),
      mat(0x6d28d9, 0.35, 0.38)
    );
    const cupMat = mat(0x4c1d95, 0.45, 0.32);
    const leftCup = new Mesh(new CylinderGeometry(0.068, 0.068, 0.048, 20), cupMat);
    leftCup.rotation.z = Math.PI / 2;
    leftCup.position.set(-0.242, 0.01, -0.02);
    const rightCup = new Mesh(new CylinderGeometry(0.068, 0.068, 0.048, 20), cupMat);
    rightCup.rotation.z = Math.PI / 2;
    rightCup.position.set(0.242, 0.01, -0.02);
    hp.add(band, leftCup, rightCup);
    headGroup.add(hp);

    // White hoodie drawstrings on chest
    const strL = new Mesh(new CylinderGeometry(0.007, 0.007, 0.1, 8), mat(0xffffff, 0, 0.7));
    strL.position.set(-0.038, 0.12, -0.21);
    const strR = new Mesh(new CylinderGeometry(0.007, 0.007, 0.1, 8), mat(0xffffff, 0, 0.7));
    strR.position.set(0.038, 0.12, -0.21);
    spineGroup.add(strL, strR);

    const boba = new Group();
    boba.position.set(0.03, -0.01, -0.07);
    const cup = new Mesh(new CylinderGeometry(0.045, 0.033, 0.115, 18), mat(0xfde68a, 0.05, 0.35));
    const lid = new Mesh(new CylinderGeometry(0.048, 0.048, 0.016, 18), mat(0xffffff, 0.1, 0.3));
    lid.position.y = 0.06;
    const straw = new Mesh(new CylinderGeometry(0.009, 0.009, 0.095, 10), mat(0x78350f, 0.1, 0.5));
    straw.position.set(0.01, 0.082, 0);
    straw.rotation.z = -0.18;
    boba.add(cup, lid, straw);
    pawGroup.add(boba);
  } else if (skinId === "chef") {
    // 4. Đầu bếp mì: Mũ bếp trưởng phồng trắng cao + Khăn cổ đỏ thắt nút + Muôi múc mì inox
    const hat = new Group();
    hat.position.set(0, 0.43, -0.03);
    const band = new Mesh(new CylinderGeometry(0.145, 0.15, 0.085, 24), mat(0xffffff, 0, 0.65));
    const puff = new Mesh(new SphereGeometry(0.18, 24, 18), mat(0xffffff, 0, 0.7));
    puff.position.y = 0.095;
    puff.scale.set(1.08, 0.86, 1.08);
    hat.add(band, puff);
    headGroup.add(hat);

    // Red chef cravat knot on chest
    const cravat = new Mesh(new ConeGeometry(0.045, 0.09, 12), mat(0xdc2626, 0.1, 0.45));
    cravat.position.set(0, 0.135, -0.215);
    cravat.rotation.x = Math.PI;
    spineGroup.add(cravat);

    const ladle = new Group();
    ladle.position.set(0.03, 0.02, -0.07);
    ladle.rotation.set(0.2, 0, -0.25);
    const handle = new Mesh(new CylinderGeometry(0.008, 0.008, 0.185, 10), mat(0xe2e8f0, 0.85, 0.18));
    const bowl = new Mesh(new SphereGeometry(0.038, 16, 12), mat(0x94a3b8, 0.85, 0.22));
    bowl.position.set(0, 0.092, -0.02);
    ladle.add(handle, bowl);
    pawGroup.add(ladle);
  } else if (skinId === "boss") {
    // 5. Sếp nhí: Kính gọng vàng + Nơ đỏ tổng tài + Ve áo vest đen + Ly cà phê
    addGlasses(0xf59e0b);
    const bow = new Group();
    bow.position.set(0, 0.155, -0.215);
    const knot = new Mesh(new SphereGeometry(0.02, 12, 12), mat(0xdc2626, 0.15, 0.35));
    const leftWing = new Mesh(new ConeGeometry(0.034, 0.058, 12), mat(0xdc2626, 0.15, 0.35));
    leftWing.rotation.z = -Math.PI / 2;
    leftWing.position.x = -0.03;
    const rightWing = new Mesh(new ConeGeometry(0.034, 0.058, 12), mat(0xdc2626, 0.15, 0.35));
    rightWing.rotation.z = Math.PI / 2;
    rightWing.position.x = 0.03;
    bow.add(knot, leftWing, rightWing);
    spineGroup.add(bow);

    const coffee = new Group();
    coffee.position.set(0.03, -0.01, -0.07);
    const cup = new Mesh(new CylinderGeometry(0.042, 0.031, 0.105, 18), mat(0x451a03, 0.1, 0.6));
    const sleeve = new Mesh(new CylinderGeometry(0.043, 0.036, 0.048, 18), mat(0xd97706, 0, 0.75));
    const lid = new Mesh(new CylinderGeometry(0.045, 0.045, 0.016, 18), mat(0xffffff, 0.1, 0.4));
    lid.position.y = 0.056;
    coffee.add(cup, sleeve, lid);
    pawGroup.add(coffee);
  } else if (skinId === "hanfu") {
    // 6. Hán phục: Mũ phát quan vàng ngọc đỏ + Đai ngọc bội giữa ngực + Quạt xếp cổ phong
    const crown = new Group();
    crown.position.set(0, 0.435, -0.03);
    const base = new Mesh(new CylinderGeometry(0.078, 0.09, 0.08, 20), mat(0xf59e0b, 0.8, 0.22));
    const jade = new Mesh(new SphereGeometry(0.028, 14, 14), mat(0xdc2626, 0.35, 0.18));
    jade.position.set(0, 0.01, -0.082);
    const pin = new Mesh(new CylinderGeometry(0.009, 0.009, 0.24, 10), mat(0xfef08a, 0.85, 0.18));
    pin.rotation.z = Math.PI / 2;
    pin.position.y = 0.016;
    crown.add(base, jade, pin);
    headGroup.add(crown);

    // Golden Hanfu waist belt buckle on Spine
    const belt = new Mesh(new BoxGeometry(0.22, 0.038, 0.02), mat(0xf59e0b, 0.75, 0.25));
    belt.position.set(0, 0.035, -0.205);
    spineGroup.add(belt);

    const fan = new Group();
    fan.position.set(0.02, 0.01, -0.075);
    fan.rotation.set(0.15, -0.2, 0.25);
    const blade = new Mesh(
      new CircleGeometry(0.12, 24, 0.15 * Math.PI, 0.7 * Math.PI),
      mat(0xfef08a, 0.25, 0.35)
    );
    const trim = new Mesh(
      new RingGeometry(0.102, 0.121, 24, 1, 0.15 * Math.PI, 0.7 * Math.PI),
      mat(0xdc2626, 0.25, 0.35)
    );
    trim.position.z = 0.002;
    fan.add(blade, trim);
    pawGroup.add(fan);
  } else if (skinId === "qipao") {
    // 7. Sườn xám hoa: Trâm hoa đào hồng + Hàng cúc ngọc chéo ngực + Quạt tròn cung đình
    const flower = new Group();
    flower.position.set(0.17, 0.36, -0.14);
    const center = new Mesh(new SphereGeometry(0.024, 12, 12), mat(0xfacc15, 0.3, 0.4));
    for (let i = 0; i < 5; i++) {
      const a = (i * Math.PI * 2) / 5;
      const petal = new Mesh(new SphereGeometry(0.028, 12, 12), mat(0xf472b6, 0.1, 0.5));
      petal.position.set(Math.cos(a) * 0.034, Math.sin(a) * 0.034, 0);
      flower.add(petal);
    }
    flower.add(center);
    headGroup.add(flower);

    // 3 pearl Qipao knots across chest
    [-0.04, 0.0, 0.04].forEach((xOff, i) => {
      const pearl = new Mesh(new SphereGeometry(0.013, 10, 10), mat(0xfef08a, 0.7, 0.2));
      pearl.position.set(xOff, 0.145 - i * 0.025, -0.212);
      spineGroup.add(pearl);
    });

    const fan = new Group();
    fan.position.set(0.03, 0.01, -0.075);
    const disc = new Mesh(new CylinderGeometry(0.082, 0.082, 0.01, 24), mat(0xfbcfe8, 0.1, 0.4));
    disc.rotation.x = Math.PI / 2;
    const rim = new Mesh(new TorusGeometry(0.082, 0.008, 10, 28), mat(0xd97706, 0.65, 0.28));
    const stick = new Mesh(new CylinderGeometry(0.008, 0.008, 0.105, 10), mat(0x78350f, 0.2, 0.5));
    stick.position.y = -0.11;
    fan.add(disc, rim, stick);
    pawGroup.add(fan);
  } else if (skinId === "panda") {
    // 8. Gấu trúc tròn: Mũ trùm Gấu Trúc tai đen + Huy hiệu lá trúc ngực + Cành trúc xanh
    const panda = new Group();
    const hoodCap = new Mesh(
      new SphereGeometry(0.24, 24, 18, 0, Math.PI * 2, 0, Math.PI * 0.55),
      mat(0xffffff, 0, 0.75)
    );
    hoodCap.position.set(0, 0.26, -0.02);
    const leftEar = new Mesh(new SphereGeometry(0.088, 16, 16), mat(0x18181b, 0, 0.85));
    leftEar.position.set(-0.185, 0.435, -0.04);
    const rightEar = new Mesh(new SphereGeometry(0.088, 16, 16), mat(0x18181b, 0, 0.85));
    rightEar.position.set(0.185, 0.435, -0.04);
    panda.add(hoodCap, leftEar, rightEar);
    headGroup.add(panda);

    const bamboo = new Group();
    bamboo.position.set(0.03, 0.02, -0.07);
    bamboo.rotation.z = 0.22;
    const stalk = new Mesh(new CylinderGeometry(0.016, 0.016, 0.25, 12), mat(0x16a34a, 0.1, 0.45));
    const leaf1 = new Mesh(new ConeGeometry(0.024, 0.075, 8), mat(0x22c55e, 0.1, 0.45));
    leaf1.position.set(0.026, 0.06, 0);
    leaf1.rotation.z = -0.8;
    const leaf2 = new Mesh(new ConeGeometry(0.022, 0.068, 8), mat(0x4ade80, 0.1, 0.45));
    leaf2.position.set(-0.024, 0.02, 0);
    leaf2.rotation.z = 0.8;
    bamboo.add(stalk, leaf1, leaf2);
    pawGroup.add(bamboo);
  } else if (skinId === "tet") {
    // 9. Tết sum vầy: Mũ Đường trang đỏ chóp vàng + Khuy đồng tiền vàng trước ngực + Phong bao lì xì đỏ
    const cap = new Group();
    cap.position.set(0, 0.41, -0.03);
    const dome = new Mesh(
      new SphereGeometry(0.168, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.55),
      mat(0xdc2626, 0.15, 0.48)
    );
    const rim = new Mesh(new CylinderGeometry(0.17, 0.17, 0.038, 24), mat(0xf59e0b, 0.65, 0.28));
    const knot = new Mesh(new SphereGeometry(0.028, 14, 14), mat(0xfacc15, 0.75, 0.22));
    knot.position.y = 0.168;
    cap.add(dome, rim, knot);
    headGroup.add(cap);

    // 3 golden Tang buttons down chest center
    [0.14, 0.09, 0.04].forEach((yOff) => {
      const btn = new Mesh(new SphereGeometry(0.015, 12, 12), mat(0xfacc15, 0.8, 0.2));
      btn.position.set(0, yOff, -0.215);
      spineGroup.add(btn);
    });

    const hb = new Group();
    hb.position.set(0.02, -0.01, -0.07);
    hb.rotation.set(0.15, -0.25, 0.18);
    const env = new Mesh(new BoxGeometry(0.092, 0.13, 0.016), mat(0xdc2626, 0.15, 0.38));
    const seal = new Mesh(new CylinderGeometry(0.024, 0.024, 0.018, 16), mat(0xfacc15, 0.75, 0.22));
    seal.rotation.x = Math.PI / 2;
    hb.add(env, seal);
    pawGroup.add(hb);
  } else if (skinId === "wizard") {
    // 10. Phù thủy chữ Hán: Mũ chóp phù thủy tím đai vàng + Khuy ngôi sao vàng ở cổ + Đũa phép phát sáng
    const hat = new Group();
    hat.position.set(0, 0.41, -0.03);
    hat.rotation.x = -0.1;
    const brim = new Mesh(new CylinderGeometry(0.285, 0.285, 0.015, 28), mat(0x6d28d9, 0.2, 0.48));
    const cone = new Mesh(new ConeGeometry(0.155, 0.33, 24), mat(0x7c3aed, 0.2, 0.48));
    cone.position.y = 0.165;
    const ribbon = new Mesh(new CylinderGeometry(0.148, 0.155, 0.034, 24), mat(0xfacc15, 0.7, 0.25));
    ribbon.position.y = 0.02;
    hat.add(brim, cone, ribbon);
    headGroup.add(hat);

    const clasp = new Mesh(new SphereGeometry(0.024, 12, 12), mat(0xfde047, 0.85, 0.18));
    clasp.position.set(0, 0.15, -0.215);
    spineGroup.add(clasp);

    const wand = new Group();
    wand.position.set(0.03, 0.04, -0.07);
    wand.rotation.z = 0.25;
    const rod = new Mesh(new CylinderGeometry(0.009, 0.011, 0.23, 10), mat(0x4c1d95, 0.3, 0.4));
    const star = new Mesh(new SphereGeometry(0.036, 14, 14), mat(0xfde047, 0.85, 0.12));
    star.position.y = 0.125;
    wand.add(rod, star);
    pawGroup.add(wand);
  } else if (skinId === "astronaut") {
    // 11. Phi hành gia: Mũ kính vòm không gian trong suốt + Hộp điều khiển trước ngực + Hành tinh Sao Thổ
    const helmet = new Group();
    helmet.position.set(0, 0.21, -0.08);
    const dome = new Mesh(new SphereGeometry(0.325, 28, 22), mat(0x38bdf8, 0.2, 0.08, 0.28));
    const ring = new Mesh(new TorusGeometry(0.22, 0.024, 12, 28), mat(0xf97316, 0.45, 0.32));
    ring.rotation.x = Math.PI / 2;
    ring.position.y = -0.19;
    helmet.add(dome, ring);
    headGroup.add(helmet);

    // 3D Astronaut chest control module on Spine
    const pack = new Mesh(new BoxGeometry(0.11, 0.075, 0.025), mat(0xf8fafc, 0.3, 0.35));
    pack.position.set(0, 0.095, -0.212);
    const btnBlue = new Mesh(new SphereGeometry(0.012, 10, 10), mat(0x0284c7, 0.5, 0.2));
    btnBlue.position.set(-0.025, 0.095, -0.225);
    const btnOrange = new Mesh(new SphereGeometry(0.012, 10, 10), mat(0xf97316, 0.5, 0.2));
    btnOrange.position.set(0.025, 0.095, -0.225);
    spineGroup.add(pack, btnBlue, btnOrange);

    const planet = new Group();
    planet.position.set(0.04, 0.0, -0.08);
    const globe = new Mesh(new SphereGeometry(0.046, 18, 18), mat(0xf59e0b, 0.45, 0.32));
    const pRing = new Mesh(new TorusGeometry(0.078, 0.009, 8, 24), mat(0xfde047, 0.6, 0.28));
    pRing.rotation.x = 1.1;
    planet.add(globe, pRing);
    pawGroup.add(planet);
  } else if (skinId === "champion") {
    // 12. Vương miện Top 1: Vòng nguyệt quế vàng + Huy chương vàng trước ngực + Cúp vô địch
    const laurel = new Group();
    laurel.position.set(0, 0.365, -0.05);
    laurel.rotation.x = 0.14;
    const circlet = new Mesh(new TorusGeometry(0.212, 0.02, 12, 28), mat(0xfacc15, 0.85, 0.18));
    circlet.rotation.x = Math.PI / 2;
    laurel.add(circlet);
    headGroup.add(laurel);

    const medal = new Group();
    medal.position.set(0, 0.105, -0.22);
    const coin = new Mesh(new CylinderGeometry(0.046, 0.046, 0.014, 22), mat(0xfacc15, 0.88, 0.16));
    coin.rotation.x = Math.PI / 2;
    medal.add(coin);
    spineGroup.add(medal);

    const trophy = new Group();
    trophy.position.set(0.03, 0.0, -0.075);
    const base = new Mesh(new CylinderGeometry(0.034, 0.04, 0.026, 16), mat(0x78350f, 0.3, 0.5));
    const stem = new Mesh(new CylinderGeometry(0.013, 0.019, 0.052, 14), mat(0xfacc15, 0.88, 0.18));
    stem.position.y = 0.032;
    const cup = new Mesh(new CylinderGeometry(0.048, 0.028, 0.068, 18), mat(0xfacc15, 0.88, 0.18));
    cup.position.y = 0.082;
    trophy.add(base, stem, cup);
    pawGroup.add(trophy);
  }

  if (headBone && headGroup.children.length > 0) {
    headBone.add(headGroup);
    createdGroups.push(headGroup);
  }
  if (spineBone && spineGroup.children.length > 0) {
    spineBone.add(spineGroup);
    createdGroups.push(spineGroup);
  }
  if (pawBone && pawGroup.children.length > 0) {
    pawBone.add(pawGroup);
    createdGroups.push(pawGroup);
  }
  return createdGroups;
}

export default function Koala3DCanvas({
  mood,
  reducedMotion,
  fallbackImage,
  approach,
  talking,
  chatOpen,
  greetingId,
  skinId = "default",
}: Props) {
  const mountRef = useRef<HTMLSpanElement>(null);
  const state = useRef({ mood, reducedMotion, approach, talking, chatOpen, greetingId });
  const skinIdRef = useRef<string>(skinId || "default");
  const applySkinRef = useRef<((nextSkinId: string) => void) | null>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "failed">("loading");

  skinIdRef.current = skinId || "default";

  useEffect(() => {
    state.current = { mood, reducedMotion, approach, talking, chatOpen, greetingId };
  }, [mood, reducedMotion, approach, talking, chatOpen, greetingId]);

  useEffect(() => {
    const nextSkin = skinId || "default";
    skinIdRef.current = nextSkin;
    applySkinRef.current?.(nextSkin);
  }, [skinId]);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;
    const host = mount;
    const character = mount.closest<HTMLElement>(".koala-character");
    let renderer: WebGLRenderer;
    try {
      renderer = new WebGLRenderer({ alpha: true, antialias: true, powerPreference: "low-power" });
    } catch {
      setStatus("failed");
      return;
    }

    let alive = true,
      frame = 0,
      lastTime = 0,
      progress = 0,
      moodTime = 0;
    let frozen = false,
      unavailable = false;
    let seenGreeting = state.current.greetingId;
    let lastMood: KoalaMood | undefined;
    let model: Object3D | undefined,
      mixer: AnimationMixer | undefined;
    let active: AnimationAction | undefined;
    const mouths: number[][] = [];
    const eyes = new Map<string, Texture>();
    let nextBlink = 0,
      blinkStart = 0,
      winkEye = "";
    const actions = new Map<string, AnimationAction>();
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    let head: Object3D | undefined;
    let spine: Object3D | undefined;
    let lowPaw: Object3D | undefined;
    let raisedEar: Object3D | undefined;
    let lowEar: Object3D | undefined;
    let raisedThigh: Object3D | undefined;
    let lowThigh: Object3D | undefined;
    let raisedKnee: Object3D | undefined;
    let lowKnee: Object3D | undefined;
    let bodyMaterial: MeshStandardMaterial | undefined;
    let defaultBodyTexture: Texture | null = null;
    const loadedSkinTextures = new Map<string, Texture>();
    let attachedPropGroups: Group[] = [];
    const texLoader = new TextureLoader();

    const baseHead = new Quaternion(),
      baseRaisedEar = new Quaternion(),
      baseLowEar = new Quaternion(),
      baseRaisedThigh = new Quaternion(),
      baseLowThigh = new Quaternion(),
      baseRaisedKnee = new Quaternion(),
      baseLowKnee = new Quaternion(),
      earRot = new Quaternion(),
      earEuler = new Euler(),
      legRot = new Quaternion(),
      legEuler = new Euler(),
      glance = new Quaternion(),
      attention = new Quaternion(),
      angles = new Euler();
    let nextLook = 0,
      lookYaw = 0,
      lookPitch = 0,
      lookRoll = 0,
      gestureRate = 1;
    let syllableTime = 0,
      mouthTarget = 0,
      mouthOpen = 0;

    const scene = new Scene(),
      facing = new Group(),
      fit = new Group();
    scene.add(facing);
    facing.add(fit);
    facing.rotation.y = Math.PI;
    scene.add(new HemisphereLight(0xfffaf5, 0xc0b8c5, 2.3));
    const key = new DirectionalLight(0xfff6ec, 2.1);
    key.position.set(-3, 5, 6);
    scene.add(key);
    const camera = new PerspectiveCamera(32, 1, 0.1, 30);
    camera.position.set(0, 1.4, 5.9);
    camera.lookAt(0, 1.4, 0);

    function applySkinTo3DKoala(targetSkinId: string) {
      if (!alive || !model) return;
      const cleanSkin = targetSkinId || "default";

      // 1. Remove previous 3D bone props immediately
      for (const grp of attachedPropGroups) {
        grp.removeFromParent();
        disposeGroup(grp);
      }
      attachedPropGroups = [];

      // 2. Attach new 3D bone props (or none if "default")
      if (cleanSkin !== "default") {
        attachedPropGroups = attach3DSkinProps(cleanSkin, head, spine, lowPaw);
      }

      // 3. Swap 3D body UV texture (or restore original default texture)
      if (bodyMaterial && defaultBodyTexture) {
        if (cleanSkin === "default") {
          bodyMaterial.map = defaultBodyTexture;
          bodyMaterial.needsUpdate = true;
          renderer.render(scene, camera);
        } else {
          const cached = loadedSkinTextures.get(cleanSkin);
          if (cached) {
            bodyMaterial.map = cached;
            bodyMaterial.needsUpdate = true;
            renderer.render(scene, camera);
          } else {
            texLoader.load(
              `${import.meta.env.BASE_URL}models/koala/skins/${cleanSkin}.jpg`,
              (tex) => {
                if (!alive || !bodyMaterial) {
                  tex.dispose();
                  return;
                }
                tex.flipY = false;
                tex.colorSpace = SRGBColorSpace;
                tex.needsUpdate = true;
                loadedSkinTextures.set(cleanSkin, tex);
                // Only apply if user hasn't switched to another skin in the meantime
                if (skinIdRef.current === cleanSkin) {
                  bodyMaterial.map = tex;
                  bodyMaterial.needsUpdate = true;
                  renderer.render(scene, camera);
                }
              },
              undefined,
              () => {
                // On texture load error, fall back cleanly to defaultBodyTexture
                if (alive && bodyMaterial && defaultBodyTexture) {
                  bodyMaterial.map = defaultBodyTexture;
                  bodyMaterial.needsUpdate = true;
                }
              }
            );
          }
        }
      }
    }

    applySkinRef.current = applySkinTo3DKoala;

    function lookAtPointer(event: PointerEvent) {
      if (event.pointerType !== "mouse") return;
      const box = host.getBoundingClientRect();
      lookYaw = MathUtils.clamp((event.clientX - box.left) / box.width - 0.5, -0.5, 0.5) * 0.4;
      lookPitch = MathUtils.clamp((event.clientY - box.top) / box.height - 0.5, -0.5, 0.5) * 0.21;
      nextLook = performance.now() + 1300;
    }
    character?.addEventListener("pointermove", lookAtPointer);
    renderer.setPixelRatio(MathUtils.clamp(window.devicePixelRatio || 1, 1.5, 2));
    renderer.setClearAlpha(0);
    renderer.toneMapping = ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.07;
    renderer.domElement.className = "koala-3d-webgl";
    mount.appendChild(renderer.domElement);

    function resize() {
      if (!mount) return;
      const w = Math.max(1, mount.clientWidth),
        h = Math.max(1, mount.clientHeight);
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.render(scene, camera);
    }
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(mount);
    function animateEyes(
      now: number,
      still: boolean,
      sleeping: boolean,
      joyful: boolean,
      angry: boolean,
      currentMood: KoalaMood
    ) {
      if (currentMood === "dizzy" && !still) {
        // Alternating dizzy eyes out of phase
        const fL = Math.round((0.5 + 0.5 * Math.sin(now * 0.018)) * (eyeFrameCount - 1));
        const fR = Math.round((0.5 + 0.5 * Math.cos(now * 0.018)) * (eyeFrameCount - 1));
        const leftMap = eyes.get("EyeLeft");
        const rightMap = eyes.get("EyeRight");
        if (leftMap) leftMap.offset.y = fL / eyeFrameCount;
        if (rightMap) rightMap.offset.y = fR / eyeFrameCount;
        return;
      }

      if (currentMood === "ear_twitch" && !still) {
        // Playful wink on one eye!
        const leftMap = eyes.get("EyeLeft");
        const rightMap = eyes.get("EyeRight");
        if (leftMap) leftMap.offset.y = (eyeFrameCount - 1) / eyeFrameCount;
        if (rightMap) rightMap.offset.y = 0;
        return;
      }

      if (currentMood === "sad" && !still) {
        const frame = Math.round(0.65 * (eyeFrameCount - 1));
        for (const [, map] of eyes) map.offset.y = frame / eyeFrameCount;
        return;
      }

      let closure = 0;
      if (still || sleeping || joyful || currentMood === "love" || currentMood === "ticklish") {
        closure =
          (sleeping || joyful || currentMood === "love" || currentMood === "ticklish") && !still
            ? 1
            : 0;
        nextBlink = 0;
        blinkStart = 0;
        winkEye = "";
      } else if (angry) {
        closure = 0.55;
        nextBlink = 0;
        blinkStart = 0;
        winkEye = "";
      } else {
        if (!nextBlink) nextBlink = now + blinkInterval();
        if (now >= nextBlink) {
          blinkStart = now;
          nextBlink = now + blinkInterval();
          winkEye = Math.random() < 0.25 ? (Math.random() < 0.5 ? "EyeLeft" : "EyeRight") : "";
        }
        if (blinkStart) {
          const phase = (now - blinkStart) / blinkDuration;
          closure = MathUtils.clamp(Math.min(phase / 0.35, (1 - phase) / 0.55), 0, 1);
        }
      }
      const frame = Math.round(closure * (eyeFrameCount - 1));
      for (const [side, map] of eyes) {
        map.offset.y = !winkEye || side === winkEye ? frame / eyeFrameCount : 0;
      }
    }
    function animate(now: number) {
      if (!alive || unavailable || !mixer || document.hidden) return;
      frame = requestAnimationFrame(animate);
      const dt = lastTime ? Math.min((now - lastTime) / 1000, 0.07) : 0;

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
        moodTime = 0;
        lastMood = current.mood;
        gestureRate = MathUtils.randFloat(0.88, 1.09);
      } else moodTime += dt;
      const target = current.approach ? 1 : 0;
      const direction = Math.sign(target - progress);
      const walking = !still && direction !== 0;
      if (walking) moodTime = 0;
      const gesture = clips[current.mood] || "Idle";
      const gestureAction = actions.get(gesture) || actions.get("Idle");
      if (!gestureAction) return;
      const duration = gestureAction.getClip().duration / gestureRate;
      const continuousMood =
        gesture === "Sleep" ||
        gesture === "Idle" ||
        gesture === "Walk" ||
        current.mood === "angry" ||
        current.mood === "ticklish" ||
        current.mood === "dizzy";
      const settled = !continuousMood && moodTime >= duration;
      const name = still ? "Idle" : walking ? "Walk" : settled ? "Idle" : gesture;
      host.dataset.clip = still ? "Paused" : name;
      const next = actions.get(name) || gestureAction;
      if (next !== active) {
        next.reset().setEffectiveTimeScale(1).setEffectiveWeight(1).play();
        if (active) {
          if (still) active.stop();
          else next.crossFadeFrom(active, 0.23, false);
        }
        active = next;
      }
      if (head) head.quaternion.copy(baseHead);
      if (raisedEar) raisedEar.quaternion.copy(baseRaisedEar);
      if (lowEar) lowEar.quaternion.copy(baseLowEar);
      if (raisedThigh) raisedThigh.quaternion.copy(baseRaisedThigh);
      if (lowThigh) lowThigh.quaternion.copy(baseLowThigh);
      if (raisedKnee) raisedKnee.quaternion.copy(baseRaisedKnee);
      if (lowKnee) lowKnee.quaternion.copy(baseLowKnee);
      if (still) {
        progress = 0;
        facing.rotation.y = Math.PI;
        mixer.stopAllAction();
        next.reset().play();
        mixer.update(0);
      } else {
        const pace = 0.58 + 0.42 * MathUtils.smoothstep(Math.min(progress, 1 - progress), 0, 0.18);
        const speedMult =
          current.mood === "angry"
            ? 2.2
            : current.mood === "ticklish"
            ? 2.0
            : current.mood === "dizzy"
            ? 1.5
            : walking
            ? pace
            : gestureRate;
        next.setEffectiveTimeScale(speedMult);
        progress += direction * Math.min(Math.abs(target - progress), (dt * pace) / travelTime);
        const yaw = Math.PI + (walking ? -0.39 * direction : 0);
        facing.rotation.y = MathUtils.damp(facing.rotation.y, yaw, 8, dt);
        mixer.update(dt);
      }
      if (head) {
        baseHead.copy(head.quaternion);
        if (current.mood === "angry" && !still) {
          lookYaw = Math.sin(now * 0.022) * 0.28;
          lookPitch = 0.14;
          lookRoll = Math.cos(now * 0.018) * 0.12;
        } else if (current.mood === "dizzy" && !still) {
          lookYaw = Math.sin(now * 0.017) * 0.34;
          lookPitch = Math.cos(now * 0.017) * 0.22;
          lookRoll = Math.sin(now * 0.024) * 0.26;
        } else if (current.mood === "love" && !still) {
          lookYaw = Math.sin(now * 0.008) * 0.12;
          lookPitch = -0.09 + Math.sin(now * 0.01) * 0.05;
          lookRoll = Math.sin(now * 0.009) * 0.18;
        } else if (current.mood === "ear_twitch" && !still) {
          lookYaw = 0.12;
          lookPitch = -0.06;
          lookRoll = 0.22 * Math.sin(now * 0.018);
        } else if (current.mood === "ticklish" && !still) {
          lookYaw = Math.sin(now * 0.032) * 0.22;
          lookPitch = -0.08 + Math.abs(Math.sin(now * 0.03)) * 0.12;
          lookRoll = Math.cos(now * 0.028) * 0.18;
        } else if (current.mood === "sad" && !still) {
          lookYaw = Math.sin(now * 0.005) * 0.08;
          lookPitch = 0.28;
          lookRoll = -0.08;
        } else if (now >= nextLook) {
          const attentive = current.chatOpen || current.talking;
          lookYaw = MathUtils.randFloat(-0.14, 0.14) * (attentive ? 0.35 : 1);
          lookPitch = MathUtils.randFloat(-0.055, 0.065);
          lookRoll = MathUtils.randFloat(-0.055, 0.055);
          nextLook = now + MathUtils.randFloat(1700, 5400);
        }
        const resting = !still && name !== "Sleep";
        angles.set(resting ? lookPitch : 0, resting ? lookYaw : 0, resting ? lookRoll : 0);
        const targetLook = glance.setFromEuler(angles);
        const fastMood = ["angry", "dizzy", "ticklish", "ear_twitch", "love"].includes(current.mood);
        const blend = still ? 1 : fastMood ? 0.45 : 1 - Math.exp(-3.8 * dt);
        attention.slerp(targetLook, blend);
        head.quaternion.multiply(attention);
      }

      // Expressive 3D Ear Wiggle for ear_twitch, love, ticklish, and sad!
      if (!still && (raisedEar || lowEar)) {
        if (raisedEar) baseRaisedEar.copy(raisedEar.quaternion);
        if (lowEar) baseLowEar.copy(lowEar.quaternion);
        let earAngle = 0;
        if (current.mood === "ear_twitch") {
          earAngle = Math.sin(now * 0.042) * 0.34;
        } else if (current.mood === "love") {
          earAngle = Math.sin(now * 0.015) * 0.15;
        } else if (current.mood === "ticklish") {
          earAngle = Math.sin(now * 0.036) * 0.24;
        } else if (current.mood === "sad") {
          earAngle = -0.22;
        }
        if (earAngle !== 0) {
          if (raisedEar) {
            earEuler.set(0, 0, earAngle);
            raisedEar.quaternion.multiply(earRot.setFromEuler(earEuler));
          }
          if (lowEar) {
            earEuler.set(0, 0, -earAngle);
            lowEar.quaternion.multiply(earRot.setFromEuler(earEuler));
          }
        }
      }

      // Active 3D Leg Stomping during angry, ticklish, and dizzy so legs NEVER look frozen!
      if (!still && (raisedThigh || lowThigh)) {
        if (raisedThigh) baseRaisedThigh.copy(raisedThigh.quaternion);
        if (lowThigh) baseLowThigh.copy(lowThigh.quaternion);
        if (raisedKnee) baseRaisedKnee.copy(raisedKnee.quaternion);
        if (lowKnee) baseLowKnee.copy(lowKnee.quaternion);

        if (current.mood === "angry" || current.mood === "ticklish" || current.mood === "dizzy") {
          const freq = current.mood === "angry" ? 0.028 : 0.034;
          const amp = current.mood === "angry" ? 0.44 : 0.36;
          const s = Math.sin(now * freq);
          if (raisedThigh) {
            legEuler.set(Math.max(0, s) * amp, 0, Math.sin(now * 0.02) * 0.08);
            raisedThigh.quaternion.multiply(legRot.setFromEuler(legEuler));
          }
          if (lowThigh) {
            legEuler.set(Math.max(0, -s) * amp, 0, -Math.sin(now * 0.02) * 0.08);
            lowThigh.quaternion.multiply(legRot.setFromEuler(legEuler));
          }
          if (raisedKnee) {
            legEuler.set(-Math.max(0, s) * (amp * 0.55), 0, 0);
            raisedKnee.quaternion.multiply(legRot.setFromEuler(legEuler));
          }
          if (lowKnee) {
            legEuler.set(-Math.max(0, -s) * (amp * 0.55), 0, 0);
            lowKnee.quaternion.multiply(legRot.setFromEuler(legEuler));
          }
        }
      }

      const speaking = current.talking && !still;
      if (speaking && now >= syllableTime) {
        mouthTarget = mouthTarget > 0.4 ? Math.random() * 0.23 : MathUtils.randFloat(0.48, 0.96);
        syllableTime = now + MathUtils.randFloat(70, 160);
      }
      const moodMouth =
        current.mood === "angry"
          ? 0.45 + Math.abs(Math.sin(now * 0.016)) * 0.45
          : current.mood === "ticklish"
          ? 0.38 + Math.abs(Math.sin(now * 0.032)) * 0.56
          : current.mood === "dizzy"
          ? 0.52
          : current.mood === "love"
          ? 0.48
          : current.mood === "ear_twitch"
          ? 0.42
          : current.mood === "celebrating"
          ? 0.85
          : current.mood === "greeting"
          ? 0.55
          : current.mood === "helping"
          ? 0.35
          : current.mood === "thinking"
          ? 0.12
          : 0;
      const desiredMouth = speaking ? mouthTarget : moodMouth;
      mouthOpen = still ? 0 : MathUtils.damp(mouthOpen, desiredMouth, 14, dt);
      for (const weights of mouths) weights[0] = 1 - mouthOpen;
      host.dataset.talking = String(speaking);
      const joyfulSquint = current.mood === "celebrating" && moodTime < 2.2;
      const isAngry = current.mood === "angry";
      animateEyes(now, still, name === "Sleep", joyfulSquint, isAngry, current.mood);
      character?.style.setProperty("--koala-step", String(progress));
      renderer.render(scene, camera);
    }
    function resume() {
      cancelAnimationFrame(frame);
      lastTime = 0;
      nextBlink = 0;
      blinkStart = 0;
      if (!document.hidden && alive && mixer) frame = requestAnimationFrame(animate);
    }
    function failed() {
      if (!alive) return;
      unavailable = true;
      cancelAnimationFrame(frame);
      character?.style.removeProperty("--koala-step");
      setStatus("failed");
    }
    const contextLost = (e: Event) => {
      e.preventDefault();
      failed();
    };
    renderer.domElement.addEventListener("webglcontextlost", contextLost);
    document.addEventListener("visibilitychange", resume);
    new GLTFLoader().load(
      MODEL_URL,
      (gltf) => {
        if (!alive) {
          disposeModel(gltf.scene);
          return;
        }
        model = gltf.scene;
        head = model.getObjectByName("Head");
        spine = model.getObjectByName("Spine");
        lowPaw = model.getObjectByName("LowPaw");
        raisedEar = model.getObjectByName("RaisedEar");
        lowEar = model.getObjectByName("LowEar");
        raisedThigh = model.getObjectByName("RaisedThigh");
        lowThigh = model.getObjectByName("LowThigh");
        raisedKnee = model.getObjectByName("RaisedKnee");
        lowKnee = model.getObjectByName("LowKnee");
        if (head) baseHead.copy(head.quaternion);
        if (raisedEar) baseRaisedEar.copy(raisedEar.quaternion);
        if (lowEar) baseLowEar.copy(lowEar.quaternion);
        if (raisedThigh) baseRaisedThigh.copy(raisedThigh.quaternion);
        if (lowThigh) baseLowThigh.copy(lowThigh.quaternion);
        if (raisedKnee) baseRaisedKnee.copy(raisedKnee.quaternion);
        if (lowKnee) baseLowKnee.copy(lowKnee.quaternion);
        model.traverse((node) => {
          if (!(node instanceof Mesh)) return;
          if (node.morphTargetDictionary?.MouthRest === 0 && node.morphTargetInfluences) {
            mouths.push(node.morphTargetInfluences);
          }
          const mats = Array.isArray(node.material) ? node.material : [node.material];
          for (const mat of mats) {
            if (mat instanceof MeshStandardMaterial && mat.map) {
              if (["EyeLeft", "EyeRight"].includes(mat.name)) {
                eyes.set(mat.name, mat.map);
              } else if (!bodyMaterial) {
                bodyMaterial = mat;
                defaultBodyTexture = mat.map;
              }
            }
          }
        });
        const required = Array.from(new Set([...Object.values(clips), "Walk"]));
        const tracks = new Map(gltf.animations.map((clip) => [clip.name, clip]));
        if (required.some((name) => !tracks.has(name))) {
          failed();
          return;
        }
        const box = new Box3().setFromObject(model);
        const size = box.getSize(new Vector3()),
          center = box.getCenter(new Vector3());
        if (!size.y) {
          failed();
          return;
        }
        const framingHeight = model.getObjectByName("Xiaoyu")?.userData.framingHeight ?? size.y;
        const scale = 2.7 / Math.max(framingHeight, size.x * 0.98);
        fit.scale.setScalar(scale);
        fit.position.set(-center.x * scale, -box.min.y * scale, -center.z * scale);
        fit.add(model);
        mixer = new AnimationMixer(model);
        for (const name of required) {
          const action = mixer.clipAction(tracks.get(name)!);
          if (!["Walk", "Idle", "Sleep"].includes(name)) {
            action.setLoop(LoopOnce, 1);
            action.clampWhenFinished = true;
          }
          actions.set(name, action);
        }

        // Apply latest skinId from skinIdRef!
        applySkinTo3DKoala(skinIdRef.current);

        setStatus("ready");
        resume();
      },
      undefined,
      failed
    );
    return () => {
      alive = false;
      applySkinRef.current = null;
      cancelAnimationFrame(frame);
      observer.disconnect();
      character?.removeEventListener("pointermove", lookAtPointer);
      document.removeEventListener("visibilitychange", resume);
      renderer.domElement.removeEventListener("webglcontextlost", contextLost);
      mixer?.stopAllAction();
      for (const grp of attachedPropGroups) {
        grp.removeFromParent();
        disposeGroup(grp);
      }
      loadedSkinTextures.forEach((t) => t.dispose());
      if (model) {
        mixer?.uncacheRoot(model);
        disposeModel(model);
      }
      character?.style.removeProperty("--koala-step");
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
    <span
      className="koala-3d-stage"
      data-koala-version="P4"
      data-model-status={status}
      aria-hidden="true"
    >
      <span ref={mountRef} className="koala-3d-mount" hidden={status === "failed"} />
      {status !== "ready" && (
        <img src={fallbackImage} alt="" className="koala-3d-loading" draggable={false} />
      )}
      {status === "failed" && <span className="koala-model-error">3D chưa tải</span>}
    </span>
  );
}
