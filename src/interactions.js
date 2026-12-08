// What pressing E (or tapping the prompt) does right now: dock, go ashore, board,
// climb the lighthouse or the ruined tower (and light its beacon), dig for treasure, fish, or swim back when the tide has come in.

export function createInteractions({
  getWorld,
  rules,
  boat,
  player,
  audio,
  getMode,
  getPlayMode,
  setMode,
  onDock = () => {},
  onDig = () => {},
  onBeacon = () => {},
  canDig = () => true,
}) {
  function goAshore(x, z) {
    // Face away from the boat, towards the island.
    const ax = x - boat.state.x,
      az = z - boat.state.z;
    const len = Math.hypot(ax, az) || 1;
    player.placeAt(x, z, x + (ax / len) * 10, z + (az / len) * 10);
    setMode('walk');
  }

  // Nearest spot you could step onto, within reach of the boat.
  function nearestLanding() {
    const { obstacles } = getWorld();
    for (let r = 2; r <= 7; r += 1) {
      for (let k = 0; k < 16; k++) {
        const a = (k / 16) * Math.PI * 2;
        const x = boat.state.x + Math.cos(a) * r,
          z = boat.state.z + Math.sin(a) * r;
        if (rules.isLanding(x, z) && !obstacles.near(x, z, 0.4)) return { x, z };
      }
    }
    return null;
  }

  // Who is holding the rod right now (the boat when stopped, or you on foot).
  function angler() {
    if (getPlayMode() === 'sail') {
      const b = boat.state;
      return { x: b.x, z: b.z, y: boat.object.position.y, canFish: Math.abs(b.speed) < 1.5 };
    }
    const p = player.state;
    return { x: p.x, z: p.z, y: p.y, canFish: !rules.onGallery };
  }

  function current() {
    const mode = getMode();
    if (mode !== 'sail' && mode !== 'walk') return null;
    const { jetty, lighthouse, fishing, treasure } = getWorld();
    const fish = fishing.action(angler());
    if (fishing.busy) return fish; // mid-cast: reel in / strike take priority

    if (mode === 'sail') {
      const b = boat.state;
      if (Math.hypot(b.x - jetty.berth.x, b.z - jetty.berth.z) < 10 && Math.abs(b.speed) < 7) {
        return {
          label: b.moored ? 'Go ashore' : 'Dock at the jetty',
          run: () => {
            if (!b.moored) {
              boat.moorAt(jetty.berth.x, jetty.berth.z, jetty.berth.heading);
              onDock();
            }
            player.placeAt(jetty.landing.x, jetty.landing.z, jetty.landing.lookAt.x, jetty.landing.lookAt.z);
            setMode('walk');
          },
        };
      }
      if (fish) return fish;
      if (Math.abs(b.speed) < 8) {
        const spot = nearestLanding();
        if (spot)
          return {
            label: 'Drop anchor and go ashore',
            run: () => {
              boat.anchor();
              goAshore(spot.x, spot.z);
            },
          };
      }
      return null;
    }

    // On foot.
    const p = player.state;
    const perch = rules.perch;
    if (perch) {
      if (perch.beacon && !perch.beacon.lit()) {
        return {
          label: 'Light the beacon',
          run: () => {
            perch.beacon.light();
            onBeacon();
          },
        };
      }
      return {
        label: 'Climb down',
        run: () => {
          rules.perch = null;
          const d = perch.exit;
          player.placeAt(d.x, d.z, d.lookX, d.lookZ);
        },
      };
    }
    if (lighthouse.nearDoor(p.x, p.z)) {
      return {
        label: 'Climb the lighthouse',
        run: () => {
          rules.perch = {
            y: lighthouse.galleryY,
            contains: lighthouse.onGallery,
            surface: 'metal',
            label: 'Up the lighthouse',
            exit: lighthouse.doorStep,
          };
          const g = lighthouse.galleryStart;
          player.placeAt(g.x, g.z, g.lookX, g.lookZ);
        },
      };
    }
    // The island's treasure, or the next piece of the captain's trail.
    const { trail } = getWorld();
    let source = treasure;
    let buried = canDig() ? treasure.diggable(p.x, p.z) : null;
    if (!buried && canDig() && trail) {
      source = trail.treasure;
      buried = source.diggable(p.x, p.z);
    }
    if (buried?.submerged) return { label: 'Under water: dig at low tide', run: () => {} };
    if (buried) {
      return {
        label: 'Dig here',
        run: () => {
          if (source.dig(buried.item)) onDig(buried.item);
        },
      };
    }
    // After digging, so treasure buried by the doorway can still be dug up.
    const { ruin } = getWorld();
    if (ruin?.nearDoor(p.x, p.z)) {
      return {
        label: 'Climb the ruined tower',
        run: () => {
          rules.perch = ruin.perch;
          const s = ruin.topStart;
          player.placeAt(s.x, s.z, s.lookX, s.lookZ);
        },
      };
    }
    if (Math.hypot(p.x - boat.state.x, p.z - boat.state.z) < 7.5) {
      return { label: 'Board the boat', run: () => setMode('sail') };
    }
    if (rules.isSwimming(p.x, p.z)) {
      return {
        label: 'Swim back to the boat',
        run: () => {
          audio.play.splash();
          setMode('sail');
        },
      };
    }
    return fish;
  }

  return { current, angler };
}
