import { heightAt, getIslands, groundColor } from './world.js';
import { searchArea } from './treasure.js';

// A north-up map. Small: a window centred on you. Large (click it or press M): the whole world,
// with island names. Shows the jetty, lighthouse, fishing spots, the boat and you, treasure
// once it's found, and the search area of any treasure you've asked a hint for. In an
// archipelago, islands you haven't charted yet show only as a dashed outline and a "?".

const WORLD_HALF = 240; // world units from the centre to the edge of the painted map
const LOCAL_HALF = 100; // how much the small map shows around you
const RES = 360;

export function createMinimap(canvas, legend) {
  const ctx = canvas.getContext('2d');
  const base = document.createElement('canvas');
  base.width = base.height = RES;
  let large = false;

  // Paint the terrain once per world, and again whenever an island is charted.
  function paintTerrain() {
    const g = base.getContext('2d');
    const img = g.createImageData(RES, RES);
    const land = new Map(); // the same few colours over and over: convert each once
    const hidden = getIslands().filter((isl) => isl.charted === false);
    const unknown = (x, z) => hidden.some((isl) => Math.hypot(x - isl.x, z - isl.z) < (isl.reach ?? isl.r) + 6);
    for (let j = 0; j < RES; j++) {
      for (let i = 0; i < RES; i++) {
        const x = (i / RES - 0.5) * 2 * WORLD_HALF;
        const z = (j / RES - 0.5) * 2 * WORLD_HALF;
        const h = heightAt(x, z);
        let c;
        if (h < -2.5 || unknown(x, z)) c = [26, 92, 150];
        else if (h < -0.8) c = [44, 140, 180];
        else if (h < 0) c = [96, 200, 196];
        else {
          // The terrain's own colours, so each island type and its groves show.
          const col = groundColor(x, z, h);
          c = land.get(col);
          if (!c) {
            const hex = col.getHex();
            land.set(col, (c = [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255]));
          }
        }
        img.data.set([c[0], c[1], c[2], 255], (j * RES + i) * 4);
      }
    }
    g.putImageData(img, 0, 0);
  }

  function arrow(x, y, angle, size, fill) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.beginPath();
    ctx.moveTo(0, -size);
    ctx.lineTo(size * 0.65, size * 0.75);
    ctx.lineTo(0, size * 0.35);
    ctx.lineTo(-size * 0.65, size * 0.75);
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = '#222';
    ctx.stroke();
    ctx.restore();
  }

  // s: about half the icon's size.
  function siteIcon(kind, x, y, s) {
    ctx.save();
    ctx.translate(x, y);
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = '#222';
    ctx.beginPath();
    if (kind === 'shipwreck') {
      ctx.fillStyle = '#8a5a33';
      ctx.moveTo(-s * 1.2, -s * 0.3);
      ctx.lineTo(s * 1.2, -s * 0.3);
      ctx.lineTo(s * 0.7, s * 0.6);
      ctx.lineTo(-s * 0.7, s * 0.6);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-s * 0.1, -s * 0.3);
      ctx.lineTo(s * 0.5, -s * 1.2);
      ctx.stroke();
    } else if (kind === 'tower') {
      ctx.fillStyle = '#b8b2a8';
      ctx.rect(-s * 0.6, -s, s * 1.2, s * 1.8);
      ctx.fill();
      ctx.stroke();
    } else if (kind === 'hut') {
      ctx.fillStyle = '#a27a4f';
      ctx.moveTo(-s, 0);
      ctx.lineTo(0, -s);
      ctx.lineTo(s, 0);
      ctx.lineTo(s * 0.75, 0);
      ctx.lineTo(s * 0.75, s * 0.8);
      ctx.lineTo(-s * 0.75, s * 0.8);
      ctx.lineTo(-s * 0.75, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else {
      ctx.fillStyle = '#9d978e';
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        ctx.beginPath();
        ctx.arc(Math.cos(a) * s * 0.9, Math.sin(a) * s * 0.9, s * 0.3, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  // world: { jetty, lighthouse, fishing, treasure, boat, player, playMode, cameraYaw }
  function draw(world) {
    const size = canvas.clientWidth;
    if (!size) return;
    const dpr = Math.min(window.devicePixelRatio, 2);
    if (canvas.width !== Math.round(size * dpr)) canvas.width = canvas.height = Math.round(size * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Which part of the world this view shows.
    const me = world.playMode === 'walk' ? world.player.state : world.boat.state;
    const half = large ? WORLD_HALF : LOCAL_HALF;
    const cx = large ? 0 : me.x,
      cz = large ? 0 : me.z;
    const toMap = (x, z) => [((x - cx) / half / 2 + 0.5) * size, ((z - cz) / half / 2 + 0.5) * size];

    ctx.fillStyle = 'rgb(26,92,150)';
    ctx.fillRect(0, 0, size, size);
    const srcScale = RES / (2 * WORLD_HALF);
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(
      base,
      (cx - half + WORLD_HALF) * srcScale,
      (cz - half + WORLD_HALF) * srcScale,
      2 * half * srcScale,
      2 * half * srcScale,
      0,
      0,
      size,
      size
    );
    const k = Math.max(1, size / 200); // marker scale

    // Jetty
    const [jx0, jy0] = toMap(world.jetty.start.x, world.jetty.start.z);
    const [jx1, jy1] = toMap(world.jetty.end.x, world.jetty.end.z);
    ctx.strokeStyle = '#6b4a2b';
    ctx.lineWidth = Math.max(2.5, 3 * (LOCAL_HALF / half) * k);
    ctx.beginPath();
    ctx.moveTo(jx0, jy0);
    ctx.lineTo(jx1, jy1);
    ctx.stroke();

    // Lighthouse
    const [lx, ly] = toMap(world.lighthouse.x, world.lighthouse.z);
    ctx.fillStyle = '#c8372d';
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(lx, ly, 3.5 * k, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // What hasn't been charted yet stays off the map (archipelago).
    const islands = getIslands();
    const hidden = islands.filter((isl) => isl.charted === false);
    const offMap = (x, z) => hidden.some((isl) => Math.hypot(x - isl.x, z - isl.z) < (isl.reach ?? isl.r) + 12);

    // Harbour lights (archipelago): a small yellow lamp.
    for (const light of world.harbour?.lights ?? []) {
      if (offMap(light.x, light.z)) continue;
      const [x, y] = toMap(light.x, light.z);
      ctx.fillStyle = '#ffd24a';
      ctx.strokeStyle = '#3a2a00';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(x, y, 2.6 * k, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // Landmarks (style 3 islands): a little picture of each, named on the big map.
    for (const site of world.sites ?? []) {
      if (offMap(site.x, site.z)) continue;
      const [x, y] = toMap(site.x, site.z);
      siteIcon(site.kind, x, y, 4 * k);
      if (large) {
        ctx.font = `600 ${Math.round(Math.min(9 * k, 13))}px system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.fillStyle = 'rgba(0,0,0,0.5)';
        ctx.fillText(site.label, x + 1, y + 6 * k + 9);
        ctx.fillStyle = '#fff';
        ctx.fillText(site.label, x, y + 6 * k + 8);
      }
    }

    // Fishing spots
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = 1.2;
    for (const sp of world.fishing.spots) {
      if (offMap(sp.x, sp.z)) continue;
      const [x, y] = toMap(sp.x, sp.z);
      ctx.beginPath();
      ctx.arc(x, y, 3 * k, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(x, y, 1, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Current lanes: rings show the affected water and arrows show the dominant flow.
    for (const zone of world.currents.zones) {
      const [x, y] = toMap(zone.x, zone.z);
      const radius = (zone.radius / (half * 2)) * size;
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(170,235,255,0.65)';
      ctx.lineWidth = Math.max(1, 1.5 * (LOCAL_HALF / half) * k);
      ctx.setLineDash([4 * k, 4 * k]);
      ctx.stroke();
      ctx.setLineDash([]);
      arrow(
        x,
        y,
        Math.atan2(zone.angleX ?? Math.sin(zone.angle), -(zone.angleZ ?? Math.cos(zone.angle))),
        5 * k,
        '#b8efff'
      );
    }

    // Treasure: only what you've found (filled, with a tick), plus the search area for hints.
    const treasureItems = world.gameMode === 'fishing-trip' ? [] : world.treasure.items;
    for (const it of treasureItems) {
      if (it.collected || !world.hinted?.includes(it.id)) continue;
      const area = searchArea(it);
      const [x, y] = toMap(area.x, area.z);
      ctx.beginPath();
      ctx.arc(x, y, (area.r / (half * 2)) * size, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255,210,74,0.18)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,210,74,0.95)';
      ctx.lineWidth = 2;
      ctx.setLineDash([3 * k, 3 * k]);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    for (const it of treasureItems) {
      if (!it.collected) continue;
      const [x, y] = toMap(it.x, it.z);
      const r = 3.5 * k;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fillStyle = '#ffd24a';
      ctx.fill();
      ctx.strokeStyle = '#5a3d00';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(x - r * 0.5, y);
      ctx.lineTo(x - r * 0.1, y + r * 0.45);
      ctx.lineTo(x + r * 0.55, y - r * 0.45);
      ctx.stroke();
    }

    // Uncharted islands: a pale patch of old parchment with a question mark, so you know
    // there's something out there worth sailing to (sea stacks stay a surprise until you're
    // near). Solid and filled, unlike the dashed rings of the currents.
    for (const isl of hidden) {
      if (isl.islet) continue;
      const [x, y] = toMap(isl.x, isl.z);
      const r = (isl.r / (half * 2)) * size;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(232,214,170,0.28)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(245,232,200,0.8)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.font = `700 ${Math.round(Math.max(10, Math.min(r * 0.9, 22)))}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = 'rgba(255,255,255,0.75)';
      ctx.fillText('?', x, y);
      ctx.textBaseline = 'alphabetic';
    }

    // Island names on the big map.
    if (large) {
      ctx.font = `600 ${Math.round(Math.min(11 * k, 18))}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      for (const isl of islands) {
        if (isl.islet && isl.charted === false) continue;
        const label = isl.charted === false ? 'Uncharted' : isl.name;
        const [x, y] = toMap(isl.x, isl.z + isl.r + (isl.islet ? 8 : 14));
        if (isl.islet) ctx.font = `500 ${Math.round(Math.min(8 * k, 12))}px system-ui, sans-serif`;
        ctx.fillStyle = 'rgba(0,0,0,0.45)';
        ctx.fillText(label, x + 1, y + 1);
        ctx.fillStyle = isl.charted === false ? 'rgba(255,255,255,0.7)' : '#fff';
        ctx.fillText(label, x, y);
        if (isl.islet) ctx.font = `600 ${Math.round(Math.min(11 * k, 18))}px system-ui, sans-serif`;
      }
    }

    // Boat and player.
    const b = world.boat.state;
    const [bx, by] = toMap(b.x, b.z);
    arrow(bx, by, -b.heading, 6 * k * 0.8, '#f3efe4');
    if (world.playMode === 'walk') {
      const [px, py] = toMap(world.player.state.x, world.player.state.z);
      arrow(px, py, world.cameraYaw, 5 * k * 0.8, '#4fb0ff');
    }

    // Scale bar, so clue distances can be measured on the map.
    const metres = large ? 100 : 50;
    const barLen = (metres / (half * 2)) * size;
    const bx0 = 8 * k,
      by0 = size - 8 * k;
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(bx0, by0 - 4);
    ctx.lineTo(bx0, by0);
    ctx.lineTo(bx0 + barLen, by0);
    ctx.lineTo(bx0 + barLen, by0 - 4);
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.font = `600 ${Math.round(Math.min(9 * k, 12))}px system-ui, sans-serif`;
    ctx.textAlign = 'left';
    ctx.fillText(`${metres} m`, bx0 + barLen + 4, by0);

    // North marker
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.font = `600 ${Math.round(10 * k * 0.8)}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText('N', size / 2, 12 * k * 0.8);
  }

  const listeners = [];
  function toggle() {
    large = !large;
    canvas.classList.toggle('large', large);
    canvas.setAttribute('aria-pressed', String(large));
    canvas.setAttribute('aria-label', large ? 'Map. Activate to shrink.' : 'Map. Activate to enlarge.');
    legend.hidden = !large;
    for (const fn of listeners) fn(large);
  }
  canvas.addEventListener('click', toggle);
  canvas.addEventListener('keydown', (event) => {
    if (event.code !== 'Enter' && event.code !== 'Space') return;
    event.preventDefault();
    toggle();
  });

  return {
    paintTerrain,
    draw,
    toggle,
    onToggle: (fn) => listeners.push(fn),
    get large() {
      return large;
    },
  };
}
