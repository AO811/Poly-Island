import { heightAt } from './world.js';

// A north-up map of the island: jetty, lighthouse, fishing spots, treasure, and you.
// Click it (or press M) to toggle between corner and large view.

const EXTENT = 130; // world units from the centre to the map edge

export function createMinimap(canvas) {
  const ctx = canvas.getContext('2d');
  const base = document.createElement('canvas');
  const RES = 200;
  base.width = base.height = RES;
  let large = false;

  // Paint the terrain once per island.
  function paintTerrain() {
    const g = base.getContext('2d');
    const img = g.createImageData(RES, RES);
    for (let j = 0; j < RES; j++) {
      for (let i = 0; i < RES; i++) {
        const x = (i / RES - 0.5) * 2 * EXTENT;
        const z = (j / RES - 0.5) * 2 * EXTENT;
        const h = heightAt(x, z);
        let c;
        if (h < -2.5) c = [26, 92, 150];
        else if (h < -0.6) c = [44, 140, 180];
        else if (h < 0) c = [90, 200, 200];
        else if (h < 1.2) c = [236, 214, 150];
        else if (h < 5) c = [110, 176, 74];
        else if (h < 9.5) c = [72, 132, 58];
        else if (h < 13) c = [140, 132, 120];
        else c = [245, 247, 250];
        const k = (j * RES + i) * 4;
        img.data.set([c[0], c[1], c[2], 255], k);
      }
    }
    g.putImageData(img, 0, 0);
  }

  function toMap(x, z, size) {
    return [(x / EXTENT / 2 + 0.5) * size, (z / EXTENT / 2 + 0.5) * size];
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

  // world: { jetty, lighthouse, fishing, treasure, boat, player, playMode, cameraYaw }
  function draw(world) {
    const size = canvas.clientWidth;
    const dpr = Math.min(window.devicePixelRatio, 2);
    if (canvas.width !== size * dpr) { canvas.width = canvas.height = size * dpr; }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(base, 0, 0, size, size);
    const s = size / 200; // scale markers with the map size

    // Jetty
    const [jx0, jy0] = toMap(world.jetty.start.x, world.jetty.start.z, size);
    const [jx1, jy1] = toMap(world.jetty.end.x, world.jetty.end.z, size);
    ctx.strokeStyle = '#6b4a2b';
    ctx.lineWidth = Math.max(2.5, 3 * s);
    ctx.beginPath(); ctx.moveTo(jx0, jy0); ctx.lineTo(jx1, jy1); ctx.stroke();

    // Lighthouse
    const [lx, ly] = toMap(world.lighthouse.x, world.lighthouse.z, size);
    ctx.fillStyle = '#c8372d';
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(lx, ly, 3.5 * Math.max(1, s), 0, Math.PI * 2); ctx.fill(); ctx.stroke();

    // Fishing spots
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = 1.2;
    for (const sp of world.fishing.spots) {
      const [x, y] = toMap(sp.x, sp.z, size);
      ctx.beginPath(); ctx.arc(x, y, 3 * Math.max(1, s), 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath(); ctx.arc(x, y, 1, 0, Math.PI * 2); ctx.stroke();
    }

    // Treasure: hollow until found, then filled with a tick.
    for (const it of world.treasure.items) {
      const [x, y] = toMap(it.x, it.z, size);
      const r = 3.5 * Math.max(1, s);
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2);
      if (it.collected) {
        ctx.fillStyle = '#ffd24a'; ctx.fill();
        ctx.strokeStyle = '#5a3d00'; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.moveTo(x - r * 0.5, y); ctx.lineTo(x - r * 0.1, y + r * 0.45); ctx.lineTo(x + r * 0.55, y - r * 0.45); ctx.stroke();
      } else {
        ctx.strokeStyle = 'rgba(255,210,74,0.9)'; ctx.lineWidth = 1.5; ctx.stroke();
      }
    }

    // Boat and player.
    const b = world.boat.state;
    const [bx, by] = toMap(b.x, b.z, size);
    arrow(bx, by, -b.heading, 6 * Math.max(1, s * 0.8), '#f3efe4');
    if (world.playMode === 'walk') {
      const [px, py] = toMap(world.player.state.x, world.player.state.z, size);
      arrow(px, py, world.cameraYaw, 5 * Math.max(1, s * 0.8), '#4fb0ff');
    }

    // North marker
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.font = `600 ${Math.round(10 * Math.max(1, s * 0.8))}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText('N', size / 2, 12 * Math.max(1, s * 0.8));
  }

  function toggle() {
    large = !large;
    canvas.classList.toggle('large', large);
  }
  canvas.addEventListener('click', toggle);

  return { paintTerrain, draw, toggle };
}
