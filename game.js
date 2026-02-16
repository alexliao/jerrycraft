import * as THREE from 'https://unpkg.com/three@0.164.1/build/three.module.js';

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0x0d1620, 0.02);

const camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 1000);
camera.position.set(0, 1.8, 5);

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
document.body.appendChild(renderer.domElement);

const hemi = new THREE.HemisphereLight(0x9fdfff, 0x0f2b11, 0.8);
scene.add(hemi);
const moon = new THREE.DirectionalLight(0xdde8ff, 1.0);
moon.position.set(20, 30, -10);
scene.add(moon);

const terrain = new THREE.Mesh(
  new THREE.PlaneGeometry(260, 260, 200, 200),
  new THREE.MeshStandardMaterial({ color: 0x1e4020, roughness: 0.96, metalness: 0.04 })
);
terrain.rotation.x = -Math.PI / 2;
terrain.receiveShadow = true;
scene.add(terrain);

const terrainPos = terrain.geometry.attributes.position;
for (let i = 0; i < terrainPos.count; i++) {
  const x = terrainPos.getX(i);
  const z = terrainPos.getY(i);
  const noise = Math.sin(x * 0.08) * Math.cos(z * 0.08) * 1.2 + Math.random() * 0.3;
  terrainPos.setZ(i, noise);
}
terrainPos.needsUpdate = true;
terrain.geometry.computeVertexNormals();

const stars = new THREE.Group();
const starGeo = new THREE.SphereGeometry(0.08, 6, 6);
const starMat = new THREE.MeshBasicMaterial({ color: 0xd2e7ff });
for (let i = 0; i < 180; i++) {
  const s = new THREE.Mesh(starGeo, starMat);
  s.position.set((Math.random() - 0.5) * 260, 24 + Math.random() * 22, (Math.random() - 0.5) * 260);
  stars.add(s);
}
scene.add(stars);

function addTree(x, z) {
  const trunk = new THREE.Mesh(
    new THREE.CylinderGeometry(0.25, 0.35, 2.8, 8),
    new THREE.MeshStandardMaterial({ color: 0x4e3018 })
  );
  trunk.position.set(x, 1.4, z);
  scene.add(trunk);

  const leaf = new THREE.Mesh(
    new THREE.ConeGeometry(1.8, 4.2, 10),
    new THREE.MeshStandardMaterial({ color: 0x1f5e2d })
  );
  leaf.position.set(x, 4.2, z);
  scene.add(leaf);
}

for (let i = 0; i < 240; i++) {
  const x = (Math.random() - 0.5) * 240;
  const z = (Math.random() - 0.5) * 240;
  if (Math.hypot(x, z) < 8) continue;
  addTree(x, z);
}

const keys = new Set();
let yaw = 0;
let pitch = 0;
let verticalVelocity = 0;
let onGround = false;
let hp = 100;
let score = 0;

const weapons = [
  { name: '猎枪', damage: 34, cooldown: 0.28, range: 36, projectileSpeed: 0, color: 0xffca5e },
  { name: '步枪', damage: 18, cooldown: 0.12, range: 56, projectileSpeed: 0, color: 0x8de2ff },
  { name: '火焰杖', damage: 11, cooldown: 0.06, range: 40, projectileSpeed: 30, color: 0xff6f3d },
];
let weaponIndex = 0;
let nextShotTime = 0;

const hpText = document.getElementById('hp');
const scoreText = document.getElementById('score');
const weaponText = document.getElementById('weapon');
const message = document.getElementById('message');

const start = document.getElementById('start');
document.getElementById('startBtn').addEventListener('click', () => {
  start.style.display = 'none';
  renderer.domElement.requestPointerLock();
});

document.addEventListener('pointerlockchange', () => {
  if (document.pointerLockElement !== renderer.domElement) message.textContent = '已暂停。点击画面继续。';
  else message.textContent = '森林危机四伏，保持警惕！';
});
renderer.domElement.addEventListener('click', () => {
  if (document.pointerLockElement !== renderer.domElement && start.style.display === 'none') renderer.domElement.requestPointerLock();
});

