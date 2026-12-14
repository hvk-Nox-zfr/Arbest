/* ARBEST — décor 3D procédural : manettes, casque, joystick, trophées et cristaux. */
import * as THREE from 'three';

(function () {
  'use strict';

  const root = document.getElementById('rank-main');
  const canvas = document.getElementById('rank-3d-canvas');
  if (!root || !canvas) return;

  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'low-power' });
  } catch (error) {
    console.warn('Arbest 3D: WebGL indisponible.', error);
    return;
  }

  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.18;

  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(0, 10, 0, 16, -80, 80);
  camera.position.set(0, 0, 40);
  camera.lookAt(0, 0, 0);

  scene.add(new THREE.AmbientLight(0x8dbdff, 1.45));
  const keyLight = new THREE.DirectionalLight(0xffffff, 3.2);
  keyLight.position.set(-5, -8, 18);
  scene.add(keyLight);
  const cyanLight = new THREE.PointLight(0x27dfff, 23, 16, 2);
  cyanLight.position.set(1.2, 4.2, 6);
  scene.add(cyanLight);
  const pinkLight = new THREE.PointLight(0xe44dff, 25, 16, 2);
  pinkLight.position.set(8.7, 7.6, 6);
  scene.add(pinkLight);

  const animated = [];
  const geometries = [];
  const materials = [];
  const mats = {
    shell: new THREE.MeshPhysicalMaterial({ color: 0x182744, metalness: 0.58, roughness: 0.24, clearcoat: 1, clearcoatRoughness: 0.12 }),
    shellLight: new THREE.MeshPhysicalMaterial({ color: 0xc8eaff, metalness: 0.42, roughness: 0.2, clearcoat: 1 }),
    dark: new THREE.MeshStandardMaterial({ color: 0x071224, metalness: 0.55, roughness: 0.3 }),
    cyan: new THREE.MeshStandardMaterial({ color: 0x24eaff, metalness: 0.35, roughness: 0.22, emissive: 0x087dba, emissiveIntensity: 0.42 }),
    purple: new THREE.MeshStandardMaterial({ color: 0x9b4dff, metalness: 0.38, roughness: 0.2, emissive: 0x5413b2, emissiveIntensity: 0.32 }),
    pink: new THREE.MeshStandardMaterial({ color: 0xff4fd8, metalness: 0.28, roughness: 0.22, emissive: 0x94105d, emissiveIntensity: 0.38 }),
    gold: new THREE.MeshPhysicalMaterial({ color: 0xffc64a, metalness: 0.82, roughness: 0.19, clearcoat: 1, emissive: 0x5b2b00, emissiveIntensity: 0.12 }),
    white: new THREE.MeshPhysicalMaterial({ color: 0xf0f6ff, metalness: 0.2, roughness: 0.24, clearcoat: 1 }),
    red: new THREE.MeshStandardMaterial({ color: 0xff496a, metalness: 0.25, roughness: 0.24, emissive: 0x6a0927, emissiveIntensity: 0.2 }),
    green: new THREE.MeshStandardMaterial({ color: 0x4cffbc, metalness: 0.25, roughness: 0.24, emissive: 0x075c3f, emissiveIntensity: 0.2 }),
    blue: new THREE.MeshStandardMaterial({ color: 0x478dff, metalness: 0.3, roughness: 0.22, emissive: 0x092e7c, emissiveIntensity: 0.25 })
  };
  Object.values(mats).forEach(material => materials.push(material));

  function trackGeometry(geometry) { geometries.push(geometry); return geometry; }
  function mesh(geometry, material, parent, x = 0, y = 0, z = 0) {
    const item = new THREE.Mesh(geometry, material);
    item.position.set(x, y, z);
    item.castShadow = false;
    item.receiveShadow = false;
    parent.add(item);
    return item;
  }

  function makeController(colorMaterial = mats.shell, accent = mats.cyan) {
    const group = new THREE.Group();
    const shape = new THREE.Shape();
    shape.moveTo(-1.38, 0.22);
    shape.bezierCurveTo(-1.48, 0.68, -1.02, 0.82, -0.5, 0.65);
    shape.bezierCurveTo(-0.16, 0.55, 0.16, 0.55, 0.5, 0.65);
    shape.bezierCurveTo(1.02, 0.82, 1.48, 0.68, 1.38, 0.22);
    shape.lineTo(1.77, -0.69);
    shape.bezierCurveTo(1.95, -1.12, 1.48, -1.34, 1.13, -1.05);
    shape.lineTo(0.65, -0.48);
    shape.bezierCurveTo(0.28, -0.37, -0.28, -0.37, -0.65, -0.48);
    shape.lineTo(-1.13, -1.05);
    shape.bezierCurveTo(-1.48, -1.34, -1.95, -1.12, -1.77, -0.69);
    shape.closePath();
    const bodyGeometry = trackGeometry(new THREE.ExtrudeGeometry(shape, { depth: 0.42, bevelEnabled: true, bevelSegments: 5, bevelSize: 0.12, bevelThickness: 0.1, curveSegments: 12 }));
    bodyGeometry.computeBoundingBox();
    const center = new THREE.Vector3();
    bodyGeometry.boundingBox.getCenter(center);
    bodyGeometry.translate(-center.x, -center.y, -center.z);
    mesh(bodyGeometry, colorMaterial, group, 0, 0, 0);

    const face = mesh(trackGeometry(new THREE.BoxGeometry(1.05, 0.22, 0.035)), mats.dark, group, 0, 0.38, 0.28);
    face.rotation.z = 0;

    const dpad = new THREE.Group();
    mesh(trackGeometry(new THREE.BoxGeometry(0.19, 0.58, 0.12)), mats.shellLight, dpad, 0, 0, 0.42);
    mesh(trackGeometry(new THREE.BoxGeometry(0.58, 0.19, 0.12)), mats.shellLight, dpad, 0, 0, 0.42);
    dpad.position.set(-0.98, 0.03, 0.22);
    group.add(dpad);

    const stickGeometry = trackGeometry(new THREE.CylinderGeometry(0.19, 0.22, 0.15, 24));
    const stickTopGeometry = trackGeometry(new THREE.CylinderGeometry(0.15, 0.16, 0.1, 24));
    [-0.38, 0.4].forEach((x, i) => {
      const stem = mesh(stickGeometry, mats.dark, group, x, -0.12, 0.43);
      stem.rotation.x = Math.PI / 2;
      const cap = mesh(stickTopGeometry, i ? accent : mats.shellLight, group, x, -0.12, 0.55);
      cap.rotation.x = Math.PI / 2;
    });

    const buttonColors = [mats.cyan, mats.pink, mats.gold, mats.green];
    [[0.98, 0.22], [1.18, 0.02], [0.78, 0.02], [0.98, -0.18]].forEach((p, i) => {
      const button = mesh(trackGeometry(new THREE.CylinderGeometry(0.105, 0.12, 0.11, 22)), buttonColors[i], group, p[0], p[1], 0.46);
      button.rotation.x = Math.PI / 2;
    });

    // Gâchettes en relief sur la partie supérieure.
    [-0.92, 0.92].forEach((x) => {
      const trigger = mesh(trackGeometry(new THREE.BoxGeometry(0.65, 0.13, 0.2)), mats.dark, group, x, 0.62, -0.02);
      trigger.rotation.z = x < 0 ? -0.12 : 0.12;
    });
    const centerButton = mesh(trackGeometry(new THREE.CylinderGeometry(0.085, 0.09, 0.09, 20)), accent, group, 0, 0.18, 0.48);
    centerButton.rotation.x = Math.PI / 2;
    return group;
  }

  function makeHeadset() {
    const group = new THREE.Group();
    const points = [new THREE.Vector3(-0.88, 0.02, 0.05), new THREE.Vector3(-0.86, -0.68, 0.02), new THREE.Vector3(-0.48, -1.08, 0), new THREE.Vector3(0, -1.2, 0), new THREE.Vector3(0.48, -1.08, 0), new THREE.Vector3(0.86, -0.68, 0.02), new THREE.Vector3(0.88, 0.02, 0.05)];
    const curve = new THREE.CatmullRomCurve3(points);
    mesh(trackGeometry(new THREE.TubeGeometry(curve, 44, 0.105, 12, false)), mats.shellLight, group, 0, 0, 0);
    [-0.88, 0.88].forEach((x) => {
      const cup = mesh(trackGeometry(new THREE.SphereGeometry(0.42, 28, 20)), mats.dark, group, x, -0.02, 0.08);
      cup.scale.set(0.72, 1.12, 0.52);
      const cushion = mesh(trackGeometry(new THREE.SphereGeometry(0.29, 24, 18)), mats.purple, group, x, -0.03, 0.34);
      cushion.scale.set(0.72, 1.1, 0.42);
      const inner = mesh(trackGeometry(new THREE.SphereGeometry(0.2, 20, 16)), mats.dark, group, x, -0.03, 0.48);
      inner.scale.set(0.72, 1.1, 0.35);
    });
    return group;
  }

  function makeJoystick() {
    const group = new THREE.Group();
    const base = mesh(trackGeometry(new THREE.BoxGeometry(1.25, 0.34, 0.95)), mats.shell, group, 0, 0.06, 0);
    base.rotation.z = -0.05;
    const panel = mesh(trackGeometry(new THREE.BoxGeometry(0.97, 0.08, 0.68)), mats.dark, group, 0, -0.12, 0.05);
    panel.rotation.z = -0.05;
    const shaft = mesh(trackGeometry(new THREE.CylinderGeometry(0.085, 0.12, 0.72, 20)), mats.shellLight, group, -0.12, -0.48, 0.12);
    shaft.rotation.z = -0.2;
    const ball = mesh(trackGeometry(new THREE.SphereGeometry(0.22, 28, 20)), mats.red, group, -0.19, -0.88, 0.14);
    ball.scale.set(1, 0.92, 0.95);
    const button = mesh(trackGeometry(new THREE.CylinderGeometry(0.13, 0.15, 0.1, 24)), mats.cyan, group, 0.38, -0.19, 0.34);
    button.rotation.x = Math.PI / 2;
    return group;
  }

  function makeTrophy() {
    const group = new THREE.Group();
    const cup = mesh(trackGeometry(new THREE.CylinderGeometry(0.28, 0.46, 0.65, 8, 1, false)), mats.gold, group, 0, -0.34, 0);
    cup.scale.z = 0.7;
    const rim = mesh(trackGeometry(new THREE.TorusGeometry(0.3, 0.055, 10, 24)), mats.gold, group, 0, -0.68, 0);
    [-0.45, 0.45].forEach((x) => {
      const handle = mesh(trackGeometry(new THREE.TorusGeometry(0.22, 0.055, 9, 20, Math.PI)), mats.gold, group, x, -0.4, 0);
      handle.rotation.z = x < 0 ? Math.PI / 2 : -Math.PI / 2;
    });
    mesh(trackGeometry(new THREE.CylinderGeometry(0.12, 0.14, 0.35, 18)), mats.gold, group, 0, 0.13, 0);
    mesh(trackGeometry(new THREE.CylinderGeometry(0.42, 0.48, 0.16, 8)), mats.gold, group, 0, 0.39, 0);
    mesh(trackGeometry(new THREE.BoxGeometry(0.8, 0.14, 0.52)), mats.dark, group, 0, 0.56, 0);
    return group;
  }

  function makeGem(material = mats.cyan) {
    const group = new THREE.Group();
    const stone = mesh(trackGeometry(new THREE.OctahedronGeometry(0.55, 0)), material, group, 0, 0, 0);
    stone.scale.set(0.8, 1.22, 0.68);
    const band = mesh(trackGeometry(new THREE.TorusGeometry(0.45, 0.025, 8, 24)), mats.white, group, 0, 0, 0.1);
    band.scale.set(0.72, 1.15, 0.75);
    return group;
  }

  function makeStar(material = mats.gold) {
    const group = new THREE.Group();
    const shape = new THREE.Shape();
    for (let i = 0; i < 10; i++) {
      const angle = -Math.PI / 2 + i * Math.PI / 5;
      const radius = i % 2 === 0 ? 0.62 : 0.27;
      const x = Math.cos(angle) * radius;
      const y = Math.sin(angle) * radius;
      if (i === 0) shape.moveTo(x, y); else shape.lineTo(x, y);
    }
    shape.closePath();
    const geometry = trackGeometry(new THREE.ExtrudeGeometry(shape, { depth: 0.16, bevelEnabled: true, bevelSegments: 3, bevelSize: 0.055, bevelThickness: 0.06 }));
    mesh(geometry, material, group, 0, 0, 0);
    return group;
  }

  function addModel(model, x, y, scale, rotation, speed = 0.16) {
    model.position.set(x, y, -2 + Math.random() * 1.5);
    model.scale.setScalar(scale);
    model.rotation.z = rotation;
    scene.add(model);
    animated.push({ object: model, baseY: y, phase: Math.random() * Math.PI * 2, speed, rotation });
    return model;
  }

  function addStreak(x, y, length, material, angle) {
    const group = new THREE.Group();
    const body = mesh(trackGeometry(new THREE.CapsuleGeometry(0.025, length, 3, 6)), material, group, 0, 0, 0);
    body.rotation.z = Math.PI / 2;
    group.position.set(x, y, -4);
    group.rotation.z = angle;
    scene.add(group);
    return group;
  }

  function updateLayout() {
    const rect = root.getBoundingClientRect();
    const width = Math.max(320, rect.width);
    const height = Math.max(900, root.scrollHeight);
    const worldHeight = height / (width / 10);
    renderer.setSize(Math.round(width), Math.round(height), false);
    camera.left = 0;
    camera.right = 10;
    camera.top = 0;
    camera.bottom = worldHeight;
    camera.updateProjectionMatrix();
    const mobile = width < 720;
    const small = width < 1050;
    const y = (value) => value / (width / 10);

    // On reconstruit uniquement les positions ; les maillages restent identiques.
    const layout = [
      { id: 'controller-left', x: mobile ? 1.0 : 0.72, py: mobile ? 255 : 485, scale: mobile ? 0.28 : (small ? 0.48 : 0.62), rot: 0.18 },
      { id: 'controller-right', x: mobile ? 9.0 : 9.28, py: mobile ? 285 : 660, scale: mobile ? 0.28 : (small ? 0.48 : 0.64), rot: -0.2 },
      { id: 'headset-left', x: mobile ? 1.45 : 1.55, py: 140, scale: mobile ? 0.27 : (small ? 0.48 : 0.62), rot: -0.12 },
      { id: 'headset-right', x: mobile ? 8.55 : 8.55, py: 300, scale: mobile ? 0.25 : (small ? 0.45 : 0.56), rot: 0.14 },
      { id: 'joystick-left', x: mobile ? 0.4 : 0.66, py: 1030, scale: mobile ? 0.35 : (small ? 0.45 : 0.58), rot: -0.13 },
      { id: 'controller-bottom-left', x: mobile ? 0.55 : 1.1, py: height - 90, scale: mobile ? 0.34 : (small ? 0.48 : 0.6), rot: -0.22 },
      { id: 'controller-bottom-right', x: mobile ? 9.45 : 8.9, py: height - 130, scale: mobile ? 0.34 : (small ? 0.48 : 0.6), rot: 0.2 },
      { id: 'trophy-left', x: mobile ? 0.55 : 0.55, py: 760, scale: mobile ? 0.34 : 0.54, rot: -0.06 },
      { id: 'trophy-right', x: mobile ? 9.45 : 9.45, py: 1160, scale: mobile ? 0.31 : 0.48, rot: 0.08 },
      { id: 'gem-left', x: mobile ? 0.65 : 0.8, py: 1280, scale: mobile ? 0.35 : 0.5, rot: -0.2 },
      { id: 'gem-right', x: mobile ? 9.35 : 9.15, py: 900, scale: mobile ? 0.33 : 0.48, rot: 0.15 },
      { id: 'star-left', x: mobile ? 1.2 : 1.8, py: 300, scale: mobile ? 0.32 : 0.4, rot: 0.25 },
      { id: 'star-right', x: mobile ? 8.8 : 8.15, py: 1400, scale: mobile ? 0.32 : 0.44, rot: -0.18 }
    ];
    layout.forEach(item => {
      const entry = models[item.id];
      if (!entry) return;
      entry.position.set(item.x, y(item.py), entry.position.z);
      entry.scale.setScalar(item.scale);
      entry.rotation.z = item.rot;
      const animation = animated.find(a => a.object === entry);
      if (animation) { animation.baseY = y(item.py); animation.rotation = item.rot; }
    });

    // Petits traits de lumière, discrets autour des modèles.
    streaks.forEach((streak, i) => {
      const positions = [
        [0.3, y(220), 0.9], [9.6, y(390), -0.7], [0.35, y(890), 0.8],
        [9.65, y(760), -0.85], [1.3, y(height - 240), 0.5], [8.8, y(height - 260), -0.55]
      ];
      streak.position.set(positions[i][0], positions[i][1], -4);
      streak.rotation.z = positions[i][2];
    });
  }

  const models = {
    'controller-left': addModel(makeController(mats.shellLight, mats.cyan), 0.7, 4.8, 0.6, 0.18, 0.13),
    'controller-right': addModel(makeController(mats.shell, mats.pink), 9.3, 6.6, 0.6, -0.2, 0.15),
    'headset-left': addModel(makeHeadset(), 1.5, 1.4, 0.6, -0.12, 0.12),
    'headset-right': addModel(makeHeadset(), 8.5, 3.0, 0.55, 0.14, 0.1),
    'joystick-left': addModel(makeJoystick(), 0.65, 10.3, 0.56, -0.13, 0.17),
    'controller-bottom-left': addModel(makeController(mats.shell, mats.blue), 1.1, 14.8, 0.6, -0.22, 0.11),
    'controller-bottom-right': addModel(makeController(mats.shellLight, mats.pink), 8.9, 14.4, 0.6, 0.2, 0.12),
    'trophy-left': addModel(makeTrophy(), 0.55, 7.6, 0.52, -0.06, 0.14),
    'trophy-right': addModel(makeTrophy(), 9.45, 11.6, 0.48, 0.08, 0.13),
    'gem-left': addModel(makeGem(mats.purple), 0.8, 12.8, 0.5, -0.2, 0.19),
    'gem-right': addModel(makeGem(mats.cyan), 9.15, 9.0, 0.48, 0.15, 0.16),
    'star-left': addModel(makeStar(mats.gold), 1.8, 3.0, 0.4, 0.25, 0.21),
    'star-right': addModel(makeStar(mats.gold), 8.15, 14.0, 0.44, -0.18, 0.18)
  };

  const streaks = [
    addStreak(0.3, 2.2, 0.42, mats.cyan, 0.9),
    addStreak(9.6, 3.9, 0.35, mats.pink, -0.7),
    addStreak(0.35, 8.9, 0.46, mats.pink, 0.8),
    addStreak(9.65, 7.6, 0.4, mats.cyan, -0.85),
    addStreak(1.3, 14, 0.38, mats.cyan, 0.5),
    addStreak(8.8, 14, 0.4, mats.pink, -0.55)
  ];

  updateLayout();
  const resizeObserver = new ResizeObserver(updateLayout);
  resizeObserver.observe(root);
  const content = root.querySelector('.rank-content');
  if (content) resizeObserver.observe(content);

  let frame = 0;
  function render() {
    frame++;
    if (!reduceMotion) {
      const t = frame * 0.012;
      animated.forEach((item, index) => {
        item.object.position.y = item.baseY + Math.sin(t * (0.7 + index * 0.015) + item.phase) * 0.075;
        item.object.rotation.z = item.rotation + Math.sin(t * 0.45 + item.phase) * 0.035;
        item.object.rotation.x = Math.sin(t * 0.6 + item.phase) * 0.035;
      });
      cyanLight.position.y = 4.2 + Math.sin(t * 0.6) * 0.5;
      pinkLight.position.y = 7.6 + Math.cos(t * 0.5) * 0.5;
    }
    renderer.render(scene, camera);
    requestAnimationFrame(render);
  }
  render();

  window.addEventListener('beforeunload', () => {
    resizeObserver.disconnect();
    geometries.forEach(geometry => geometry.dispose());
    materials.forEach(material => material.dispose());
    renderer.dispose();
  }, { once: true });
})();
