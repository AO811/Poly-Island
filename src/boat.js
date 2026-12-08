import * as THREE from 'three';
import { makeLantern } from './lantern.js';

// Hull stations from bow to stern: [z, half-beam at the deck edge, deck-edge height, keel height].
// Local forward is -Z, stern is +Z; the waterline sits near y = 0.
const STATIONS = [
  [-2.9, 0.0, 1.0, 0.4],
  [-2.55, 0.3, 0.92, 0.0],
  [-2.0, 0.62, 0.82, -0.28],
  [-1.2, 0.88, 0.72, -0.42],
  [-0.2, 1.0, 0.66, -0.46],
  [0.8, 1.0, 0.64, -0.44],
  [1.6, 0.92, 0.66, -0.36],
  [2.25, 0.8, 0.72, -0.18],
];

// Linear lookup along the hull: k = 1 half-beam, 2 deck-edge height, 3 keel.
function stationAt(z, k) {
  const S = STATIONS;
  if (z <= S[0][0]) return S[0][k];
  for (let i = 1; i < S.length; i++) {
    if (z <= S[i][0]) {
      const f = (z - S[i - 1][0]) / (S[i][0] - S[i - 1][0]);
      return S[i - 1][k] + (S[i][k] - S[i - 1][k]) * f;
    }
  }
  return S[S.length - 1][k];
}

// One side of a hull cross-section, keel to deck edge: [x, y] pairs (x for starboard).
// Rows 0-2 are bottom paint, 2-3 the boot stripe at the waterline, 3-4 the topsides.
function section([, hb, sheer, keel]) {
  const d = sheer - keel;
  const yW = Math.min(Math.max(0.06, keel + 0.3 * d), sheer - 0.25 * d);
  return [
    [0, keel],
    [0.55 * hb, keel + 0.12 * d],
    [0.88 * hb, yW],
    [0.93 * hb, yW + 0.07],
    [hb, sheer],
  ];
}

// Lofted hull: a smooth, flared shape with a rising bow, in three paint bands.
function buildHullGeometry() {
  const bands = [[], [], []]; // bottom, stripe, topsides
  const BAND_OF_ROW = [0, 0, 1, 2];
  const va = new THREE.Vector3(),
    vb = new THREE.Vector3(),
    vc = new THREE.Vector3(),
    n = new THREE.Vector3();
  // Push a triangle, flipped if needed so it faces `out`.
  function tri(list, a, b, c, out) {
    va.fromArray(a);
    vb.fromArray(b).sub(va);
    vc.fromArray(c).sub(va);
    n.crossVectors(vb, vc);
    if (n.dot(out) < 0) [b, c] = [c, b];
    list.push(...a, ...b, ...c);
  }
  const out = new THREE.Vector3();
  const sections = STATIONS.map(section);
  for (let i = 0; i < STATIONS.length - 1; i++) {
    const z0 = STATIONS[i][0],
      z1 = STATIONS[i + 1][0];
    for (const s of [1, -1]) {
      for (let r = 0; r < 4; r++) {
        const a = [s * sections[i][r][0], sections[i][r][1], z0];
        const b = [s * sections[i][r + 1][0], sections[i][r + 1][1], z0];
        const c = [s * sections[i + 1][r + 1][0], sections[i + 1][r + 1][1], z1];
        const d = [s * sections[i + 1][r][0], sections[i + 1][r][1], z1];
        // Outward = away from a point inside the hull. It is kept back from the bow and stern,
        // so faces up the raised stem point forwards, not inwards (which would cull them).
        const cx = (a[0] + b[0] + c[0] + d[0]) / 4,
          cy = (a[1] + b[1] + c[1] + d[1]) / 4,
          cz = (a[2] + b[2] + c[2] + d[2]) / 4;
        const iz = THREE.MathUtils.clamp(cz, -1.8, 1.4);
        out.set(cx, cy - (stationAt(iz, 2) + stationAt(iz, 3)) / 2, cz - iz);
        const list = bands[BAND_OF_ROW[r]];
        tri(list, a, b, c, out);
        tri(list, a, c, d, out);
      }
    }
  }
  // Flat transom across the stern.
  const last = STATIONS[STATIONS.length - 1];
  const sec = sections[sections.length - 1];
  const zT = last[0];
  const ring = [...sec.map(([x, y]) => [x, y, zT]), ...sec.slice(1).map(([x, y]) => [-x, y, zT])];
  const centre = [0, (last[2] + last[3]) / 2, zT];
  out.set(0, 0, 1);
  // Order the ring around the transom by angle so the fan is clean.
  ring.sort((p, q) => Math.atan2(p[1] - centre[1], p[0]) - Math.atan2(q[1] - centre[1], q[0]));
  for (let i = 0; i < ring.length; i++) tri(bands[2], centre, ring[i], ring[(i + 1) % ring.length], out);

  const geo = new THREE.BufferGeometry();
  const all = [];
  let start = 0;
  bands.forEach((list, m) => {
    all.push(...list);
    geo.addGroup(start, list.length / 3, m);
    start += list.length / 3;
  });
  geo.setAttribute('position', new THREE.Float32BufferAttribute(all, 3));
  geo.computeVertexNormals();
  return geo;
}

