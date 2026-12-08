import * as THREE from 'three';

// 老師的全班共用伺服器網址（一律使用外部匯入的 mp.js 進行多人連線）
const SERVER_URL = 'https://cfchen58.synology.me:3443';

new p5((p) => {
  // 1. 調色盤
  const C = {
    water: 0x8fd3e0,
    nightWater: 0x101a2c,
    orange: 0xe8743b,
    yellow: 0xf2c230,
    dark: 0x333840,
    white: 0xfaf8f5,
    window: 0xaad8e6,
    trunk: 0x8c5e3c,
    leaves: [0x9cc77a, 0x86b86a, 0xb3d68f],
    base: 0x7b828a,
  };

  const DEFAULT_CAM_ANGLE = Math.PI / 4;
  const DEFAULT_VIEW_SIZE = 26;

  // 2. 角色與寵物自訂選項
  const SHIRT_OPTIONS = [
    { name: '暖橘', hex: 0xe8743b, css: '#e8743b' },
    { name: '天空藍', hex: 0x5b8def, css: '#5b8def' },
    { name: '薄荷綠', hex: 0x52b788, css: '#52b788' },
    { name: '珊瑚粉', hex: 0xef6f92, css: '#ef6f92' },
    { name: '芥末黃', hex: 0xe9b824, css: '#e9b824' },
  ];

  const HAIR_STYLE_OPTIONS = [
    { id: 'short', label: '短髮' },
    { id: 'bun', label: '丸子頭' },
    { id: 'pigtails', label: '雙馬尾' },
    { id: 'cap', label: '鴨舌帽' },
  ];

  const HAIR_COLOR_OPTIONS = [
    { name: '深棕', hex: 0x2b1d14, css: '#2b1d14' },
    { name: '栗棕', hex: 0x7c4a2d, css: '#7c4a2d' },
    { name: '炭黑', hex: 0x1f242d, css: '#1f242d' },
    { name: '蜜金', hex: 0xd49b35, css: '#d49b35' },
  ];

  const ACCESSORY_OPTIONS = [
    { id: 'none', label: '無配件' },
    { id: 'glasses', label: '酷炫墨鏡' },
    { id: 'bag', label: '探險背包' },
    { id: 'bow', label: '領結蝴蝶結' },
    { id: 'crown', label: '迷你皇冠' },
  ];

  const PET_OPTIONS = [
    { id: 'orangeCat', label: '橘貓', color: 0xf7b267, earType: 'cat' },
    { id: 'tuxCat', label: '黑貓', color: 0x333840, earType: 'cat' },
    { id: 'bunny', label: '白兔', color: 0xfaf8f5, earType: 'bunny' },
    { id: 'shiba', label: '柴犬', color: 0xd98a3c, earType: 'dog' },
  ];

  const SHOP_ITEMS = [
    { id: 'shoes', name: '疾風跑鞋', cost: 2, desc: '移動速度大幅提升，過橋跑島超輕鬆！' },
    { id: 'lantern', name: '螢火隨身燈', cost: 2, desc: '角色周圍亮起暖黃光圈，晚上散步超有氣氛！' },
    { id: 'treat', name: '愛心小魚乾', cost: 2, desc: '餵食寵物後會開心轉圈，跟隨走路還會雀躍跳躍！' },
  ];

  const playerConfig = {
    nickname: '旅人',
    shirtIdx: 0,
    hairStyleIdx: 0,
    hairColorIdx: 0,
    accessoryIdx: 2,
    petIdx: 0,
  };

  const ownedItems = { shoes: false, lantern: false, treat: false };
  let gameStarted = false;
  let shopOpen = false;
  let nicknameInputEl = null;

  // 多人連線狀態（透過 MP API 管理）
  const remoteAvatars = new Map();
  let leaderboard = [];
  let lastMoveEmitTime = 0;

  const walkRects = [];
  const blockRects = [];
  const blockCircles = [];
  const lampHeads = [];
  const lampLights = [];
  const lampGlows = [];

  // 3. 主場景、攝影機、燈光
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(C.water);

  let isNight = false;
  let viewSize = DEFAULT_VIEW_SIZE;
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 300);

  let camAngle = DEFAULT_CAM_ANGLE;
  const CAM_DIST_XZ = Math.hypot(30, 30);
  const CAM_HEIGHT = 30;
  const SCREEN_RIGHT = new THREE.Vector3();
  const SCREEN_UP = new THREE.Vector3();

  function syncCameraBasis() {
    SCREEN_RIGHT.set(Math.sin(camAngle + Math.PI / 2), 0, Math.cos(camAngle + Math.PI / 2)).normalize();
    SCREEN_UP.set(-Math.sin(camAngle), 0, -Math.cos(camAngle)).normalize();
  }
  syncCameraBasis();

  function resetCameraView() {
    camAngle = DEFAULT_CAM_ANGLE;
    viewSize = DEFAULT_VIEW_SIZE;
    syncCameraBasis();
    updateCamera();
  }

  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.setScissorTest(true);
  renderer.domElement.style.position = 'fixed';
  renderer.domElement.style.top = '0';
  renderer.domElement.style.left = '0';
  renderer.domElement.style.zIndex = '1';
  renderer.domElement.addEventListener('contextmenu', (e) => e.preventDefault());
  document.body.appendChild(renderer.domElement);

  const hemiLight = new THREE.HemisphereLight(0xffffff, 0x9fbfa0, 1.5);
  scene.add(hemiLight);

  const sun = new THREE.DirectionalLight(0xfff2dd, 1.7);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const d = 35;
  sun.shadow.camera.left = -d;
  sun.shadow.camera.right = d;
  sun.shadow.camera.top = d;
  sun.shadow.camera.bottom = -d;
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 120;
  scene.add(sun);
  scene.add(sun.target);

  // 4. 獨立的 3D 角色預覽舞台
  const previewScene = new THREE.Scene();
  previewScene.background = new THREE.Color(0xdff3f7);
  const previewCamera = new THREE.PerspectiveCamera(36, 1, 0.1, 30);
  previewCamera.position.set(0, 1.45, 3.6);
  previewCamera.lookAt(0, 0.88, 0);
  previewScene.add(new THREE.HemisphereLight(0xffffff, 0xb7d5b8, 1.7));
  const previewDirLight = new THREE.DirectionalLight(0xfff6e5, 1.4);
  previewDirLight.position.set(2, 4, 3);
  previewScene.add(previewDirLight);

  const previewPedestal = new THREE.Mesh(
    new THREE.CylinderGeometry(1.05, 1.15, 0.16, 24),
    new THREE.MeshLambertMaterial({ color: 0x9cc77a, flatShading: true })
  );
  previewPedestal.position.set(0, -0.08, 0);
  previewScene.add(previewPedestal);

  const starGroup = new THREE.Group();
  starGroup.visible = false;
  for (let i = 0; i < 65; i++) {
    const star = new THREE.Mesh(
      new THREE.IcosahedronGeometry(0.22 + (i % 3) * 0.08, 0),
      new THREE.MeshBasicMaterial({ color: 0xfff8c9 })
    );
    const angle = (i / 65) * Math.PI * 2 + (i % 5) * 0.15;
    const radius = 24 + (i % 6) * 8;
    star.position.set(Math.cos(angle) * radius, 14 + (i % 7) * 3.5, Math.sin(angle) * radius);
    star.userData.phase = i * 0.8;
    starGroup.add(star);
  }
  scene.add(starGroup);

  let beaconMat = null;
  let beaconLight = null;

  function applyTimeOfDay() {
    if (isNight) {
      scene.background.setHex(C.nightWater);
      hemiLight.color.setHex(0x4c6ef5);
      hemiLight.groundColor.setHex(0x141c2b);
      hemiLight.intensity = 0.55;
      sun.color.setHex(0x748ffc);
      sun.intensity = 0.25;
      starGroup.visible = true;
      for (const headMat of lampHeads) {
        headMat.color.setHex(0xfff3b0);
        headMat.emissive.setHex(0xffb703);
        headMat.emissiveIntensity = 1.9;
      }
      for (const ptLight of lampLights) ptLight.intensity = 4.5;
      for (const glow of lampGlows) glow.visible = true;
      if (beaconMat) {
        beaconMat.emissive.setHex(0xffe066);
        beaconMat.emissiveIntensity = 2.2;
      }
      if (beaconLight) beaconLight.intensity = 6;
    } else {
      scene.background.setHex(C.water);
      hemiLight.color.setHex(0xffffff);
      hemiLight.groundColor.setHex(0x9fbfa0);
      hemiLight.intensity = 1.5;
      sun.color.setHex(0xfff2dd);
      sun.intensity = 1.7;
      starGroup.visible = false;
      for (const headMat of lampHeads) {
        headMat.color.setHex(0xfff3b0);
        headMat.emissive.setHex(0xffd166);
        headMat.emissiveIntensity = 0.2;
      }
      for (const ptLight of lampLights) ptLight.intensity = 0;
      for (const glow of lampGlows) glow.visible = false;
      if (beaconMat) {
        beaconMat.emissive.setHex(0xffd166);
        beaconMat.emissiveIntensity = 0.2;
      }
      if (beaconLight) beaconLight.intensity = 0;
    }
  }

  function updateCamera() {
    const aspect = window.innerWidth / window.innerHeight;
    camera.left = (-viewSize * aspect) / 2;
    camera.right = (viewSize * aspect) / 2;
    camera.top = viewSize / 2;
    camera.bottom = -viewSize / 2;
    camera.updateProjectionMatrix();
  }

  function canvasTex(type, rx = 1, ry = 1) {
    const cvs = document.createElement('canvas');
    cvs.width = 128;
    cvs.height = 128;
    const ctx = cvs.getContext('2d');
    if (type === 'tile') {
      ctx.fillStyle = '#e6e1d6';
      ctx.fillRect(0, 0, 128, 128);
      ctx.strokeStyle = '#cfc9bc';
      ctx.lineWidth = 4;
      ctx.strokeRect(2, 2, 60, 60);
      ctx.strokeRect(66, 2, 60, 60);
      ctx.strokeRect(2, 66, 60, 60);
      ctx.strokeRect(66, 66, 60, 60);
    } else if (type === 'grass') {
      ctx.fillStyle = '#9cc77a';
      ctx.fillRect(0, 0, 128, 128);
      ctx.fillStyle = '#87b565';
      for (let i = 0; i < 16; i++) ctx.fillRect((i * 31) % 120, (i * 47) % 120, 6, 6);
    } else if (type === 'sand') {
      ctx.fillStyle = '#e8d5b5';
      ctx.fillRect(0, 0, 128, 128);
      ctx.fillStyle = '#d7c19d';
      for (let i = 0; i < 16; i++) ctx.fillRect((i * 29) % 122, (i * 43) % 122, 5, 5);
    } else if (type === 'deck') {
      ctx.fillStyle = '#c99666';
      ctx.fillRect(0, 0, 128, 128);
      ctx.fillStyle = '#b07d4f';
      for (let y = 0; y < 128; y += 32) ctx.fillRect(0, y, 128, 3);
    } else if (type === 'hazard') {
      ctx.fillStyle = '#f2c230';
      ctx.fillRect(0, 0, 128, 128);
      ctx.fillStyle = '#2d3138';
      ctx.beginPath();
      for (let i = -128; i < 256; i += 42) {
        ctx.moveTo(i, 0);
        ctx.lineTo(i + 21, 0);
        ctx.lineTo(i - 43, 128);
        ctx.lineTo(i - 64, 128);
        ctx.closePath();
      }
      ctx.fill();
    }
    const tex = new THREE.CanvasTexture(cvs);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(rx, ry);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  function makeMat(colorOrMat) {
    if (colorOrMat && colorOrMat.isMaterial) return colorOrMat;
    return new THREE.MeshLambertMaterial({ color: colorOrMat, flatShading: true });
  }

  function box(w, h, d, color, x = 0, y = 0, z = 0, parent = scene) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), makeMat(color));
    m.position.set(x, y, z);
    m.castShadow = true;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  }

  function cyl(rt, rb, h, color, x = 0, y = 0, z = 0, parent = scene, seg = 12) {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), makeMat(color));
    m.position.set(x, y, z);
    m.castShadow = true;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  }

  function ball(r, color, x = 0, y = 0, z = 0, parent = scene, detail = 1) {
    const m = new THREE.Mesh(new THREE.IcosahedronGeometry(r, detail), makeMat(color));
    m.position.set(x, y, z);
    m.castShadow = true;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  }

  function tree(x, z, scale = 1) {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    g.scale.setScalar(scale);
    cyl(0.18, 0.25, 1.4, C.trunk, 0, 0.7, 0, g, 8);
    ball(0.95, C.leaves[0], 0, 1.9, 0, g, 1);
    ball(0.75, C.leaves[1], -0.55, 1.65, 0.35, g, 1);
    ball(0.7, C.leaves[2], 0.55, 1.7, -0.3, g, 1);
    scene.add(g);
    blockCircles.push({ x, z, r: 0.55 * scale });
  }

  function bench(x, z, rotY = 0) {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    g.rotation.y = rotY;
    box(1.6, 0.1, 0.5, 0xb07d52, 0, 0.45, 0, g);
    box(1.6, 0.4, 0.08, 0xb07d52, 0, 0.75, -0.22, g);
    for (const s of [-0.65, 0.65]) box(0.08, 0.45, 0.45, C.dark, s, 0.22, 0, g);
    scene.add(g);
    const isRot = Math.abs(Math.sin(rotY)) > 0.5;
    const hw = isRot ? 0.35 : 0.85;
    const hd = isRot ? 0.85 : 0.35;
    blockRects.push({ minX: x - hw, maxX: x + hw, minZ: z - hd, maxZ: z + hd });
  }

  function lamp(x, z) {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    cyl(0.07, 0.1, 2.6, C.dark, 0, 1.3, 0, g, 8);
    const headMat = new THREE.MeshLambertMaterial({
      color: 0xfff3b0,
      emissive: 0xffd166,
      emissiveIntensity: 0.2,
      flatShading: true,
    });
    box(0.36, 0.32, 0.36, headMat, 0, 2.7, 0, g);
    lampHeads.push(headMat);

    const glow = new THREE.Mesh(
      new THREE.CircleGeometry(2.3, 24),
      new THREE.MeshBasicMaterial({ color: 0xffd166, transparent: true, opacity: 0.24, depthWrite: false })
    );
    glow.rotation.x = -Math.PI / 2;
    glow.position.set(0, 0.02, 0);
    glow.visible = false;
    g.add(glow);
    lampGlows.push(glow);

    const ptLight = new THREE.PointLight(0xffbe3b, 0, 9, 1.6);
    ptLight.position.set(0, 2.4, 0);
    g.add(ptLight);
    lampLights.push(ptLight);

    scene.add(g);
    blockCircles.push({ x, z, r: 0.3 });
  }

  function cone(x, z) {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    cyl(0.05, 0.22, 0.55, C.orange, 0, 0.28, 0, g, 10);
    cyl(0.11, 0.16, 0.14, C.white, 0, 0.32, 0, g, 10);
    box(0.48, 0.05, 0.48, C.dark, 0, 0.025, 0, g);
    scene.add(g);
  }

  function mailbox(x, z, rotY = 0) {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    g.rotation.y = rotY;
    cyl(0.08, 0.1, 0.85, C.dark, 0, 0.42, 0, g, 8);
    box(0.45, 0.42, 0.35, C.orange, 0, 0.95, 0, g);
    box(0.48, 0.08, 0.38, C.white, 0, 1.18, 0, g);
    scene.add(g);
    blockCircles.push({ x, z, r: 0.32 });
  }

  function stall(x, z, awningColor = C.orange, rotY = 0) {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    g.rotation.y = rotY;
    box(2.2, 0.85, 1.3, 0xb07d52, 0, 0.425, 0, g);
    for (const sx of [-1.0, 1.0]) {
      for (const sz of [-0.55, 0.55]) cyl(0.05, 0.05, 1.35, C.dark, sx, 1.5, sz, g, 8);
    }
    const roof = box(2.5, 0.14, 1.65, awningColor, 0, 2.2, 0.12, g);
    roof.rotation.x = 0.14;
    box(2.52, 0.16, 0.12, C.white, 0, 2.1, 0.92, g);
    ball(0.16, C.yellow, -0.55, 0.96, 0.15, g, 1);
    ball(0.16, 0xe63946, -0.15, 0.96, 0.15, g, 1);
    box(0.42, 0.22, 0.32, C.window, 0.45, 0.96, 0.1, g);
    scene.add(g);
    const isRot = Math.abs(Math.sin(rotY)) > 0.5;
    const hw = isRot ? 0.85 : 1.25;
    const hd = isRot ? 1.25 : 0.85;
    blockRects.push({ minX: x - hw, maxX: x + hw, minZ: z - hd, maxZ: z + hd });
  }

  function shop(x, z, wallColor = C.white, roofColor = 0x5b8def, rotY = 0) {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    g.rotation.y = rotY;
    box(3.4, 2.1, 2.6, wallColor, 0, 1.05, 0, g);
    box(3.7, 0.3, 2.9, roofColor, 0, 2.25, 0, g);
    box(2.2, 0.42, 0.16, C.yellow, 0, 2.55, 1.1, g);
    box(1.2, 0.85, 0.1, C.window, -0.85, 1.0, 1.32, g);
    box(1.2, 0.85, 0.1, C.window, 0.85, 1.0, 1.32, g);
    box(0.75, 1.25, 0.12, 0x8c5e3c, 0, 0.625, 1.32, g);
    scene.add(g);
    const isRot = Math.abs(Math.sin(rotY)) > 0.5;
    const hw = isRot ? 1.5 : 1.85;
    const hd = isRot ? 1.85 : 1.5;
    blockRects.push({ minX: x - hw, maxX: x + hw, minZ: z - hd, maxZ: z + hd });
  }

  function lighthouse(x, z) {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    cyl(1.1, 1.55, 3.8, C.white, 0, 1.9, 0, g, 12);
    cyl(0.95, 1.15, 1.2, C.orange, 0, 4.4, 0, g, 12);
    beaconMat = new THREE.MeshLambertMaterial({
      color: 0xfff3b0,
      emissive: 0xffd166,
      emissiveIntensity: 0.2,
      flatShading: true,
    });
    const lantern = cyl(0.75, 0.75, 0.9, beaconMat, 0, 5.45, 0, g, 12);
    cyl(0.05, 0.95, 0.85, C.dark, 0, 6.3, 0, g, 12);
    beaconLight = new THREE.PointLight(0xffe066, 0, 14, 1.4);
    beaconLight.position.set(0, 5.5, 0);
    lantern.add(beaconLight);
    scene.add(g);
    blockCircles.push({ x, z, r: 1.6 });
  }

  function bike(parent) {
    const g = new THREE.Group();
    const wheelGeo = new THREE.TorusGeometry(0.32, 0.07, 8, 16);
    const wheelMat = makeMat(C.dark);
    for (const wz of [-0.55, 0.55]) {
      const w = new THREE.Mesh(wheelGeo, wheelMat);
      w.rotation.y = Math.PI / 2;
      w.position.set(0, 0.32, wz);
      w.castShadow = true;
      g.add(w);
    }
    box(0.08, 0.08, 1.05, C.orange, 0, 0.45, 0, g);
    box(0.65, 0.07, 0.07, C.dark, 0, 0.9, 0.36, g);
    parent.add(g);
  }

  function bus(x, z, rotY = 0) {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    g.rotation.y = rotY;
    box(2.2, 1.35, 4.4, C.orange, 0, 0.95, 0, g);
    box(1.9, 0.55, 0.08, C.window, 0, 1.15, 2.21, g);
    for (const wz of [-1.2, 0, 1.2]) box(2.24, 0.48, 0.85, C.window, 0, 1.15, wz, g);
    for (const wx of [-1.05, 1.05]) {
      for (const wz of [-1.3, 1.3]) {
        const w = cyl(0.36, 0.36, 0.25, C.dark, wx, 0.36, wz, g, 12);
        w.rotation.z = Math.PI / 2;
      }
    }
    scene.add(g);
    blockRects.push({ minX: x - 1.3, maxX: x + 1.3, minZ: z - 2.4, maxZ: z + 2.4 });
  }

  function school(x, z) {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    box(7.2, 2.8, 3.6, C.white, 0, 1.4, 0, g);
    box(7.6, 0.35, 4.0, C.orange, 0, 2.95, 0, g);
    box(1.4, 1.2, 1.4, C.white, 0, 3.7, 0, g);
    box(1.6, 0.3, 1.6, C.orange, 0, 4.4, 0, g);
    for (const wx of [-2.4, -1.3, 1.3, 2.4]) {
      box(0.75, 0.65, 0.12, C.window, wx, 1.0, 1.82, g);
      box(0.75, 0.65, 0.12, C.window, wx, 2.05, 1.82, g);
    }
    scene.add(g);
    blockRects.push({ minX: x - 3.8, maxX: x + 3.8, minZ: z - 2.0, maxZ: z + 2.0 });
  }

  // 8. 浮在水上的平台與橋
  const platforms = [
    { no: '03', name: '交通', x: 0, z: 0, w: 16, d: 14, top: 'tile', labelY: 2.2 },
    { no: '08', name: '公園', x: -21, z: 1, w: 14, d: 14, top: 'grass', labelY: 2.8 },
    { no: '05', name: '學校', x: 1, z: -19, w: 16, d: 10, top: 'sand', labelY: 5.0 },
    { no: '15', name: '水岸', x: 20, z: -2, w: 12, d: 16, top: 'deck', labelY: 2.2 },
    { no: '06', name: '市場', x: 0, z: 19, w: 15, d: 11, top: 'tile', labelY: 2.8 },
    { no: '12', name: '燈塔', x: 37, z: -2, w: 11, d: 12, top: 'sand', labelY: 7.4 },
  ];

  const hazardTex = canvasTex('hazard', 6, 1);

  for (const pl of platforms) {
    const g = new THREE.Group();
    g.position.set(pl.x, 0, pl.z);
    box(pl.w, 1.2, pl.d, C.base, 0, -0.62, 0, g);
    box(pl.w - 0.1, 0.06, pl.d - 0.1, new THREE.MeshLambertMaterial({ map: canvasTex(pl.top, pl.w / 3, pl.d / 3) }), 0, -0.01, 0, g);
    box(pl.w + 0.06, 0.24, pl.d + 0.06, new THREE.MeshLambertMaterial({ map: hazardTex }), 0, -0.22, 0, g);
    scene.add(g);
    walkRects.push({
      minX: pl.x - pl.w / 2 + 0.45,
      maxX: pl.x + pl.w / 2 - 0.45,
      minZ: pl.z - pl.d / 2 + 0.45,
      maxZ: pl.z + pl.d / 2 - 0.45,
    });
  }

  function bridge(x1, z1, x2, z2, width = 2.8) {
    const dx = x2 - x1;
    const dz = z2 - z1;
    const len = Math.hypot(dx, dz);
    const cx = (x1 + x2) / 2;
    const cz = (z1 + z2) / 2;
    const horizontal = Math.abs(dx) >= Math.abs(dz);
    const g = new THREE.Group();
    g.position.set(cx, 0, cz);
    if (horizontal) g.rotation.y = Math.PI / 2;
    box(width, 0.25, len, 0x5c636e, 0, -0.1, 0, g);
    for (const side of [-width / 2 + 0.15, width / 2 - 0.15]) {
      box(0.1, 0.1, len, C.yellow, side, 0.65, 0, g);
      for (let pz = -len / 2 + 0.4; pz <= len / 2 - 0.4; pz += 1.5) {
        cyl(0.06, 0.06, 0.65, C.yellow, side, 0.32, pz, g, 8);
      }
    }
    scene.add(g);
    if (horizontal) {
      walkRects.push({ minX: Math.min(x1, x2) - 0.6, maxX: Math.max(x1, x2) + 0.6, minZ: cz - width / 2 + 0.35, maxZ: cz + width / 2 - 0.35 });
    } else {
      walkRects.push({ minX: cx - width / 2 + 0.35, maxX: cx + width / 2 - 0.35, minZ: Math.min(z1, z2) - 0.6, maxZ: Math.max(z1, z2) + 0.6 });
    }
  }

  bridge(-8, 0.5, -14, 0.5);
  bridge(0.5, -7, 0.5, -14);
  bridge(8, -1, 14, -1);
  bridge(0, 7, 0, 13.5);
  bridge(26, -2, 31.5, -2);

  bus(-3.5, -2.2, 0);
  cone(1.5, 2.5);
  cone(2.6, 2.5);
  shop(-5.2, 4.5, C.white, 0x5b8def, Math.PI / 2);
  stall(5.5, -4.2, C.orange, -Math.PI / 2);
  mailbox(6.2, 3.8, 0);
  lamp(6.2, -5.2);
  lamp(-6.2, 5.2);
  lamp(0.5, 5.5);

  tree(-25, -3.5, 1.15);
  tree(-24.5, 5.2, 0.95);
  tree(-17.5, -4.0, 1.0);
  stall(-17.8, 4.8, 0x6ec6ca, 0);
  bench(-21, -4.5, 0);
  bench(-21, 6.2, Math.PI);
  lamp(-15.8, -1.8);
  lamp(-24.5, 1.0);

  school(1, -21);
  shop(-5.5, -17.5, 0xfff3d6, C.orange, 0);
  stall(6.2, -17.5, C.yellow, 0);
  mailbox(5.2, -15.5, 0);
  tree(-7.2, -16.2, 0.9);
  tree(7.5, -15.8, 0.95);
  lamp(-3.5, -15.5);
  lamp(4.0, -15.5);

  shop(22.5, -7.2, C.white, 0x4ea8de, -Math.PI / 2);
  stall(22.5, 3.5, C.orange, -Math.PI / 2);
  bench(24.2, -2.0, -Math.PI / 2);
  lamp(15.5, -7.8);
  lamp(15.5, 4.2);

  stall(-4.5, 17.5, C.orange, 0);
  stall(0.0, 17.5, C.yellow, 0);
  stall(4.5, 17.5, 0x6ec6ca, 0);
  shop(-5.2, 22.2, 0xfff3d6, 0xe8743b, Math.PI);
  lamp(-6.0, 16.0);
  lamp(6.0, 16.0);

  lighthouse(38.5, -2.0);
  bench(34.5, 2.2, -Math.PI / 2);
  tree(34.5, -6.2, 0.9);
  lamp(33.2, -5.0);
  lamp(33.2, 1.2);

  // 9. 大頭公仔角色與配件、多款式寵物
  function attachHairDecor(head, styleId, hairColor) {
    const oldDecor = head.children.filter((ch) => ch.userData && ch.userData.isHairDecor);
    for (const dObj of oldDecor) head.remove(dObj);
    if (styleId === 'bun') {
      const bun = ball(0.18, hairColor, 0, 0.42, -0.06, head, 1);
      bun.userData.isHairDecor = true;
    } else if (styleId === 'pigtails') {
      const leftTail = ball(0.16, hairColor, -0.38, 0.14, -0.05, head, 1);
      const rightTail = ball(0.16, hairColor, 0.38, 0.14, -0.05, head, 1);
      leftTail.userData.isHairDecor = true;
      rightTail.userData.isHairDecor = true;
    } else if (styleId === 'cap') {
      const brim = box(0.46, 0.06, 0.26, C.yellow, 0, 0.24, 0.28, head);
      brim.userData.isHairDecor = true;
    }
  }

  function applyAccessoryToChibi(ch, accId) {
    const oldAcc = ch.userData.accNodes || [];
    for (const n of oldAcc) if (n.parent) n.parent.remove(n);
    const nextAcc = [];
    const head = ch.userData.head;
    if (accId === 'glasses') {
      nextAcc.push(box(0.44, 0.11, 0.06, 0x1d2026, 0, 0.02, 0.37, head));
    } else if (accId === 'bag') {
      nextAcc.push(box(0.32, 0.36, 0.18, 0x5b8def, 0, 0.75, -0.24, ch));
    } else if (accId === 'bow') {
      nextAcc.push(ball(0.08, 0xe63946, -0.08, 0.98, 0.23, ch, 1), ball(0.08, 0xe63946, 0.08, 0.98, 0.23, ch, 1));
    } else if (accId === 'crown') {
      nextAcc.push(cyl(0.16, 0.13, 0.14, C.yellow, 0, 0.43, 0, head, 6));
    }
    ch.userData.accNodes = nextAcc;
  }

  function makeChibi({ shirt = C.orange, pants = 0x3b4d6b, hair = 0x2b1d14, hairStyle = 'short', helmet = null, bag = null, targetScene = scene } = {}) {
    const root = new THREE.Group();
    const torsoMat = makeMat(shirt);
    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.24, 0.34, 6, 12), torsoMat);
    torso.position.y = 0.72;
    torso.castShadow = true;
    root.add(torso);

    const head = new THREE.Group();
    head.position.y = 1.32;
    ball(0.38, 0xffdfc4, 0, 0, 0, head, 2);
    ball(0.04, 0x222222, -0.13, 0.02, 0.35, head, 1);
    ball(0.04, 0x222222, 0.13, 0.02, 0.35, head, 1);

    const capMat = makeMat(helmet !== null ? helmet : hair);
    const cap = new THREE.Mesh(
      new THREE.SphereGeometry(helmet !== null ? 0.41 : 0.4, 14, 10, 0, Math.PI * 2, 0, helmet !== null ? Math.PI * 0.58 : Math.PI * 0.55),
      capMat
    );
    cap.position.set(0, helmet !== null ? 0.03 : 0.04, helmet !== null ? 0 : -0.03);
    cap.castShadow = true;
    head.add(cap);
    if (helmet === null) attachHairDecor(head, hairStyle, hair);
    root.add(head);

    function limbPivot(r, len, color, px, py) {
      const pivot = new THREE.Group();
      pivot.position.set(px, py, 0);
      const m = new THREE.Mesh(new THREE.CapsuleGeometry(r, len, 4, 8), makeMat(color));
      m.position.y = -len / 2;
      m.castShadow = true;
      pivot.add(m);
      root.add(pivot);
      return pivot;
    }

    const armMat = makeMat(shirt);
    const armL = limbPivot(0.075, 0.24, armMat, -0.32, 0.92);
    const armR = limbPivot(0.075, 0.24, armMat, 0.32, 0.92);
    const legL = limbPivot(0.09, 0.24, pants, -0.12, 0.48);
    const legR = limbPivot(0.09, 0.24, pants, 0.12, 0.48);

    root.userData = { head, torsoMat, armL, armR, legL, legR, capMat, accNodes: [], phase: 0 };
    if (bag !== null) applyAccessoryToChibi(root, 'bag');
    targetScene.add(root);
    return root;
  }

  function makePet(petOption = PET_OPTIONS[0], targetScene = scene) {
    const pet = new THREE.Group();
    const furMat = makeMat(petOption.color);
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.14, 0.22, 5, 10), furMat);
    body.rotation.x = Math.PI / 2;
    body.position.set(0, 0.22, 0);
    body.castShadow = true;
    pet.add(body);

    const petHead = new THREE.Group();
    petHead.position.set(0, 0.36, 0.18);
    ball(0.19, furMat, 0, 0, 0, petHead, 1);
    const earGroup = new THREE.Group();
    petHead.add(earGroup);
    ball(0.025, 0x222222, -0.065, 0.02, 0.17, petHead, 1);
    ball(0.025, 0x222222, 0.065, 0.02, 0.17, petHead, 1);
    pet.add(petHead);

    const tailPivot = new THREE.Group();
    tailPivot.position.set(0, 0.26, -0.18);
    const tail = new THREE.Mesh(new THREE.CapsuleGeometry(0.035, 0.22, 4, 8), furMat);
    tail.rotation.x = -0.65;
    tail.position.set(0, 0.08, -0.08);
    tail.castShadow = true;
    tailPivot.add(tail);
    pet.add(tailPivot);

    function petLeg(lx, lz) {
      const pLeg = new THREE.Group();
      pLeg.position.set(lx, 0.14, lz);
      const m = new THREE.Mesh(new THREE.CapsuleGeometry(0.04, 0.1, 4, 6), furMat);
      m.position.y = -0.05;
      m.castShadow = true;
      pLeg.add(m);
      pet.add(pLeg);
      return pLeg;
    }

    pet.userData = {
      flLeg: petLeg(-0.08, 0.1),
      frLeg: petLeg(0.08, 0.1),
      blLeg: petLeg(-0.08, -0.1),
      brLeg: petLeg(0.08, -0.1),
      tailPivot,
      earGroup,
      furMat,
      tail,
      phase: 0,
    };
    applyPetAppearance(pet, petOption);
    targetScene.add(pet);
    return pet;
  }

  function applyPetAppearance(petObj, petOpt) {
    petObj.userData.furMat.color.setHex(petOpt.color);
    const earGroup = petObj.userData.earGroup;
    while (earGroup.children.length > 0) earGroup.remove(earGroup.children[0]);
    if (petOpt.earType === 'bunny') {
      cyl(0.035, 0.045, 0.26, petObj.userData.furMat, -0.08, 0.26, 0, earGroup, 6);
      cyl(0.035, 0.045, 0.26, petObj.userData.furMat, 0.08, 0.26, 0, earGroup, 6);
      petObj.userData.tail.scale.set(1.5, 0.5, 1.5);
    } else if (petOpt.earType === 'dog') {
      box(0.08, 0.14, 0.07, petObj.userData.furMat, -0.14, 0.14, 0.02, earGroup);
      box(0.08, 0.14, 0.07, petObj.userData.furMat, 0.14, 0.14, 0.02, earGroup);
      petObj.userData.tail.scale.set(1.1, 0.9, 1.1);
    } else {
      cyl(0.01, 0.07, 0.12, petObj.userData.furMat, -0.11, 0.18, 0, earGroup, 4);
      cyl(0.01, 0.07, 0.12, petObj.userData.furMat, 0.11, 0.18, 0, earGroup, 4);
      petObj.userData.tail.scale.set(1, 1, 1);
    }
  }

  function animateWalk(ch, amount, dt) {
    const u = ch.userData;
    u.phase += dt * 10 * amount;
    const sw = Math.sin(u.phase) * 0.7 * amount;
    u.legL.rotation.x = sw;
    u.legR.rotation.x = -sw;
    u.armL.rotation.x = -sw;
    u.armR.rotation.x = sw;
  }

  const player = makeChibi({ shirt: C.orange, hair: 0x2b1d14, hairStyle: 'short', targetScene: scene });
  player.position.set(2.5, 0, 3.5);

  const playerLanternGlow = new THREE.Mesh(
    new THREE.CircleGeometry(2.4, 24),
    new THREE.MeshBasicMaterial({ color: 0xffe066, transparent: true, opacity: 0.25, depthWrite: false })
  );
  playerLanternGlow.rotation.x = -Math.PI / 2;
  playerLanternGlow.position.set(0, 0.04, 0);
  playerLanternGlow.visible = false;
  player.add(playerLanternGlow);

  const playerLanternLight = new THREE.PointLight(0xffcf4d, 0, 10, 1.5);
  playerLanternLight.position.set(0, 1.6, 0);
  player.add(playerLanternLight);

  const followerPet = makePet(PET_OPTIONS[0], scene);
  followerPet.position.set(2.5, 0, 4.5);

  const previewChibi = makeChibi({ shirt: C.orange, hair: 0x2b1d14, hairStyle: 'short', targetScene: previewScene });
  previewChibi.position.set(-0.22, 0, 0);
  const previewPet = makePet(PET_OPTIONS[0], previewScene);
  previewPet.position.set(0.55, 0, 0.15);

  function syncCharacterAndPetAppearance() {
    const shirtObj = SHIRT_OPTIONS[playerConfig.shirtIdx] || SHIRT_OPTIONS[0];
    const styleObj = HAIR_STYLE_OPTIONS[playerConfig.hairStyleIdx] || HAIR_STYLE_OPTIONS[0];
    const hairObj = HAIR_COLOR_OPTIONS[playerConfig.hairColorIdx] || HAIR_COLOR_OPTIONS[0];
    const accObj = ACCESSORY_OPTIONS[playerConfig.accessoryIdx] || ACCESSORY_OPTIONS[0];
    const petObj = PET_OPTIONS[playerConfig.petIdx] || PET_OPTIONS[0];

    for (const ch of [player, previewChibi]) {
      ch.userData.torsoMat.color.setHex(shirtObj.hex);
      ch.userData.armL.children[0].material.color.setHex(shirtObj.hex);
      ch.userData.armR.children[0].material.color.setHex(shirtObj.hex);
      ch.userData.capMat.color.setHex(styleObj.id === 'cap' ? shirtObj.hex : hairObj.hex);
      attachHairDecor(ch.userData.head, styleObj.id, hairObj.hex);
      applyAccessoryToChibi(ch, accObj.id);
    }
    applyPetAppearance(followerPet, petObj);
    applyPetAppearance(previewPet, petObj);
  }
  syncCharacterAndPetAppearance();

  const walkers = [
    { mesh: makeChibi({ shirt: 0xf2a6b8, helmet: C.yellow, bag: C.orange }), path: [new THREE.Vector3(-18.5, 0, -1.5), new THREE.Vector3(-22.5, 0, -1.5), new THREE.Vector3(-22.5, 0, 3.2), new THREE.Vector3(-18.5, 0, 3.2)], idx: 0, speed: 2.0 },
    { mesh: makeChibi({ shirt: 0x6ec6ca, hair: 0x4a3525 }), path: [new THREE.Vector3(17.5, 0, -5.5), new THREE.Vector3(19.8, 0, -5.5), new THREE.Vector3(19.8, 0, 2.2), new THREE.Vector3(17.5, 0, 2.2)], idx: 0, speed: 1.8 },
    { mesh: makeChibi({ shirt: 0x8fd19e, pants: 0x2f3e46, bag: C.yellow }), path: [new THREE.Vector3(-2.5, 0, 4.5), new THREE.Vector3(4.2, 0, 4.5), new THREE.Vector3(4.2, 0, 1.5), new THREE.Vector3(-2.5, 0, 1.5)], idx: 0, speed: 1.7 },
    { mesh: makeChibi({ shirt: 0xffb703, helmet: 0xef476f }), path: [new THREE.Vector3(-3.2, 0, -15.4), new THREE.Vector3(4.5, 0, -15.4), new THREE.Vector3(4.5, 0, -16.4), new THREE.Vector3(-3.2, 0, -16.4)], idx: 0, speed: 1.6 },
    { mesh: makeChibi({ shirt: 0xa78bfa, hair: 0x2b1d14 }), path: [new THREE.Vector3(-4.5, 0, 19.8), new THREE.Vector3(4.5, 0, 19.8), new THREE.Vector3(4.5, 0, 21.5), new THREE.Vector3(-4.5, 0, 21.5)], idx: 0, speed: 1.6 },
  ];
  walkers.forEach((w) => w.mesh.position.copy(w.path[0]));

  const cyclist = new THREE.Group();
  bike(cyclist);
  const rider = makeChibi({ shirt: 0x5b8def, helmet: C.white });
  rider.position.set(0, 0.22, -0.05);
  rider.userData.armL.rotation.x = -0.95;
  rider.userData.armR.rotation.x = -0.95;
  cyclist.add(rider);
  scene.add(cyclist);
  let bikeT = 0;

  // 10. 集章點、金幣與互動點
  const stamps = [
    { no: '03', name: '交通', x: 2.5, z: -2.2, done: false },
    { no: '08', name: '公園', x: -20.5, z: 1.0, done: false },
    { no: '05', name: '學校', x: 1.0, z: -15.6, done: false },
    { no: '15', name: '水岸', x: 18.2, z: -2.0, done: false },
    { no: '06', name: '市場', x: 0.0, z: 15.5, done: false },
    { no: '12', name: '燈塔', x: 34.8, z: -2.0, done: false },
  ];

  for (const st of stamps) {
    const circle = new THREE.Mesh(
      new THREE.CircleGeometry(0.85, 24),
      new THREE.MeshBasicMaterial({ color: C.orange })
    );
    circle.rotation.x = -Math.PI / 2;
    circle.position.set(st.x, 0.03, st.z);
    scene.add(circle);
    st.mesh = circle;
  }

  // ==========================================
  // 10.5 使用 mp.js 連接老師全班共用伺服器
  // ==========================================
  function connectToClassServer() {
    if (typeof MP === 'undefined') return;

    // 連線到老師的全班共用主機
    MP.connect(SERVER_URL, {
      nickname: playerConfig.nickname,
      avatarId: playerConfig.shirtIdx,
    });

    // 監聽線上玩家位置更新
    MP.on('players', (playersList) => {
      const list = Array.isArray(playersList) ? playersList : Object.values(playersList || {});
      const activeIds = new Set();

      for (const info of list) {
        if (!info || info.isSelf || (MP.id && info.id === MP.id)) continue;
        activeIds.add(info.id);

        let remote = remoteAvatars.get(info.id);
        if (!remote) {
          const shirtOpt = SHIRT_OPTIONS[(info.avatarId || 0) % SHIRT_OPTIONS.length] || SHIRT_OPTIONS[0];
          const mesh = makeChibi({ shirt: shirtOpt.hex, hair: 0x2b1d14, hairStyle: 'short', targetScene: scene });
          mesh.position.set(info.x || 0, 0, info.z || 0);
          remote = {
            mesh,
            nickname: info.nickname || '旅人',
            targetX: info.x || 0,
            targetZ: info.z || 0,
            targetFacing: info.facing || 0,
          };
          remoteAvatars.set(info.id, remote);
        } else {
          remote.nickname = info.nickname || remote.nickname;
          remote.targetX = info.x ?? remote.targetX;
          remote.targetZ = info.z ?? remote.targetZ;
          remote.targetFacing = info.facing ?? remote.targetFacing;
        }
      }

      for (const [id, remote] of remoteAvatars.entries()) {
        if (!activeIds.has(id)) {
          scene.remove(remote.mesh);
          remoteAvatars.delete(id);
        }
      }
    });

    // 監聽全班即時排行榜
    MP.on('rank', (rankList) => {
      leaderboard = Array.isArray(rankList) ? rankList : [];
    });

    // 監聽老師開啟新一局重置
    MP.on('roundReset', () => {
      for (const st of stamps) {
        st.done = false;
        st.mesh.material.color.setHex(C.orange);
      }
      player.position.set(2.5, 0, 3.5);
      moveTarget = null;
      MP.move(player.position.x, player.position.z, player.rotation.y);
      MP.progress(0, 0);
      showBubble('老師已開啟新一局！集章紀錄已重置！', 4.0);
    });

    // 監聽聊天與全班廣播訊息
    MP.onMessage((msg) => {
      if (!msg) return;
      if (msg.text) {
        showBubble(`${msg.nickname || '同學'}：${msg.text}`, 3.5);
      } else if (msg.type === 'wave') {
        showBubble(`${msg.nickname || '同學'} 向大家揮了揮手 👋`, 3.0);
      }
    });
  }

  const coinCoords = [
    [-19.5, -2.5], [-22.0, 3.5], [2.5, -17.5], [19.5, -5.5],
    [2.0, 20.5], [35.2, 0.5], [4.2, 1.5], [-17.2, 1.5],
  ];
  const coins = coinCoords.map(([cx, cz]) => {
    const mesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.32, 0.32, 0.1, 16),
      new THREE.MeshLambertMaterial({ color: C.yellow, emissive: 0xd99b00, emissiveIntensity: 0.35, flatShading: true })
    );
    mesh.rotation.z = Math.PI / 2;
    mesh.position.set(cx, 0.75, cz);
    mesh.castShadow = true;
    scene.add(mesh);
    return { x: cx, z: cz, collected: false, mesh };
  });
  let coinBalance = 0;
  let petCelebrateTimer = 0;

  const interactSpots = [
    { x: -5.2, z: 4.5, msg: '雜貨店老闆：歡迎光臨！按 B 可以用金幣兌換實用道具喔～' },
    { x: 0.0, z: 17.5, msg: '市集攤販：多撿一點金幣，換「疾風跑鞋」跑超快！' },
    { x: 35.5, z: -2.0, msg: '燈塔守望員：晚上燈塔會照亮海面，按 R 可重設視角！' },
  ];
  let activeBubbleText = '';
  let bubbleTimer = 0;

  function showBubble(msg, sec = 3.5) {
    activeBubbleText = msg;
    bubbleTimer = sec;
  }

  function triggerNearbyInteraction() {
    for (const spot of interactSpots) {
      if (Math.hypot(player.position.x - spot.x, player.position.z - spot.z) < 3.6) {
        showBubble(spot.msg, 4.0);
        return;
      }
    }
    if (typeof MP !== 'undefined') {
      MP.send('wave', { nickname: playerConfig.nickname });
    }
    const petName = PET_OPTIONS[playerConfig.petIdx].label;
    showBubble(`${playerConfig.nickname} 和${petName}向全班揮手打招呼！`, 3.0);
  }

  function buyShopItem(item) {
    if (ownedItems[item.id]) {
      showBubble(`你已經擁有「${item.name}」囉！`, 2.5);
      return;
    }
    if (coinBalance < item.cost) {
      showBubble(`金幣不足！還需要 ${item.cost - coinBalance} 枚金幣才能兌換「${item.name}」。`, 3.0);
      return;
    }
    coinBalance -= item.cost;
    ownedItems[item.id] = true;
    if (item.id === 'lantern') {
      playerLanternGlow.visible = true;
      playerLanternLight.intensity = 4.2;
    } else if (item.id === 'treat') {
      petCelebrateTimer = 2.6;
    }
    showBubble(`兌換成功！獲得「${item.name}」：${item.desc}`, 4.0);
  }

  let moveTarget = null;
  const raycaster = new THREE.Raycaster();
  const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

  function canWalk(x, z, radius = 0.35) {
    const onWalk = walkRects.some((w) => x >= w.minX && x <= w.maxX && z >= w.minZ && z <= w.maxZ);
    if (!onWalk) return false;
    for (const b of blockRects) {
      if (x + radius > b.minX && x - radius < b.maxX && z + radius > b.minZ && z - radius < b.maxZ) return false;
    }
    for (const c of blockCircles) {
      if (Math.hypot(x - c.x, z - c.z) < radius + c.r) return false;
    }
    return true;
  }

  function tryMoveEntity(obj, dx, dz, radius = 0.35) {
    const nx = obj.position.x + dx;
    const nz = obj.position.z + dz;
    if (canWalk(nx, nz, radius)) {
      obj.position.x = nx;
      obj.position.z = nz;
      return true;
    }
    let ok = false;
    if (canWalk(nx, obj.position.z, radius)) {
      obj.position.x = nx;
      ok = true;
    }
    if (canWalk(obj.position.x, nz, radius)) {
      obj.position.z = nz;
      ok = true;
    }
    return ok;
  }

  function updatePetFollow(dt, t) {
    const cu = followerPet.userData;
    cu.tailPivot.rotation.z = Math.sin(t * 6) * 0.35;
    if (petCelebrateTimer > 0) {
      petCelebrateTimer = Math.max(0, petCelebrateTimer - dt);
      followerPet.rotation.y += dt * 9;
      followerPet.position.y = Math.abs(Math.sin(t * 14)) * 0.45;
      return;
    }
    const backX = player.position.x - Math.sin(player.rotation.y) * 1.1;
    const backZ = player.position.z - Math.cos(player.rotation.y) * 1.1;
    const goalX = canWalk(backX, backZ, 0.24) ? backX : player.position.x;
    const goalZ = canWalk(backX, backZ, 0.24) ? backZ : player.position.z;
    const dx = goalX - followerPet.position.x;
    const dz = goalZ - followerPet.position.z;
    const dist = Math.hypot(dx, dz);

    if (dist > 0.25) {
      const followSpeed = Math.min(9.5, Math.max(3.8, dist * 4.8));
      const vx = dx / dist;
      const vz = dz / dist;
      const moved = tryMoveEntity(followerPet, vx * followSpeed * dt, vz * followSpeed * dt, 0.24);
      followerPet.rotation.y = Math.atan2(vx, vz);
      if (moved) {
        cu.phase += dt * 14;
        const legSwing = Math.sin(cu.phase) * 0.55;
        cu.flLeg.rotation.x = legSwing;
        cu.brLeg.rotation.x = legSwing;
        cu.frLeg.rotation.x = -legSwing;
        cu.blLeg.rotation.x = -legSwing;
        followerPet.position.y = ownedItems.treat ? Math.abs(Math.sin(cu.phase)) * 0.22 : 0;
        return;
      }
    }
    followerPet.position.y = ownedItems.treat ? Math.abs(Math.sin(t * 5)) * 0.08 : 0;
    cu.flLeg.rotation.x *= 0.8;
    cu.frLeg.rotation.x *= 0.8;
    cu.blLeg.rotation.x *= 0.8;
    cu.brLeg.rotation.x *= 0.8;
  }

  const rotLeftBtn = { x: 0, y: 246, w: 78, h: 28 };
  const rotRightBtn = { x: 0, y: 246, w: 78, h: 28 };
  const shopToggleBtn = { x: 0, y: 282, w: 172, h: 30 };
  const chatBtn = { x: 16, y: 0, w: 120, h: 28 };

  function syncHudButtons() {
    rotLeftBtn.x = p.width - 188;
    rotRightBtn.x = p.width - 94;
    shopToggleBtn.x = p.width - 188;
    chatBtn.y = p.height - 44;
  }

  function update(dt, t) {
    syncHudButtons();
    if (bubbleTimer > 0) {
      bubbleTimer = Math.max(0, bubbleTimer - dt);
      if (bubbleTimer === 0) activeBubbleText = '';
    }

    if (isNight) {
      starGroup.position.set(player.position.x, 0, player.position.z);
      starGroup.children.forEach((st) => {
        st.scale.setScalar(0.8 + Math.sin(t * 3.5 + st.userData.phase) * 0.35);
      });
      if (beaconLight) {
        beaconLight.position.x = Math.cos(t * 2.2) * 1.4;
        beaconLight.position.z = Math.sin(t * 2.2) * 1.4;
      }
    }

    if (!gameStarted) {
      previewChibi.rotation.y = Math.sin(t * 1.3) * 0.55;
      previewPet.rotation.y = Math.sin(t * 1.3 + 0.5) * 0.55;
      previewPet.userData.tailPivot.rotation.z = Math.sin(t * 6) * 0.35;
      camera.position.set(player.position.x + Math.sin(camAngle) * CAM_DIST_XZ, player.position.y + CAM_HEIGHT, player.position.z + Math.cos(camAngle) * CAM_DIST_XZ);
      camera.lookAt(player.position);
      sun.position.set(player.position.x + 18, 32, player.position.z + 14);
      sun.target.position.copy(player.position);
      return;
    }

    for (const c of coins) {
      if (c.collected) continue;
      c.mesh.rotation.y += dt * 2.8;
      c.mesh.position.y = 0.75 + Math.sin(t * 4 + c.x) * 0.12;
      if (Math.hypot(player.position.x - c.x, player.position.z - c.z) < 1.05) {
        c.collected = true;
        c.mesh.visible = false;
        coinBalance += 1;
        showBubble(`撿到金幣！目前持有 ${coinBalance} 枚金幣（按 B 可兌換道具）`, 2.4);
      }
    }

    let rotInput = 0;
    if (p.keyIsDown(81)) rotInput -= 1;
    if (p.keyIsDown(69)) rotInput += 1;
    const overLeft = p.mouseIsPressed && p.mouseButton === p.LEFT && isInsideRect(rotLeftBtn, p.mouseX, p.mouseY);
    const overRight = p.mouseIsPressed && p.mouseButton === p.LEFT && isInsideRect(rotRightBtn, p.mouseX, p.mouseY);
    if (overLeft) rotInput -= 1;
    if (overRight) rotInput += 1;
    if (rotInput !== 0) {
      camAngle += rotInput * 1.8 * dt;
      syncCameraBasis();
    }

    let kx = 0;
    let ky = 0;
    if (!shopOpen) {
      if (p.keyIsDown(p.LEFT_ARROW) || p.keyIsDown(65)) kx -= 1;
      if (p.keyIsDown(p.RIGHT_ARROW) || p.keyIsDown(68)) kx += 1;
      if (p.keyIsDown(p.UP_ARROW) || p.keyIsDown(87)) ky += 1;
      if (p.keyIsDown(p.DOWN_ARROW) || p.keyIsDown(83)) ky -= 1;
    }

    let mx = 0;
    let mz = 0;
    const speed = ownedItems.shoes ? 9.0 : 6.0;

    if (kx !== 0 || ky !== 0) {
      moveTarget = null;
      mx = SCREEN_RIGHT.x * kx + SCREEN_UP.x * ky;
      mz = SCREEN_RIGHT.z * kx + SCREEN_UP.z * ky;
      const len = Math.hypot(mx, mz);
      mx /= len;
      mz /= len;
    } else if (moveTarget && !shopOpen) {
      const dx = moveTarget.x - player.position.x;
      const dz = moveTarget.z - player.position.z;
      const dist = Math.hypot(dx, dz);
      if (dist < 0.2) moveTarget = null;
      else {
        mx = dx / dist;
        mz = dz / dist;
      }
    }

    if (mx !== 0 || mz !== 0) {
      const moved = tryMoveEntity(player, mx * speed * dt, mz * speed * dt, 0.35);
      player.rotation.y = Math.atan2(mx, mz);
      animateWalk(player, moved ? (ownedItems.shoes ? 1.3 : 1) : 0, dt);
      if (!moved) moveTarget = null;

      // 透過 MP.move 傳送位置給全班共用伺服器
      if (moved && typeof MP !== 'undefined' && t - lastMoveEmitTime > 0.08) {
        MP.move(Number(player.position.x.toFixed(2)), Number(player.position.z.toFixed(2)), Number(player.rotation.y.toFixed(2)));
        lastMoveEmitTime = t;
      }
    } else {
      animateWalk(player, 0, dt);
    }

    // 平滑更新其他線上玩家的 3D 模型
    for (const remote of remoteAvatars.values()) {
      const rdx = remote.targetX - remote.mesh.position.x;
      const rdz = remote.targetZ - remote.mesh.position.z;
      if (Math.hypot(rdx, rdz) > 0.02) {
        remote.mesh.position.x += rdx * Math.min(1, dt * 12);
        remote.mesh.position.z += rdz * Math.min(1, dt * 12);
        animateWalk(remote.mesh, 1, dt);
      } else {
        animateWalk(remote.mesh, 0, dt);
      }
      remote.mesh.rotation.y = remote.targetFacing;
    }

    updatePetFollow(dt, t);

    for (const w of walkers) {
      const target = w.path[w.idx];
      const dx = target.x - w.mesh.position.x;
      const dz = target.z - w.mesh.position.z;
      const dist = Math.hypot(dx, dz);
      if (dist < 0.25) w.idx = (w.idx + 1) % w.path.length;
      else {
        const vx = dx / dist;
        const vz = dz / dist;
        w.mesh.position.x += vx * w.speed * dt;
        w.mesh.position.z += vz * w.speed * dt;
        w.mesh.rotation.y = Math.atan2(vx, vz);
        animateWalk(w.mesh, 0.85, dt);
      }
    }

    bikeT += dt * 0.9;
    cyclist.position.set(16.2, 0, -2 + Math.sin(bikeT) * 5);
    cyclist.rotation.y = Math.cos(bikeT) >= 0 ? 0 : Math.PI;
    rider.userData.legL.rotation.x = Math.sin(bikeT * 10) * 0.55 - 0.35;
    rider.userData.legR.rotation.x = -Math.sin(bikeT * 10) * 0.55 - 0.35;

    for (const st of stamps) {
      if (!st.done && Math.hypot(player.position.x - st.x, player.position.z - st.z) < 1.3) {
        st.done = true;
        st.mesh.material.color.setHex(0x4caf50);
        // 透過 MP.progress 同步最新集章進度
        const doneCount = stamps.filter((s) => s.done).length;
        if (typeof MP !== 'undefined') MP.progress(doneCount, doneCount);
      }
    }

    camera.position.set(player.position.x + Math.sin(camAngle) * CAM_DIST_XZ, player.position.y + CAM_HEIGHT, player.position.z + Math.cos(camAngle) * CAM_DIST_XZ);
    camera.lookAt(player.position);
    sun.position.set(player.position.x + 18, 32, player.position.z + 14);
    sun.target.position.copy(player.position);
  }

  // 11. 進遊戲前角色與寵物自訂面板佈局
  function getCreatorLayout() {
    const panelW = Math.min(p.width - 32, 660);
    const panelH = Math.min(p.height - 32, 520);
    const px = (p.width - panelW) / 2;
    const py = (p.height - panelH) / 2;
    const leftX = px + 24;
    const inputW = Math.min(340, panelW - 260);
    const inputY = py + 76;

    return {
      panelW, panelH, px, py, leftX, inputY, inputW,
      shirtButtons: SHIRT_OPTIONS.map((_, idx) => ({ idx, x: leftX + idx * 52, y: py + 138, w: 44, h: 28 })),
      styleButtons: HAIR_STYLE_OPTIONS.map((_, idx) => ({ idx, x: leftX + idx * 78, y: py + 196, w: 70, h: 28 })),
      hairColorButtons: HAIR_COLOR_OPTIONS.map((_, idx) => ({ idx, x: leftX + idx * 56, y: py + 254, w: 48, h: 26 })),
      accessoryButtons: ACCESSORY_OPTIONS.map((_, idx) => ({ idx, x: leftX + (idx % 3) * 112, y: py + 310 + Math.floor(idx / 3) * 34, w: 104, h: 28 })),
      petButtons: PET_OPTIONS.map((_, idx) => ({ idx, x: leftX + idx * 82, y: py + 410, w: 74, h: 30 })),
      previewBox: { x: px + panelW - 216, y: py + 76, w: 192, h: 310 },
      startBtn: { x: px + panelW - 216, y: py + panelH - 64, w: 192, h: 42 },
    };
  }

  function getShopLayout() {
    const w = Math.min(p.width - 40, 460);
    const h = 330;
    const x = (p.width - w) / 2;
    const y = (p.height - h) / 2;
    return {
      x, y, w, h,
      itemBtns: SHOP_ITEMS.map((item, idx) => ({ item, x: x + w - 112, y: y + 76 + idx * 72, w: 90, h: 34 })),
      closeBtn: { x: x + w - 46, y: y + 14, w: 30, h: 28 },
    };
  }

  function syncNicknameInputDom() {
    if (!nicknameInputEl) return;
    if (gameStarted) {
      nicknameInputEl.hide();
      return;
    }
    const lay = getCreatorLayout();
    nicknameInputEl.show();
    nicknameInputEl.position(lay.leftX, lay.inputY);
    nicknameInputEl.size(lay.inputW, 32);
  }

  function startGame() {
    const raw = nicknameInputEl ? nicknameInputEl.value().trim() : '';
    playerConfig.nickname = (raw || '旅人').slice(0, 12);
    gameStarted = true;
    syncNicknameInputDom();
    connectToClassServer();
    showBubble(`歡迎 ${playerConfig.nickname}！已連線至全班共用小鎮！`, 4.0);
  }

  function renderMainAndPreview() {
    const fullW = window.innerWidth;
    const fullH = window.innerHeight;
    renderer.setViewport(0, 0, fullW, fullH);
    renderer.setScissor(0, 0, fullW, fullH);
    renderer.render(scene, camera);

    if (!gameStarted) {
      const lay = getCreatorLayout();
      const pb = lay.previewBox;
      const vx = pb.x + 8;
      const vy = pb.y + 8;
      const vw = pb.w - 16;
      const vh = 200;
      const glY = fullH - (vy + vh);
      previewCamera.aspect = vw / vh;
      previewCamera.updateProjectionMatrix();
      renderer.setViewport(vx, glY, vw, vh);
      renderer.setScissor(vx, glY, vw, vh);
      renderer.render(previewScene, previewCamera);
    }
  }

  function drawCreatorScreen() {
    p.clear();
    syncNicknameInputDom();
    const lay = getCreatorLayout();

    p.fill(16, 26, 44, 155);
    p.noStroke();
    p.rect(0, 0, p.width, p.height);
    p.fill(255, 250);
    p.stroke('#333840');
    p.strokeWeight(2);
    p.rect(lay.px, lay.py, lay.panelW, lay.panelH, 18);

    p.noStroke();
    p.fill('#2d3138');
    p.textAlign(p.LEFT, p.TOP);
    p.textSize(20);
    p.textStyle(p.BOLD);
    p.text('建立你的小鎮角色與寵物', lay.leftX, lay.py + 20);
    p.textSize(12);
    p.text('暱稱（最多12字）', lay.leftX, lay.inputY - 18);

    p.text('衣服顏色', lay.leftX, lay.py + 118);
    for (const b of lay.shirtButtons) {
      const active = playerConfig.shirtIdx === b.idx;
      p.push();
      p.fill(SHIRT_OPTIONS[b.idx].css);
      p.stroke(active ? '#222222' : '#adb5bd');
      p.strokeWeight(active ? 3 : 1);
      p.rect(b.x, b.y, b.w, b.h, 7);
      if (active) {
        p.fill(255);
        p.noStroke();
        p.textAlign(p.CENTER, p.CENTER);
        p.text('✓', b.x + b.w / 2, b.y + b.h / 2 + 1);
      }
      p.pop();
    }

    p.fill('#2d3138');
    p.text('髮型', lay.leftX, lay.py + 176);
    for (const b of lay.styleButtons) {
      const active = playerConfig.hairStyleIdx === b.idx;
      p.push();
      p.fill(active ? '#e8743b' : '#f1f3f5');
      p.stroke(active ? '#e8743b' : '#ced4da');
      p.rect(b.x, b.y, b.w, b.h, 7);
      p.noStroke();
      p.fill(active ? '#ffffff' : '#2d3138');
      p.textAlign(p.CENTER, p.CENTER);
      p.textSize(12);
      p.text(HAIR_STYLE_OPTIONS[b.idx].label, b.x + b.w / 2, b.y + b.h / 2 + 1);
      p.pop();
    }

    p.fill('#2d3138');
    p.text('髮色', lay.leftX, lay.py + 234);
    for (const b of lay.hairColorButtons) {
      const active = playerConfig.hairColorIdx === b.idx;
      p.push();
      p.fill(HAIR_COLOR_OPTIONS[b.idx].css);
      p.stroke(active ? '#e8743b' : '#adb5bd');
      p.strokeWeight(active ? 3 : 1);
      p.rect(b.x, b.y, b.w, b.h, 7);
      p.pop();
    }

    p.fill('#2d3138');
    p.text('隨身配件', lay.leftX, lay.py + 290);
    for (const b of lay.accessoryButtons) {
      const active = playerConfig.accessoryIdx === b.idx;
      p.push();
      p.fill(active ? '#5b8def' : '#f1f3f5');
      p.stroke(active ? '#5b8def' : '#ced4da');
      p.rect(b.x, b.y, b.w, b.h, 7);
      p.noStroke();
      p.fill(active ? '#ffffff' : '#2d3138');
      p.textAlign(p.CENTER, p.CENTER);
      p.textSize(12);
      p.text(ACCESSORY_OPTIONS[b.idx].label, b.x + b.w / 2, b.y + b.h / 2 + 1);
      p.pop();
    }

    p.fill('#2d3138');
    p.text('選擇夥伴寵物', lay.leftX, lay.py + 390);
    for (const b of lay.petButtons) {
      const active = playerConfig.petIdx === b.idx;
      p.push();
      p.fill(active ? '#52b788' : '#f1f3f5');
      p.stroke(active ? '#52b788' : '#ced4da');
      p.rect(b.x, b.y, b.w, b.h, 7);
      p.noStroke();
      p.fill(active ? '#ffffff' : '#2d3138');
      p.textAlign(p.CENTER, p.CENTER);
      p.textSize(12);
      p.text(PET_OPTIONS[b.idx].label, b.x + b.w / 2, b.y + b.h / 2 + 1);
      p.pop();
    }

    const pb = lay.previewBox;
    const liveName = (nicknameInputEl ? nicknameInputEl.value().trim() : '') || '旅人';
    p.push();
    p.noFill();
    p.stroke('#adb5bd');
    p.strokeWeight(2);
    p.rect(pb.x, pb.y, pb.w, pb.h, 12);
    p.noStroke();
    p.fill('#2d3138');
    p.textAlign(p.CENTER, p.TOP);
    p.textSize(14);
    p.textStyle(p.BOLD);
    p.text(liveName, pb.x + pb.w / 2, pb.y + 216);
    p.textStyle(p.NORMAL);
    p.textSize(11);
    p.fill('#555b66');
    p.text(`配件：${ACCESSORY_OPTIONS[playerConfig.accessoryIdx].label}`, pb.x + pb.w / 2, pb.y + 240);
    p.text(`寵物：${PET_OPTIONS[playerConfig.petIdx].label}`, pb.x + pb.w / 2, pb.y + 260);
    p.text('即時 3D 造型預覽', pb.x + pb.w / 2, pb.y + 282);
    p.pop();

    p.push();
    p.fill('#e8743b');
    p.noStroke();
    p.rect(lay.startBtn.x, lay.startBtn.y, lay.startBtn.w, lay.startBtn.h, 10);
    p.fill(255);
    p.textAlign(p.CENTER, p.CENTER);
    p.textSize(15);
    p.textStyle(p.BOLD);
    p.text('加入全班探索 →', lay.startBtn.x + lay.startBtn.w / 2, lay.startBtn.y + lay.startBtn.h / 2 + 1);
    p.pop();
  }

  function drawShopModal() {
    const sLay = getShopLayout();
    p.push();
    p.fill(16, 26, 44, 150);
    p.noStroke();
    p.rect(0, 0, p.width, p.height);
    p.fill(255, 250);
    p.stroke('#e8743b');
    p.strokeWeight(2);
    p.rect(sLay.x, sLay.y, sLay.w, sLay.h, 16);

    p.noStroke();
    p.fill('#2d3138');
    p.textAlign(p.LEFT, p.TOP);
    p.textSize(18);
    p.textStyle(p.BOLD);
    p.text(`金幣道具兌換所（持有：${coinBalance} 枚）`, sLay.x + 20, sLay.y + 18);

    p.fill('#f1f3f5');
    p.stroke('#adb5bd');
    p.rect(sLay.closeBtn.x, sLay.closeBtn.y, sLay.closeBtn.w, sLay.closeBtn.h, 6);
    p.noStroke();
    p.fill('#2d3138');
    p.textAlign(p.CENTER, p.CENTER);
    p.textSize(13);
    p.text('✕', sLay.closeBtn.x + sLay.closeBtn.w / 2, sLay.closeBtn.y + sLay.closeBtn.h / 2);

    sLay.itemBtns.forEach((b, idx) => {
      const rowY = sLay.y + 66 + idx * 72;
      p.fill('#f8f9fa');
      p.stroke('#dee2e6');
      p.rect(sLay.x + 20, rowY, sLay.w - 40, 58, 10);
      p.noStroke();
      p.fill('#2d3138');
      p.textAlign(p.LEFT, p.TOP);
      p.textSize(14);
      p.textStyle(p.BOLD);
      p.text(`${b.item.name}（${b.item.cost} 金幣）`, sLay.x + 32, rowY + 10);
      p.textStyle(p.NORMAL);
      p.textSize(11);
      p.fill('#555b66');
      p.text(b.item.desc, sLay.x + 32, rowY + 32);

      const owned = ownedItems[b.item.id];
      const canBuy = !owned && coinBalance >= b.item.cost;
      p.fill(owned ? '#4caf50' : canBuy ? '#e8743b' : '#adb5bd');
      p.rect(b.x, b.y, b.w, b.h, 8);
      p.fill(255);
      p.textAlign(p.CENTER, p.CENTER);
      p.textSize(12);
      p.textStyle(p.BOLD);
      p.text(owned ? '已兌換 ✓' : '兌換', b.x + b.w / 2, b.y + b.h / 2 + 1);
    });
    p.pop();
  }

  function drawMultiplayerHUD() {
    const showList = leaderboard.slice(0, 8);
    const boxW = 215;
    const boxH = Math.max(84, 48 + showList.length * 22);

    p.push();
    p.fill(255, 235);
    p.noStroke();
    p.rect(16, 16, boxW, boxH, 10);

    p.fill('#2d3138');
    p.textAlign(p.LEFT, p.TOP);
    p.textSize(13);
    p.textStyle(p.BOLD);
    p.text(`🏆 全班即時排行榜`, 28, 26);

    p.textStyle(p.NORMAL);
    p.textSize(11);
    if (showList.length === 0) {
      p.fill('#666666');
      p.text(`線上旅人：${remoteAvatars.size + 1} 人`, 28, 50);
    } else {
      showList.forEach((item, i) => {
        const y = 50 + i * 22;
        p.fill(item.finishOrder !== null ? '#2e7d32' : '#444444');
        const status = item.finishOrder !== null ? `第${item.finishOrder}名` : `${item.correctCount || 0}/6章`;
        p.text(`#${item.rank || i + 1} ${item.nickname}`, 28, y);
        p.textAlign(p.RIGHT, p.TOP);
        p.text(status, 16 + boxW - 12, y);
        p.textAlign(p.LEFT, p.TOP);
      });
    }

    p.fill('#5b8def');
    p.rect(chatBtn.x, chatBtn.y, chatBtn.w, chatBtn.h, 8);
    p.fill('#ffffff');
    p.textAlign(p.CENTER, p.CENTER);
    p.textSize(11);
    p.textStyle(p.BOLD);
    p.text('💬 發送聊天訊息', chatBtn.x + chatBtn.w / 2, chatBtn.y + chatBtn.h / 2 + 0.5);
    p.pop();
  }

  function drawHUD() {
    if (!gameStarted) {
      drawCreatorScreen();
      return;
    }

    p.clear();
    syncHudButtons();

    // 其他線上玩家頭頂暱稱標籤
    for (const remote of remoteAvatars.values()) {
      const rv = new THREE.Vector3(remote.mesh.position.x, 2.08, remote.mesh.position.z).project(camera);
      if (rv.z > 1) continue;
      const rsx = ((rv.x + 1) / 2) * p.width;
      const rsy = ((1 - rv.y) / 2) * p.height;
      p.push();
      p.translate(rsx, rsy);
      p.fill(255, 225);
      p.stroke('#5b8def');
      p.strokeWeight(1.5);
      p.rectMode(p.CENTER);
      p.rect(0, 0, Math.max(52, remote.nickname.length * 13 + 20), 20, 10);
      p.noStroke();
      p.fill('#2d3138');
      p.textAlign(p.CENTER, p.CENTER);
      p.textSize(11);
      p.textStyle(p.BOLD);
      p.text(remote.nickname, 0, 1);
      p.pop();
    }

    // 自己頭頂暱稱標籤
    const pv = new THREE.Vector3(player.position.x, 2.08, player.position.z).project(camera);
    const psx = ((pv.x + 1) / 2) * p.width;
    const psy = ((1 - pv.y) / 2) * p.height;
    p.push();
    p.translate(psx, psy);
    p.fill(255, 240);
    p.stroke('#e8743b');
    p.strokeWeight(1.5);
    p.rectMode(p.CENTER);
    p.rect(0, 0, Math.max(56, playerConfig.nickname.length * 13 + 22), 22, 11);
    p.noStroke();
    p.fill('#2d3138');
    p.textAlign(p.CENTER, p.CENTER);
    p.textSize(11);
    p.textStyle(p.BOLD);
    p.text(playerConfig.nickname, 0, 1);
    p.pop();

    for (const pl of platforms) {
      const v = new THREE.Vector3(pl.x, pl.labelY, pl.z).project(camera);
      const sx = ((v.x + 1) / 2) * p.width;
      const sy = ((1 - v.y) / 2) * p.height;
      p.push();
      p.translate(sx, sy);
      p.fill(255);
      p.stroke(51);
      p.strokeWeight(1.5);
      p.rectMode(p.CENTER);
      p.rect(0, 0, 74, 26, 13);
      p.noStroke();
      p.fill(51);
      p.textAlign(p.CENTER, p.CENTER);
      p.textSize(12);
      p.text(`${pl.no} ${pl.name}`, 0, 1);
      p.pop();
    }

    drawMultiplayerHUD();

    const count = stamps.filter((s) => s.done).length;
    p.fill(255, 235);
    p.noStroke();
    p.rect(p.width - 188, 16, 172, 224, 10);
    p.fill(51);
    p.textSize(13);
    p.textStyle(p.BOLD);
    p.text(`${playerConfig.nickname} 的集章：${count}/${stamps.length}`, p.width - 174, 38);
    p.textStyle(p.NORMAL);
    stamps.forEach((st, i) => {
      p.fill(st.done ? '#2e7d32' : '#555555');
      p.text(`${st.no} ${st.name} ${st.done ? '✓' : ''}`, p.width - 174, 62 + i * 21);
    });
    p.fill('#b26a00');
    p.textSize(12);
    p.text(`持有金幣：${coinBalance} 枚`, p.width - 174, 194);
    p.fill('#666666');
    p.textSize(11);
    p.text(`${isNight ? '🌙 晚上' : '☀️ 早上'}(N)｜重設(R)｜揮手(F)`, p.width - 174, 220);

    for (const [btn, label] of [[rotLeftBtn, '↺ 左轉'], [rotRightBtn, '↻ 右轉']]) {
      p.push();
      p.fill(255, 240);
      p.stroke('#555b66');
      p.strokeWeight(1);
      p.rect(btn.x, btn.y, btn.w, btn.h, 7);
      p.noStroke();
      p.fill('#2d3138');
      p.textAlign(p.CENTER, p.CENTER);
      p.textSize(12);
      p.text(label, btn.x + btn.w / 2, btn.y + btn.h / 2 + 0.5);
      p.pop();
    }

    p.push();
    p.fill('#f2c230');
    p.stroke('#8c6200');
    p.strokeWeight(1);
    p.rect(shopToggleBtn.x, shopToggleBtn.y, shopToggleBtn.w, shopToggleBtn.h, 8);
    p.noStroke();
    p.fill('#2d3138');
    p.textAlign(p.CENTER, p.CENTER);
    p.textSize(12);
    p.textStyle(p.BOLD);
    p.text('🎁 金幣兌換道具 (B)', shopToggleBtn.x + shopToggleBtn.w / 2, shopToggleBtn.y + shopToggleBtn.h / 2 + 0.5);
    p.pop();

    if (activeBubbleText) {
      p.push();
      p.rectMode(p.CENTER);
      p.fill(255, 248);
      p.stroke('#e8743b');
      p.strokeWeight(2);
      p.rect(p.width / 2, p.height - 54, Math.min(p.width - 40, 520), 46, 12);
      p.noStroke();
      p.fill('#2d3138');
      p.textAlign(p.CENTER, p.CENTER);
      p.textSize(13);
      p.text(activeBubbleText, p.width / 2, p.height - 54);
      p.pop();
    }

    if (count === stamps.length && !shopOpen) {
      p.push();
      p.rectMode(p.CENTER);
      p.fill(255, 248);
      p.stroke('#4caf50');
      p.strokeWeight(2.5);
      p.rect(p.width / 2, 56, 320, 48, 14);
      p.noStroke();
      p.fill('#2e7d32');
      p.textAlign(p.CENTER, p.CENTER);
      p.textSize(17);
      p.textStyle(p.BOLD);
      p.text(`恭喜 ${playerConfig.nickname} 集齊全部章節！`, p.width / 2, 56);
      p.pop();
    }

    if (shopOpen) drawShopModal();
  }

  let dragRotating = false;
  let dragDistance = 0;
  let lastDragX = 0;

  function isInsideRect(r, mx, my) {
    return mx >= r.x && mx <= r.x + r.w && my >= r.y && my <= r.y + r.h;
  }

  p.setup = () => {
    const cnv = p.createCanvas(window.innerWidth, window.innerHeight);
    cnv.style('position', 'fixed');
    cnv.style('top', '0');
    cnv.style('left', '0');
    cnv.style('z-index', '2');
    cnv.style('pointer-events', 'auto');

    nicknameInputEl = p.createInput(playerConfig.nickname);
    nicknameInputEl.attribute('maxlength', '12');
    nicknameInputEl.attribute('placeholder', '請輸入暱稱');
    nicknameInputEl.style('z-index', '3');
    nicknameInputEl.style('padding', '6px 10px');
    nicknameInputEl.style('border', '1.5px solid #adb5bd');
    nicknameInputEl.style('border-radius', '8px');
    nicknameInputEl.style('font-size', '14px');
    nicknameInputEl.style('background', '#ffffff');
    nicknameInputEl.style('color', '#2d3138');
    nicknameInputEl.elt.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter') startGame();
    });

    updateCamera();
    applyTimeOfDay();
    syncHudButtons();
    syncNicknameInputDom();

    cnv.mousePressed(() => {
      if (!gameStarted) {
        const lay = getCreatorLayout();
        if (isInsideRect(lay.startBtn, p.mouseX, p.mouseY)) {
          startGame();
          return;
        }
        for (const b of lay.shirtButtons) if (isInsideRect(b, p.mouseX, p.mouseY)) { playerConfig.shirtIdx = b.idx; syncCharacterAndPetAppearance(); return; }
        for (const b of lay.styleButtons) if (isInsideRect(b, p.mouseX, p.mouseY)) { playerConfig.hairStyleIdx = b.idx; syncCharacterAndPetAppearance(); return; }
        for (const b of lay.hairColorButtons) if (isInsideRect(b, p.mouseX, p.mouseY)) { playerConfig.hairColorIdx = b.idx; syncCharacterAndPetAppearance(); return; }
        for (const b of lay.accessoryButtons) if (isInsideRect(b, p.mouseX, p.mouseY)) { playerConfig.accessoryIdx = b.idx; syncCharacterAndPetAppearance(); return; }
        for (const b of lay.petButtons) if (isInsideRect(b, p.mouseX, p.mouseY)) { playerConfig.petIdx = b.idx; syncCharacterAndPetAppearance(); return; }
        return;
      }

      if (shopOpen) {
        const sLay = getShopLayout();
        if (isInsideRect(sLay.closeBtn, p.mouseX, p.mouseY)) { shopOpen = false; return; }
        for (const b of sLay.itemBtns) if (isInsideRect(b, p.mouseX, p.mouseY)) { buyShopItem(b.item); return; }
        return;
      }

      if (isInsideRect(chatBtn, p.mouseX, p.mouseY)) {
        const msg = prompt('輸入要發送給全班的聊天訊息：');
        if (msg && msg.trim() && typeof MP !== 'undefined') {
          MP.chat(msg.trim().slice(0, 40));
          showBubble(`${playerConfig.nickname}：${msg.trim().slice(0, 40)}`, 3.5);
        }
        return;
      }

      if (isInsideRect(shopToggleBtn, p.mouseX, p.mouseY)) { shopOpen = true; return; }
      if (isInsideRect(rotLeftBtn, p.mouseX, p.mouseY) || isInsideRect(rotRightBtn, p.mouseX, p.mouseY)) return;

      dragRotating = true;
      dragDistance = 0;
      lastDragX = p.mouseX;
    });

    p.mouseDragged = () => {
      if (!gameStarted || shopOpen) return;
      if (dragRotating) {
        const dx = p.mouseX - lastDragX;
        lastDragX = p.mouseX;
        dragDistance += Math.abs(dx);
        camAngle -= dx * 0.008;
        syncCameraBasis();
      }
    };

    p.mouseReleased = () => {
      if (!gameStarted || shopOpen) return;
      if (dragRotating && dragDistance < 5 && p.mouseButton === p.LEFT) {
        const ndc = new THREE.Vector2((p.mouseX / p.width) * 2 - 1, -(p.mouseY / p.height) * 2 + 1);
        raycaster.setFromCamera(ndc, camera);
        const pt = new THREE.Vector3();
        if (raycaster.ray.intersectPlane(groundPlane, pt)) {
          if (canWalk(pt.x, pt.z, 0.35)) moveTarget = pt;
        }
      }
      dragRotating = false;
    };
  };

  p.keyPressed = () => {
    if (!gameStarted) return;
    if (p.key === 'b' || p.key === 'B') shopOpen = !shopOpen;
    else if (p.key === 'Escape' && shopOpen) shopOpen = false;
    else if (!shopOpen && (p.key === 'n' || p.key === 'N')) { isNight = !isNight; applyTimeOfDay(); }
    else if (!shopOpen && (p.key === 'r' || p.key === 'R')) resetCameraView();
    else if (!shopOpen && (p.key === 'f' || p.key === 'F')) triggerNearbyInteraction();
  };

  p.windowResized = () => {
    p.resizeCanvas(window.innerWidth, window.innerHeight);
    renderer.setSize(window.innerWidth, window.innerHeight);
    updateCamera();
    syncHudButtons();
    syncNicknameInputDom();
  };

  p.mouseWheel = (e) => {
    if (!gameStarted || shopOpen) return false;
    viewSize = p.constrain(viewSize + e.delta * 0.015, 14, 42);
    updateCamera();
    return false;
  };

  p.draw = () => {
    const dt = Math.min(p.deltaTime / 1000, 0.05);
    const t = p.millis() / 1000;
    update(dt, t);
    renderMainAndPreview();
    drawHUD();
  };
});