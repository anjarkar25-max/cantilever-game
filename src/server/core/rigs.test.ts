import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  buildParGhosts,
  generateDailyPuzzle,
  generatePracticeRig,
  getDailyRecipe,
  getFragileOverload,
  type MaterialType,
  PRACTICE_RIGS,
  type PlacedBlock,
  resolveBlockPlacement,
  resolveFragileSpan,
  simulateSettledTilt,
  spawnTumbleBody,
  stepTumbleBody,
} from '../../shared/physics.ts';

const GEOMETRY = { pivotScreenX: 400, pivotScreenY: 236, pxPerM: 64, beamThicknessPx: 16 };

function materialsOf(dayNumber: number): MaterialType[] {
  const puzzle = generateDailyPuzzle(dayKeyFor(dayNumber));
  return puzzle.inventory.map((i) => i.material);
}

/** Day #1 is 2026-11-19 (UTC). */
function dayKeyFor(dayNumber: number): string {
  const utc = new Date(Date.UTC(2026, 10, 19 + dayNumber - 1));
  return utc.toISOString().slice(0, 10);
}

void describe('curated material kits', () => {
  void it('keeps days #1-#4 on the standard kit', () => {
    for (let d = 1; d <= 4; d++) {
      assert.equal(getDailyRecipe(d).kit, 'standard');
      assert.equal(getDailyRecipe(d).fragile, false);
    }
  });

  void it('rotates every kit and the fragile span within 48 days', () => {
    const kits = new Set<string>();
    let fragileDays = 0;
    for (let d = 1; d <= 48; d++) {
      const recipe = getDailyRecipe(d);
      kits.add(recipe.kit);
      if (recipe.fragile) fragileDays += 1;
    }
    assert.deepEqual([...kits].sort(), ['heavy-foundry', 'iron-cedar', 'standard']);
    assert.ok(fragileDays >= 6);
  });

  void it('locks DMP and LED on Iron & Cedar days and cedar + DMP on Heavy Foundry days', () => {
    let ironDays = 0;
    let foundryDays = 0;
    for (let d = 1; d <= 60; d++) {
      const mats = materialsOf(d);
      const recipe = getDailyRecipe(d);
      if (recipe.kit === 'iron-cedar') {
        ironDays += 1;
        assert.deepEqual(mats, ['cedar', 'brass', 'iron']);
      }
      if (recipe.kit === 'heavy-foundry') {
        foundryDays += 1;
        assert.deepEqual(mats, ['brass', 'iron', 'lead']);
      }
      // Gusts always keep a damper available.
      if (recipe.wind) assert.ok(mats.includes('rubber'));
    }
    assert.ok(ironDays > 0 && foundryDays > 0);
  });

  void it('refuses to place a locked material and keeps reference rigs inside the kit', () => {
    for (let d = 1; d <= 60; d++) {
      const puzzle = generateDailyPuzzle(dayKeyFor(d));
      const locked = (['cedar', 'brass', 'iron', 'rubber', 'lead'] as MaterialType[]).filter(
        (m) => !puzzle.inventory.some((i) => i.material === m)
      );
      for (const m of locked) {
        assert.equal(resolveBlockPlacement(puzzle, [], 'blk-x', m, 0), null);
      }
      for (const ref of puzzle.referenceSolution) {
        assert.ok(puzzle.inventory.some((i) => i.material === ref.material));
      }
    }
  });

  void it('is deterministic and every reference rig settles inside the balance tolerance', () => {
    for (let d = 1; d <= 60; d++) {
      const key = dayKeyFor(d);
      const a = generateDailyPuzzle(key);
      assert.deepEqual(a, generateDailyPuzzle(key));
      assert.ok(simulateSettledTilt(a, a.referenceSolution) <= 1.5, `day ${d}`);
      assert.equal(getFragileOverload(a, a.referenceSolution).length, 0);
    }
  });
});

void describe('fragile span', () => {
  const fragileKey = dayKeyFor(
    Array.from({ length: 48 }, (_, i) => i + 1).find((d) => getDailyRecipe(d).fragile) ?? 13
  );
  const puzzle = generateDailyPuzzle(fragileKey);
  const zone = puzzle.fragileZone;

  void it('exposes a 2.5kg limit on a segment of the beam', () => {
    assert.ok(zone);
    assert.equal(zone.maxMass, 2.5);
    assert.ok(zone.end > zone.start);
  });

  void it('does not trigger below the limit and drops the heaviest block above it', () => {
    assert.ok(zone);
    const mid = (zone.start + zone.end) / 2;
    const cedar: PlacedBlock = { blockId: 'blk-1', material: 'cedar', x: mid - 1, tier: 0 };
    const brass: PlacedBlock = { blockId: 'blk-2', material: 'brass', x: mid + 0.7, tier: 0 };
    assert.deepEqual(getFragileOverload(puzzle, [cedar]), []);
    assert.deepEqual(getFragileOverload(puzzle, [cedar, brass]), ['blk-2']);
    const resolved = resolveFragileSpan(puzzle, [cedar, brass]);
    assert.deepEqual(
      resolved.dropped.map((b) => b.blockId),
      ['blk-2']
    );
    assert.deepEqual(
      resolved.nextPlaced.map((b) => b.blockId),
      ['blk-1']
    );
  });

  void it('ignores blocks outside the zone', () => {
    assert.ok(zone);
    const safeX = zone.start > 0 ? zone.start - 1.6 : zone.end + 1.6;
    const lead: PlacedBlock = { blockId: 'blk-5', material: 'lead', x: safeX, tier: 0 };
    assert.deepEqual(getFragileOverload(puzzle, [lead]), []);
  });
});