document.addEventListener('mousemove', (event) => {
  if (document.pointerLockElement !== renderer.domElement) return;
  yaw -= event.movementX * 0.0025;
  pitch -= event.movementY * 0.0022;
  pitch = Math.max(-Math.PI / 2 + 0.05, Math.min(Math.PI / 2 - 0.05, pitch));
});

document.addEventListener('keydown', (event) => {
  keys.add(event.code);
  if (['Digit1', 'Digit2', 'Digit3'].includes(event.code)) {
    weaponIndex = Number(event.code.at(-1)) - 1;
    weaponText.textContent = `武器: ${weapons[weaponIndex].name}`;
  }
  if (event.code === 'Space' && onGround) {
    verticalVelocity = 7.4;
    onGround = false;
  }
});
document.addEventListener('keyup', (event) => keys.delete(event.code));

const enemies = [];
function spawnEnemy() {
  const isGhost = Math.random() < 0.42;
  const body = new THREE.Mesh(
    isGhost ? new THREE.SphereGeometry(0.65, 14, 14) : new THREE.BoxGeometry(1.2, 1.2, 1.2),
    new THREE.MeshStandardMaterial({ color: isGhost ? 0xab7dff : 0xbf5f4f, transparent: isGhost, opacity: isGhost ? 0.78 : 1 })
  );
  const angle = Math.random() * Math.PI * 2;
  const radius = 24 + Math.random() * 52;
  body.position.set(Math.cos(angle) * radius, 1.0, Math.sin(angle) * radius);
  body.userData = {
    type: isGhost ? '鬼怪' : '猛兽',
    hp: isGhost ? 35 : 48,
    speed: isGhost ? 2.9 : 2.1,
    damage: isGhost ? 11 : 8,
    lastHit: 0,
  };
  enemies.push(body);
  scene.add(body);
}
for (let i = 0; i < 12; i++) spawnEnemy();

const projectiles = [];

function shoot(time) {
  const w = weapons[weaponIndex];
  if (time < nextShotTime) return;
  nextShotTime = time + w.cooldown;

  const dir = new THREE.Vector3(0, 0, -1).applyEuler(new THREE.Euler(pitch, yaw, 0, 'YXZ')).normalize();
  const origin = camera.position.clone();

  if (w.projectileSpeed === 0) {
    const ray = new THREE.Raycaster(origin, dir, 0, w.range);
    const hit = ray.intersectObjects(enemies)[0];
    if (hit) {
      hit.object.userData.hp -= w.damage;
      flashCrosshair(w.color);
    }
  } else {
    const bolt = new THREE.Mesh(
      new THREE.SphereGeometry(0.14, 10, 10),
      new THREE.MeshBasicMaterial({ color: w.color })
    );
    bolt.position.copy(origin).add(dir.clone().multiplyScalar(0.8));
    bolt.userData = { dir, speed: w.projectileSpeed, damage: w.damage, born: time };
    projectiles.push(bolt);
    scene.add(bolt);
  }
}

function flashCrosshair(color) {
  const c = document.getElementById('crosshair');
  c.style.filter = `drop-shadow(0 0 6px #${color.toString(16).padStart(6, '0')})`;
  setTimeout(() => (c.style.filter = ''), 80);
}

document.addEventListener('mousedown', (event) => {
  if (event.button !== 0 || document.pointerLockElement !== renderer.domElement) return;
  shoot(performance.now() * 0.001);
});

let spawnTimer = 0;
let prevTime = performance.now() * 0.001;