// Teak-coloured planks running fore and aft. Made once.
let plankTexture = null;
function makePlankTexture() {
  if (plankTexture) return plankTexture;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const tones = ['#c99a64', '#bf8f5a', '#d1a46e', '#c4945f'];
  for (let i = 0; i < 4; i++) {
    g.fillStyle = tones[i];
    g.fillRect(i * 32, 0, 32, 128);
    g.fillStyle = '#5a3d22';
    g.fillRect(i * 32, 0, 2, 128); // caulking seam
    g.fillRect(i * 32, ((i * 47) % 128) | 0, 32, 2); // plank end
  }
  plankTexture = new THREE.CanvasTexture(c);
  plankTexture.colorSpace = THREE.SRGBColorSpace;
  plankTexture.wrapS = plankTexture.wrapT = THREE.RepeatWrapping;
  return plankTexture;
}

// A sail as a triangle mesh between tack, head and clew, bellied out along +X.
// camber(a, b) gives the bulge, where a runs up the luff and b along the foot.
function makeSail(tack, head, clew, steps, camber, material) {
  const T = new THREE.Vector3(...tack),
    H = new THREE.Vector3(...head).sub(T),
    C = new THREE.Vector3(...clew).sub(T);
  const idx = [];
  const pos = [];
  const id = (i, j) => idx[i][j];
  for (let i = 0; i <= steps; i++) {
    idx[i] = [];
    for (let j = 0; j <= steps - i; j++) {
      const a = i / steps,
        b = j / steps;
      const p = T.clone().addScaledVector(H, a).addScaledVector(C, b);
      p.x += camber(a, b);
      idx[i][j] = pos.length / 3;
      pos.push(p.x, p.y, p.z);
    }
  }
  const index = [];
  for (let i = 0; i < steps; i++) {
    for (let j = 0; j < steps - i; j++) {
      index.push(id(i, j), id(i, j + 1), id(i + 1, j));
      if (j < steps - i - 1) index.push(id(i + 1, j), id(i, j + 1), id(i + 1, j + 1));
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(index);
  geo.computeVertexNormals();
  return new THREE.Mesh(geo, material);
}

// A thin round bar from a to b.
function rod(a, b, radius, material, segments = 5) {
  const A = new THREE.Vector3(...a),
    B = new THREE.Vector3(...b);
  const m = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, A.distanceTo(B), segments), material);
  m.position.copy(A).add(B).multiplyScalar(0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.sub(A).normalize());
  return m;
}

function box(w, h, d, material, x, y, z) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  m.position.set(x, y, z);
  return m;
}