void describe('master architect par ghosts', () => {
  void it('builds GALILEO, BRUNEL and NEWTON on every rig with tiered tilts', () => {
    for (let d = 1; d <= 30; d++) {
      const puzzle = generateDailyPuzzle(dayKeyFor(d));
      const ghosts = buildParGhosts(puzzle);
      assert.deepEqual(
        ghosts.map((g) => g.username),
        ['GALILEO', 'BRUNEL', 'NEWTON']
      );
      const [bronze, silver, gold] = ghosts;
      assert.ok(bronze && silver && gold);
      assert.ok(bronze.tiltDeg > 0.6 && bronze.tiltDeg < 1.1, `bronze d${d}: ${bronze.tiltDeg}`);
      assert.ok(silver.tiltDeg > 0.1 && silver.tiltDeg < 0.35, `silver d${d}: ${silver.tiltDeg}`);
      assert.ok(gold.tiltDeg <= 0.08, `gold d${d}: ${gold.tiltDeg}`);
      for (const g of ghosts) {
        assert.equal(g.isPar, true);
        for (const b of g.blocks) {
          assert.ok(puzzle.inventory.some((i) => i.material === b.material));
        }
        assert.equal(getFragileOverload(puzzle, g.blocks).length, 0);
      }
    }
  });
});

void describe('practice showcase rigs', () => {
  void it('provides the five curated rigs in order', () => {
    assert.deepEqual(
      PRACTICE_RIGS.map((r) => r.title),
      [
        'Rolling Ballast',
        'Crosswind Gusts',
        'Fragile Span',
        'No-Damper Iron Truss',
        'Exclusion Zone',
      ]
    );
    const [ballast, wind, fragile, iron, exclusion] = PRACTICE_RIGS.map((_, i) =>
      generatePracticeRig(i)
    );
    assert.ok(ballast?.ballast);
    assert.ok(wind?.wind);
    assert.ok(fragile?.fragileZone);
    assert.deepEqual(
      iron?.inventory.map((i) => i.material),
      ['cedar', 'brass', 'iron']
    );
    assert.ok(exclusion?.noBuildZones?.length);
  });
});

void describe('ballistic tumble', () => {
  const block: PlacedBlock = { blockId: 'blk-2', material: 'brass', x: 4.5, tier: 0 };
  const spawn = (angularVelDeg: number) =>
    spawnTumbleBody({
      id: 't',
      block,
      pivotX: 0,
      angleDeg: 20,
      angularVelDeg,
      dir: 1,
      slideSpeedMps: 1.3,
      geometry: GEOMETRY,
    });

  void it('inherits tangential velocity and slide speed', () => {
    const still = spawn(0);
    const swinging = spawn(30);
    assert.ok(still.vx > 0 && still.vy > 0, 'slides down-slope along a tilted beam');
    assert.ok(swinging.vy > still.vy, 'clockwise beam rotation pushes a right-hand block down');
  });

  void it('accelerates under gravity, spins up while tipping, and fades only after leaving the view', () => {
    let body = spawn(0);
    const startSpin = body.omega;
    const startVy = body.vy;
    for (let i = 0; i < 12; i++) {
      const next = stepTumbleBody(body, 1 / 60, 64, 800, 400);
      assert.ok(next);
      body = next;
    }
    assert.ok(body.omega > startSpin);
    assert.ok(body.vy > startVy + 9.81 * 64 * 0.19);
    assert.equal(body.alpha, 1);

    let fadedAtY = Infinity;
    let guard = 0;
    let current: typeof body | null = body;
    while (current && guard++ < 1200) {
      if (current.alpha < 1) fadedAtY = Math.min(fadedAtY, current.y);
      current = stepTumbleBody(current, 1 / 60, 64, 800, 400);
    }
    assert.equal(current, null, 'body is removed once faded');
    assert.ok(fadedAtY > 400, 'alpha only drops once the block is below the viewport');
  });
});