function updatePlayer(dt) {
  camera.rotation.set(pitch, yaw, 0, 'YXZ');

  const forward = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw) * -1);
  const right = new THREE.Vector3(forward.z, 0, -forward.x);
  const move = new THREE.Vector3();

  if (keys.has('KeyW')) move.add(forward);
  if (keys.has('KeyS')) move.sub(forward);
  if (keys.has('KeyA')) move.sub(right);
  if (keys.has('KeyD')) move.add(right);

  const speed = keys.has('ShiftLeft') ? 8.2 : 5.2;
  if (move.lengthSq() > 0) {
    move.normalize().multiplyScalar(speed * dt);
    camera.position.add(move);
  }

  verticalVelocity -= 15 * dt;
  camera.position.y += verticalVelocity * dt;

  const ground = 1.8 + Math.sin(camera.position.x * 0.08) * Math.cos(camera.position.z * 0.08) * 1.2;
  if (camera.position.y <= ground) {
    camera.position.y = ground;
    verticalVelocity = 0;
    onGround = true;
  }

  camera.position.x = THREE.MathUtils.clamp(camera.position.x, -120, 120);
  camera.position.z = THREE.MathUtils.clamp(camera.position.z, -120, 120);
}

function updateEnemies(dt, t) {
  for (let i = enemies.length - 1; i >= 0; i--) {
    const e = enemies[i];
    const toPlayer = camera.position.clone().sub(e.position);
    const dist = toPlayer.length();
    toPlayer.y = 0;

    if (dist > 0.4) {
      e.position.add(toPlayer.normalize().multiplyScalar(e.userData.speed * dt));
    }

    if (e.userData.type === '鬼怪') {
      e.position.y = 1.5 + Math.sin(t * 3 + i) * 0.35;
    }

    if (dist < 1.6 && t - e.userData.lastHit > 1.0) {
      hp = Math.max(0, hp - e.userData.damage);
      hpText.textContent = `生命: ${hp}`;
      e.userData.lastHit = t;
      message.textContent = `你被${e.userData.type}击中！`;
      if (hp <= 0) {
        message.textContent = '你已倒下。按 R 重生。';
      }
    }

    if (e.userData.hp <= 0) {
      scene.remove(e);
      enemies.splice(i, 1);
      score += 1;
      scoreText.textContent = `击败: ${score}`;
      message.textContent = '击败目标！森林仍有危险。';
      spawnEnemy();
    }
  }
}

document.addEventListener('keydown', (event) => {
  if (event.code === 'KeyR' && hp <= 0) {
    hp = 100;
    score = 0;
    camera.position.set(0, 1.8, 5);
    hpText.textContent = '生命: 100';
    scoreText.textContent = '击败: 0';
    message.textContent = '你重新回到森林边缘。';
  }
});

function updateProjectiles(dt, t) {
  for (let i = projectiles.length - 1; i >= 0; i--) {
    const p = projectiles[i];
    p.position.add(p.userData.dir.clone().multiplyScalar(p.userData.speed * dt));

    if (t - p.userData.born > 2.0) {
      scene.remove(p);
      projectiles.splice(i, 1);
      continue;
    }

    for (const e of enemies) {
      if (p.position.distanceTo(e.position) < 0.9) {
        e.userData.hp -= p.userData.damage;
        flashCrosshair(weapons[weaponIndex].color);
        scene.remove(p);
        projectiles.splice(i, 1);
        break;
      }
    }
  }
}

function animate() {
  requestAnimationFrame(animate);
  const t = performance.now() * 0.001;
  const dt = Math.min(0.033, t - prevTime);
  prevTime = t;

  if (document.pointerLockElement === renderer.domElement && hp > 0) {
    updatePlayer(dt);
    updateEnemies(dt, t);

    if (keys.has('Mouse0')) shoot(t);
    if (spawnTimer <= 0 && enemies.length < 20) {
      spawnEnemy();
      spawnTimer = 2.6;
    }
    spawnTimer -= dt;
    updateProjectiles(dt, t);
  }

  renderer.render(scene, camera);
}
animate();

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});