// A small low-poly sloop. Local forward is -Z, stern is +Z.
function buildBoatMesh() {
  const boat = new THREE.Group();
  const mat = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, flatShading: true, ...extra });
  const bottomMat = mat(0x2c3a46, { roughness: 0.8 });
  const stripeMat = mat(0xf4efe2);
  const topsideMat = mat(0xb8342f, { roughness: 0.55 });
  const woodMat = mat(0x6b4a2b);
  const varnishMat = mat(0x9a6a3c, { roughness: 0.45 });
  const trimMat = mat(0xf1e8d6);
  const darkMat = mat(0x1d252c);
  const sailMat = mat(0xf6f1e4, { side: THREE.DoubleSide, roughness: 0.9 });
  const wireMat = new THREE.MeshStandardMaterial({ color: 0x9aa3a8, metalness: 0.6, roughness: 0.4 });

  // ----- Hull, rub rail, keel and rudder -----
  boat.add(new THREE.Mesh(buildHullGeometry(), [bottomMat, stripeMat, topsideMat]));

  const railPts = [];
  for (const s of [1, -1]) {
    const side = s === 1 ? [...STATIONS].reverse() : STATIONS;
    for (const [z, hb, sheer] of side) {
      if (hb === 0 && railPts.length) continue; // the stem is shared by both sides
      railPts.push(new THREE.Vector3(s * (hb + 0.02), sheer + 0.02, z));
    }
  }
  const rail = new THREE.Mesh(
    new THREE.TubeGeometry(new THREE.CatmullRomCurve3(railPts, false, 'centripetal'), 48, 0.05, 5),
    varnishMat
  );
  boat.add(rail);
  const sternW = STATIONS[STATIONS.length - 1][1] * 2;
  boat.add(box(sternW + 0.06, 0.08, 0.1, varnishMat, 0, 0.75, 2.22)); // transom cap

  boat.add(box(0.08, 0.5, 1.1, bottomMat, 0, -0.62, 0.1)); // keel fin
  // Rudder hung under the stern, out of sight below the waterline; its post comes up through
  // the cockpit floor to the tiller.
  boat.add(box(0.06, 0.5, 0.36, bottomMat, 0, -0.5, 1.85));
  boat.add(rod([0, 0.2, 1.85], [0, 0.86, 1.85], 0.035, woodMat)); // rudder post
  boat.add(rod([0, 0.84, 1.85], [0, 0.92, 0.95], 0.03, varnishMat)); // tiller

  // ----- Deck: planked, with an opening for the cockpit -----
  const deckShape = new THREE.Shape();
  STATIONS.forEach(([z, hb], i) => (i ? deckShape.lineTo(hb, z) : deckShape.moveTo(hb, z)));
  for (let i = STATIONS.length - 1; i > 0; i--) deckShape.lineTo(-STATIONS[i][1], STATIONS[i][0]);
  const pit = { x: 0.62, z0: 0.35, z1: 1.95 };
  const hole = new THREE.Path();
  hole.moveTo(-pit.x, pit.z0);
  hole.lineTo(pit.x, pit.z0);
  hole.lineTo(pit.x, pit.z1);
  hole.lineTo(-pit.x, pit.z1);
  hole.closePath();
  deckShape.holes.push(hole);
  const deckGeo = new THREE.ShapeGeometry(deckShape);
  const dp = deckGeo.attributes.position;
  const uv = deckGeo.attributes.uv;
  for (let i = 0; i < dp.count; i++) {
    const x = dp.getX(i),
      z = dp.getY(i);
    dp.setXYZ(i, x, stationAt(z, 2) - 0.01, z);
    uv.setXY(i, x, z * 0.5);
  }
  deckGeo.computeVertexNormals();
  boat.add(new THREE.Mesh(deckGeo, mat(0xffffff, { map: makePlankTexture(), side: THREE.DoubleSide })));

  // Cockpit: an open well (seen from inside), benches, and a varnished coaming around it.
  const pitW = pit.x * 2,
    pitL = pit.z1 - pit.z0,
    pitZ = (pit.z0 + pit.z1) / 2;
  boat.add(box(pitW, 0.5, pitL, mat(0x8a6440, { side: THREE.BackSide }), 0, 0.45, pitZ));
  boat.add(box(0.28, 0.2, pitL - 0.1, woodMat, -pit.x + 0.14, 0.3, pitZ));
  boat.add(box(0.28, 0.2, pitL - 0.1, woodMat, pit.x - 0.14, 0.3, pitZ));
  for (const s of [-1, 1]) boat.add(box(0.05, 0.14, pitL + 0.05, varnishMat, s * (pit.x + 0.025), 0.72, pitZ));
  boat.add(box(pitW + 0.1, 0.14, 0.05, varnishMat, 0, 0.72, pit.z1 + 0.025));

  // Little cabin between mast and cockpit, with portholes and a hatch.
  boat.add(box(1.0, 0.34, 0.65, trimMat, 0, 0.78, 0.02));
  boat.add(box(1.08, 0.05, 0.73, varnishMat, 0, 0.97, 0.02));
  boat.add(box(0.34, 0.24, 0.03, darkMat, 0, 0.76, 0.355));
  for (const s of [-1, 1]) {
    for (const z of [-0.14, 0.18]) {
      const port = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.03, 8), darkMat);
      port.rotation.z = Math.PI / 2;
      port.position.set(s * 0.505, 0.8, z);
      boat.add(port);
    }
  }

  // Red and white lifebuoy on the stern.
  const buoy = new THREE.Group();
  for (let q = 0; q < 4; q++) {
    const arc = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.05, 5, 4, Math.PI / 2), q % 2 ? trimMat : topsideMat);
    arc.rotation.z = (q * Math.PI) / 2 + Math.PI / 4;
    buoy.add(arc);
  }
  buoy.position.set(-0.42, 0.42, 2.28);
  boat.add(buoy);

  // ----- Mast and standing rigging -----
  const mastZ = -0.4;
  boat.add(rod([0, 0.6, mastZ], [0, 5.6, mastZ], 0.075, varnishMat, 6));
  boat.add(box(0.16, 0.06, 0.16, darkMat, 0, 5.62, mastZ)); // masthead cap
  const stayTop = [0, 4.75, mastZ];
  const bowHead = [0, 1.02, -2.85];
  boat.add(rod(stayTop, bowHead, 0.012, wireMat, 3)); // forestay
  // Shrouds lead forward of the mast, so the mainsail can swing right out without passing
  // through them, and land on the deck edge ahead of where the jib reaches.
  for (const s of [-1, 1]) boat.add(rod([s * 0.05, 4.7, mastZ], [s * 0.84, 0.74, -0.95], 0.012, wireMat, 3));

  // Mainsail + boom swing together around the mast.
  const rig = new THREE.Group();
  rig.position.set(0, 0, mastZ);
  boat.add(rig);
  rig.add(rod([0, 1.1, 0], [0, 1.1, 2.4], 0.05, varnishMat, 5));
  // Full in the middle, flatter at the boom and towards the head.
  const main = makeSail(
    [0, 1.2, 0.08],
    [0, 5.4, 0.08],
    [0, 1.2, 2.3],
    6,
    (a, b) => 1.6 * b * (1 - a - b) * Math.min(1, 0.35 + a * 4),
    sailMat
  );
  rig.add(main);

  // Jib: swings about the forestay, so it gets a pivot aligned with it.
  const tack = new THREE.Vector3(0, 1.06, -2.78);
  const stayDir = new THREE.Vector3(...stayTop).sub(tack).normalize();
  const jibAxis = new THREE.Group();
  jibAxis.position.copy(tack);
  jibAxis.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), stayDir);
  boat.add(jibAxis);
  const jibSwing = new THREE.Group();
  jibAxis.add(jibSwing);
  jibAxis.updateMatrix();
  const toAxis = jibAxis.matrix.clone().invert();
  const jibHead = new THREE.Vector3(0, 0, 0).addScaledVector(stayDir, 3.4).add(tack).applyMatrix4(toAxis);
  const jibClew = new THREE.Vector3(0, 1.35, -1.05).applyMatrix4(toAxis);
  jibSwing.add(makeSail([0, 0, 0], jibHead.toArray(), jibClew.toArray(), 5, (a, b) => 1.3 * b * (1 - a - b), sailMat));

  // The pennant hangs off a pivot at the masthead and streams downwind.
  const flag = new THREE.Group();
  flag.position.set(0, 5.5, mastZ);
  boat.add(flag);
  const pennant = new THREE.BufferGeometry();
  pennant.setAttribute('position', new THREE.Float32BufferAttribute([0, 0.15, 0.06, 0, -0.15, 0.06, 0, 0, 0.8], 3));
  pennant.computeVertexNormals();
  flag.add(new THREE.Mesh(pennant, new THREE.MeshStandardMaterial({ color: 0xf2c230, side: THREE.DoubleSide })));

  // Stern lantern on a short pole at the corner of the transom.
  boat.add(rod([0.55, 0.7, 2.08], [0.55, 1.85, 2.08], 0.035, woodMat, 5));

  boat.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = true;
      o.receiveShadow = true;
    }
  });

  const lantern = makeLantern({ range: 14, power: 8 });
  lantern.group.scale.setScalar(0.8);
  lantern.group.position.set(0.55, 2.0, 2.08);
  boat.add(lantern.group);

  return { boat, rig, jib: jibSwing, flag, lantern };
}

const wrapAngle = (a) => Math.atan2(Math.sin(a), Math.cos(a));

// How well the boat sails at a given angle off the wind (degrees, 0 = straight into it).
const POLAR = [
  [0, 0.06],
  [30, 0.1],
  [45, 0.6],
  [70, 0.95],
  [100, 1],
  [135, 0.9],
  [180, 0.65],
];
export function sailEfficiency(deg) {
  for (let i = 1; i < POLAR.length; i++) {
    const [a1, e1] = POLAR[i];
    if (deg <= a1) {
      const [a0, e0] = POLAR[i - 1];
      return e0 + (e1 - e0) * ((deg - a0) / (a1 - a0));
    }
  }
  return POLAR[POLAR.length - 1][1];
}

export function pointOfSail(deg) {
  if (deg < 35) return 'In irons';
  if (deg < 60) return 'Close-hauled';
  if (deg < 110) return 'Beam reach';
  if (deg < 155) return 'Broad reach';
  return 'Running';
}

// Points around the hull (local x, z; forward is -z) that must stay in open water.
const HULL_POINTS = [
  [0, 0],
  [0, -2.6],
  [0, 2.1],
  [-0.9, 0.3],
  [0.9, 0.3],
];

// isBlocked(x, z) -> true for land, the jetty, or anything else the hull can't pass.
// floorAt(x, z) -> terrain height, so a boat left aground by a falling tide can still
// move towards deeper water instead of being stuck.
// A soft white ring on transparent, for the wake. Made on first use.
let foamRing = null;
function makeFoamRingTexture() {
  if (foamRing) return foamRing;
  const size = 64;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(255,255,255,0)');
  grad.addColorStop(0.55, 'rgba(255,255,255,0.15)');
  grad.addColorStop(0.78, 'rgba(255,255,255,1)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);
  foamRing = new THREE.CanvasTexture(c);
  return foamRing;
}

export function createBoat({ scene, isBlocked, floorAt, waveHeight, worldRadius = 280 }) {
  const { boat, rig, jib, flag, lantern } = buildBoatMesh();
  scene.add(boat);

  const state = {
    x: 0,
    z: 0,
    heading: 0, // radians around Y; forward = (-sin, -cos)
    speed: 0,
    pitch: 0,
    roll: 0,
    moored: false, // tied up (at the jetty or anchored off a beach)
    offWind: 90, // degrees between bow and where the wind comes from
    efficiency: 1,
    pointOfSail: '',
    current: 0,
    currentAlong: 0,
  };

  const MAX_SPEED = 16;
  const MAX_REVERSE = -3;

  // ----- Wake: a pool of soft foam rings that spawn at the stern and fade -----
  // Spaced by distance travelled, not time, so it stays even at any frame rate.
  const WAKE_SPACING = 0.8; // metres between rings
  const wakeGeo = new THREE.PlaneGeometry(1.6, 1.6).rotateX(-Math.PI / 2);
  const wakeTexture = makeFoamRingTexture();
  const wake = [];
  for (let i = 0; i < 48; i++) {
    const m = new THREE.Mesh(
      wakeGeo,
      new THREE.MeshBasicMaterial({
        map: wakeTexture,
        color: 0xffffff,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      })
    );
    m.visible = false;
    m.userData.age = 0;
    scene.add(m);
    wake.push(m);
  }
  let wakeIndex = 0;
  let wakeTravel = 0;
  let lastStern = null;

  function spawnWake(x, z, t, age = 0) {
    const m = wake[wakeIndex];
    wakeIndex = (wakeIndex + 1) % wake.length;
    m.position.set(x, waveHeight(x, z, t) + 0.05, z);
    m.userData.age = age;
    m.visible = true;
  }

  // Would the hull at (x, z, heading) hit something? A point only counts as hitting if it
  // is blocked AND no deeper than where that same point is now, so you can always back
  // off into deeper water.
  function hullHits(x, z, heading, cx, cz, cHeading) {
    const s = Math.sin(heading),
      c = Math.cos(heading);
    const cs = Math.sin(cHeading),
      cc = Math.cos(cHeading);
    for (const [lx, lz] of HULL_POINTS) {
      const px = x + lx * c + lz * s,
        pz = z - lx * s + lz * c;
      if (!isBlocked(px, pz)) continue;
      const qx = cx + lx * cc + lz * cs,
        qz = cz - lx * cs + lz * cc;
      if (floorAt(px, pz) >= floorAt(qx, qz) - 0.01) return true;
    }
    return false;
  }

  function moorAt(x, z, heading) {
    state.x = x;
    state.z = z;
    state.heading = heading;
    state.speed = 0;
    state.moored = true;
  }

  function anchor() {
    state.speed = 0;
    state.moored = true;
  }

  // input: { forward, back, left, right } — wind: { angle, strength }
  function update(dt, t, input, wind, current = { x: 0, z: 0 }) {
    // Where is the wind relative to the bow?
    const rel = wrapAngle(wind.angle - state.heading); // direction it blows towards, boat-relative
    state.offWind = Math.abs(wrapAngle(state.heading - (wind.angle + Math.PI))) * THREE.MathUtils.RAD2DEG;
    state.efficiency = sailEfficiency(state.offWind);
    state.pointOfSail = pointOfSail(state.offWind);
    const fx = -Math.sin(state.heading);
    const fz = -Math.cos(state.heading);
    state.current = Math.hypot(current.x, current.z);
    state.currentAlong = current.x * fx + current.z * fz;

    if (state.moored && (input.forward || input.back || input.left || input.right)) state.moored = false;

    const steer = state.moored ? 0 : (input.left ? 1 : 0) - (input.right ? 1 : 0);

    if (!state.moored) {
      // W trims the sail in and the wind drives you; S back-paddles.
      let target = 0;
      if (input.forward) target = MAX_SPEED * wind.strength * state.efficiency;
      else if (input.back) target = MAX_REVERSE;
      const rate = Math.abs(target) > Math.abs(state.speed) ? 0.6 : 0.9;
      state.speed += (target - state.speed) * (1 - Math.exp(-rate * dt));

      // Steering works better with some way on, like a real rudder.
      // (a little steerage even when stopped, so you can turn out of irons)
      const grip = 0.6 + 0.4 * Math.min(1, Math.abs(state.speed) / 6);
      const newHeading = state.heading + steer * 1.3 * grip * Math.sign(state.speed || 1) * dt;
      if (!hullHits(state.x, state.z, newHeading, state.x, state.z, state.heading)) state.heading = newHeading;

      // Move, unless that would run us aground or off the edge of the world.
      const nx = state.x + (fx * state.speed + current.x) * dt;
      const nz = state.z + (fz * state.speed + current.z) * dt;
      if (hullHits(nx, nz, state.heading, state.x, state.z, state.heading) || Math.hypot(nx, nz) > worldRadius) {
        state.speed *= -0.3; // bump
      } else {
        state.x = nx;
        state.z = nz;
      }
    }

    // Float on the waves: sample bow/stern and port/starboard for tilt.
    const bow = waveHeight(state.x + fx * 2, state.z + fz * 2, t);
    const stern = waveHeight(state.x - fx * 2, state.z - fz * 2, t);
    const port = waveHeight(state.x + fz * 0.9, state.z - fx * 0.9, t);
    const star = waveHeight(state.x - fz * 0.9, state.z + fx * 0.9, t);
    const heel =
      input.forward && !state.moored ? Math.sign(Math.sin(rel)) * 0.12 * wind.strength * state.efficiency : 0;
    const targetPitch = Math.atan2(bow - stern, 4);
    const targetRoll =
      Math.atan2(star - port, 1.8) + heel + steer * 0.08 * Math.min(1, Math.abs(state.speed) / MAX_SPEED);
    const k = 1 - Math.exp(-6 * dt);
    state.pitch += (targetPitch - state.pitch) * k;
    state.roll += (targetRoll - state.roll) * k;

    boat.position.set(state.x, (bow + stern + port + star) / 4, state.z);
    boat.rotation.set(state.pitch, state.heading, state.roll, 'YXZ');

    // The boom swings out to the downwind side; further out the more the wind is behind you.
    const side = Math.sin(rel) > 0 ? -1 : 1;
    const out = 0.12 + 1.2 * THREE.MathUtils.smoothstep(state.offWind, 30, 180);
    const luff = input.forward ? 0 : Math.sin(t * 11) * 0.06; // sail flaps when not trimmed
    rig.rotation.y += (side * out + luff - rig.rotation.y) * (1 - Math.exp(-2.5 * dt));
    rig.scale.x = rig.rotation.y >= 0 ? 1 : -1; // belly of the sail faces downwind
    jib.rotation.y = rig.rotation.y * 0.85 + luff * 1.5;
    jib.scale.x = rig.scale.x;

    flag.rotation.y = rel + Math.PI + Math.sin(t * 9) * 0.15 * wind.strength;

    // Wake: drop a ring every WAKE_SPACING metres of the stern's path, filling in between
    // after a slow frame so the trail never breaks into steps.
    const sternX = state.x + Math.sin(state.heading) * 2.3;
    const sternZ = state.z + Math.cos(state.heading) * 2.3;
    if (Math.abs(state.speed) > 1.5 && lastStern) {
      const dx = sternX - lastStern.x,
        dz = sternZ - lastStern.z;
      const moved = Math.hypot(dx, dz);
      if (moved < 10) {
        wakeTravel += moved;
        while (wakeTravel >= WAKE_SPACING) {
          wakeTravel -= WAKE_SPACING;
          const back = moved > 0 ? wakeTravel / moved : 0; // how far back along this frame's path
          spawnWake(sternX - dx * back, sternZ - dz * back, t, dt * back);
        }
      }
    } else wakeTravel = 0;
    lastStern = { x: sternX, z: sternZ };
    for (const m of wake) {
      if (!m.visible) continue;
      m.userData.age += dt;
      const a = m.userData.age / 1.6;
      if (a >= 1) {
        m.visible = false;
        continue;
      }
      m.scale.setScalar(0.8 + a * 3.2);
      m.material.opacity = 0.55 * (1 - a) * (1 - a);
      m.position.y = waveHeight(m.position.x, m.position.z, t) + 0.05;
    }
  }

  return { object: boat, state, update, moorAt, anchor, setNight: lantern.setNight };
}
