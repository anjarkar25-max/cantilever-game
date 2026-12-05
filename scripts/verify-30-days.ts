/**
 * 30-day solvability stress test for CANTILEVER daily rigs.
 *
 * Run:  node --experimental-strip-types --no-warnings scripts/verify-30-days.ts [--start=YYYY-MM-DD] [--days=30]
 *   or: npx tsx scripts/verify-30-days.ts
 *
 * For each consecutive UTC day it:
 *   1. generates the puzzle and checks every numeric field is finite,
 *   2. checks the geometry is valid (beam bounds, reachable target, legal reference placements),
 *   3. replays the shipped reference solution through the real 60Hz physics,
 *   4. independently searches for a solution (deterministic placement search) and replays it,
 *   5. respects the day's Curated Material Kit (locked materials are never used) and the
 *      Fragile Span maxMass (no block may snap off),
 *   6. checks the three Master Architect Par Ghosts exist, stay inside the kit and are solvable.
 * It then replays the five LAB / RIGS practice showcase rigs the same way.
 * A day passes when a replay reaches `isSolved` (target reached, within ±1.5°, held 2.5s),
 * the angle stays inside tolerance, and no block ever slips off or drifts.
 *
 * Gameplay code is only imported, never modified.
 */
import {
  BALANCE_TOLERANCE_DEG,
  checkTargetReached,
  createInitialPhysicsState,
  type DailyPuzzle,
  FIXED_DT,
  generateDailyPuzzle,
  generatePracticeRig,
  getFragileOverload,
  getUtcDateKey,
  HOLD_REQUIRED_SECONDS,
  MATERIALS,
  type MaterialType,
  PAR_BENCHMARKS,
  buildParGhosts,
  isMaterialInKit,
  PRACTICE_RIGS,
  type PlacedBlock,
  resolveBlockPlacement,
  stepBlockSlip,
  stepPhysics,
} from '../src/shared/physics.ts';

const SIM_SECONDS = 45;

interface SimResult {
  solved: boolean;
  reason: string;
  finalTiltDeg: number;
  solveTimeSec: number;
  maxAbsTiltDeg: number;
}

function parseArgs(): { start: string; days: number } {
  let start = getUtcDateKey(0);
  let days = 30;
  for (const arg of process.argv.slice(2)) {
    if (arg.startsWith('--start=')) start = arg.slice('--start='.length);
    if (arg.startsWith('--days=')) days = Math.max(1, Number(arg.slice('--days='.length)) || 30);
  }
  return { start, days };
}

function shiftKey(dateKey: string, offset: number): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const utc = new Date(Date.UTC(y ?? 2026, (m ?? 1) - 1, (d ?? 1) + offset));
  return `${utc.getUTCFullYear()}-${String(utc.getUTCMonth() + 1).padStart(2, '0')}-${String(
    utc.getUTCDate()
  ).padStart(2, '0')}`;
}

function findNonFinite(value: unknown, path = 'puzzle'): string | null {
  if (typeof value === 'number') return Number.isFinite(value) ? null : path;
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) {
      const bad = findNonFinite(value[i], `${path}[${i}]`);
      if (bad) return bad;
    }
    return null;
  }
  if (value && typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) {
      const bad = findNonFinite(v, `${path}.${k}`);
      if (bad) return bad;
    }
  }
  return null;
}

function checkGeometry(puzzle: DailyPuzzle): string | null {
  const bad = findNonFinite(puzzle);
  if (bad) return `NaN/Infinity at ${bad}`;
  const half = puzzle.beamHalfLength;
  if (Math.abs(puzzle.pivotX) >= half) return 'pivot outside beam';
  if (Math.abs(puzzle.targetX) >= half) return 'target outside beam';
  if (Math.sign(puzzle.targetX) !== (puzzle.targetSide === 'right' ? 1 : -1)) {
    return 'target on wrong side';
  }
  for (const load of puzzle.fixedLoads) {
    if (load.mass <= 0 || Math.abs(load.x) + load.width / 2 > half) return `bad fixed load ${load.id}`;
  }
  if (puzzle.ballast && puzzle.ballast.railStartX >= puzzle.ballast.railEndX) return 'bad ballast rail';
  if (puzzle.fragileZone && puzzle.fragileZone.maxMass <= 0) return 'bad fragile maxMass';
  const rebuilt: PlacedBlock[] = [];
  for (const ref of puzzle.referenceSolution) {
    if (!isMaterialInKit(puzzle, ref.material)) return `reference uses locked ${ref.material}`;
    const placed = resolveBlockPlacement(puzzle, rebuilt, ref.blockId, ref.material, ref.x);
    if (!placed) return `reference block ${ref.blockId} not placeable`;
    rebuilt.push(placed);
  }
  if (getFragileOverload(puzzle, rebuilt).length > 0) return 'reference overloads fragile span';
  return null;
}

/** Real 60Hz replay: physics + gravity-slip stepping exactly as the client loop runs them. */
function simulate(puzzle: DailyPuzzle, blocks: PlacedBlock[]): SimResult {
  const locked = blocks.find((b) => !isMaterialInKit(puzzle, b.material));
  if (locked) {
    return { solved: false, reason: `locked material ${locked.material}`, finalTiltDeg: NaN, solveTimeSec: 0, maxAbsTiltDeg: NaN };
  }
  if (getFragileOverload(puzzle, blocks).length > 0) {
    return { solved: false, reason: 'fragile span snapped', finalTiltDeg: NaN, solveTimeSec: 0, maxAbsTiltDeg: NaN };
  }
  let placed = blocks.map((b) => ({ ...b }));
  const original = blocks.map((b) => ({ ...b }));
  let state = createInitialPhysicsState(puzzle);
  const slipTimers: Record<string, number> = {};
  const stamps: Record<string, number> = {};
  for (const b of placed) stamps[b.blockId] = 0;

  const steps = Math.round(SIM_SECONDS / FIXED_DT);
  let maxAbs = 0;
  for (let i = 0; i < steps; i++) {
    state = stepPhysics(puzzle, placed, state, FIXED_DT);
    if (!Number.isFinite(state.angleDeg) || !Number.isFinite(state.angularVelDeg)) {
      return { solved: false, reason: 'NaN in physics state', finalTiltDeg: NaN, solveTimeSec: 0, maxAbsTiltDeg: NaN };
    }
    maxAbs = Math.max(maxAbs, Math.abs(state.angleDeg));

    if (!state.isSolved) {
      const slip = stepBlockSlip(
        puzzle,
        placed,
        state.angleDeg,
        FIXED_DT,
        slipTimers,
        stamps,
        Math.round(i * FIXED_DT * 1000),
        null
      );
      if (slip.slippedOut.length > 0) {
        return {
          solved: false,
          reason: `block slid off (${slip.slippedOut[0]?.block.material})`,
          finalTiltDeg: Math.abs(state.angleDeg),
          solveTimeSec: i * FIXED_DT,
          maxAbsTiltDeg: maxAbs,
        };
      }
      if (slip.changed) placed = slip.nextPlaced;
    }

    if (state.isSolved) {
      const drifted = placed.some((b, idx) => {
        const o = original[idx];
        return !o || Math.abs(b.x - o.x) > 0.0005 || b.tier !== o.tier;
      });
      const tilt = Math.abs(state.angleDeg);
      const ok =
        !drifted &&
        state.targetReached &&
        tilt <= BALANCE_TOLERANCE_DEG &&
        state.equilibriumSeconds >= HOLD_REQUIRED_SECONDS;
      return {
        solved: ok,
        reason: ok ? 'ok' : drifted ? 'blocks drifted' : 'solved flag without tolerance',
        finalTiltDeg: tilt,
        solveTimeSec: i * FIXED_DT,
        maxAbsTiltDeg: maxAbs,
      };
    }
  }
  return {
    solved: false,
    reason: `never held +/-${BALANCE_TOLERANCE_DEG} deg for ${HOLD_REQUIRED_SECONDS}s in ${SIM_SECONDS}s`,
    finalTiltDeg: Math.abs(state.angleDeg),
    solveTimeSec: SIM_SECONDS,
    maxAbsTiltDeg: maxAbs,
  };
}

function staticMoment(puzzle: DailyPuzzle, blocks: PlacedBlock[]): number {
  let moment = puzzle.beamMass * (0 - puzzle.pivotX);
  for (const load of puzzle.fixedLoads) moment += load.mass * (load.x - puzzle.pivotX);
  for (const b of blocks) moment += MATERIALS[b.material].mass * (b.x - puzzle.pivotX);
  return moment;
}

const BLOCK_IDS: Record<MaterialType, string> = {
  cedar: 'blk-1',
  brass: 'blk-2',
  iron: 'blk-3',
  rubber: 'blk-4',
  lead: 'blk-5',
};

const REACH_ORDER: MaterialType[] = ['cedar', 'brass', 'lead', 'iron'];

/** Candidate reach-block placements that touch the target line, innermost legal first. */
function reachCandidates(puzzle: DailyPuzzle, material: MaterialType): PlacedBlock[] {
  const spec = MATERIALS[material];
  const sign = puzzle.targetSide === 'right' ? 1 : -1;
  const out: PlacedBlock[] = [];
  for (let k = 0; k < 16 && out.length < 5; k++) {
    const rawX = puzzle.targetX - sign * (spec.width / 2) + sign * 0.02 + sign * k * spec.snapStep;
    const placed = resolveBlockPlacement(puzzle, [], BLOCK_IDS[material], material, rawX);
    if (placed && checkTargetReached(puzzle, [placed]) && !out.some((o) => o.x === placed.x)) {
      out.push(placed);
    }
  }
  return out;
}

function gridPositions(material: MaterialType, coarse: boolean): number[] {
  const step = Math.max(coarse ? 0.1 : 0.05, MATERIALS[material].snapStep);
  const xs: number[] = [];
  for (let x = -4.8; x <= 4.8001; x += step) xs.push(Number(x.toFixed(2)));
  return xs;
}

function subsetsOf(materials: MaterialType[]): MaterialType[][] {
  const out: MaterialType[][] = [];
  const walk = (start: number, acc: MaterialType[]): void => {
    if (acc.length > 0) out.push([...acc]);
    if (acc.length === 3) return;
    for (let i = start; i < materials.length; i++) walk(i + 1, [...acc, materials[i] as MaterialType]);
  };
  walk(0, []);
  return out.sort((a, b) => a.length - b.length);
}

/**
 * Deterministic counterweight search, independent of the shipped reference solution.
 * Only materials in the day's kit are used; fragile-span overloads are pruned.
 */
function searchSolution(puzzle: DailyPuzzle): { blocks: PlacedBlock[]; result: SimResult } | null {
  const kit = puzzle.inventory.map((i) => i.material);
  let bestFail: SimResult | null = null;
  for (const reachMaterial of REACH_ORDER.filter((m) => kit.includes(m))) {
    const reach = reachCandidates(puzzle, reachMaterial);
    if (reach.length === 0) continue;
    const counters = kit.filter((m) => m !== reachMaterial);
    for (const subset of subsetsOf(counters)) {
      const grids = subset.map((m) => gridPositions(m, subset.length >= 3));
      const scored: Array<{ blocks: PlacedBlock[]; cost: number }> = [];

      for (const anchor of reach) {
        const recurse = (idx: number, acc: PlacedBlock[]): void => {
          if (idx === subset.length) {
            const cost = Math.abs(staticMoment(puzzle, acc));
            if (cost <= 0.25) scored.push({ blocks: acc, cost });
            return;
          }
          const material = subset[idx] as MaterialType;
          let xs = grids[idx] ?? [];
          if (idx === subset.length - 1) {
            // Last block: solve the zero-moment position analytically, then probe its neighbours.
            const mass = MATERIALS[material].mass;
            const ideal = puzzle.pivotX - staticMoment(puzzle, acc) / mass;
            const snap = MATERIALS[material].snapStep;
            xs = [-3, -2, -1, 0, 1, 2, 3].map((k) => Number((ideal + k * snap).toFixed(3)));
          }
          for (const x of xs) {
            const placed = resolveBlockPlacement(puzzle, acc, BLOCK_IDS[material], material, x);
            if (!placed || placed.tier !== 0) continue;
            const next = [...acc, placed];
            if (getFragileOverload(puzzle, next).length > 0) continue;
            recurse(idx + 1, next);
          }
        };
        recurse(0, [anchor]);
      }

      scored.sort((a, b) => a.cost - b.cost);
      for (const cand of scored.slice(0, 40)) {
        const result = simulate(puzzle, cand.blocks);
        if (result.solved) return { blocks: cand.blocks, result };
        bestFail = result;
      }
    }
  }
  return bestFail ? { blocks: [], result: bestFail } : null;
}

/** The three Master Architect Par Ghosts must exist, obey the kit, and be solvable at 60Hz. */
function checkParGhosts(puzzle: DailyPuzzle): { ok: boolean; cell: string } {
  const ghosts = buildParGhosts(puzzle);
  if (ghosts.length !== PAR_BENCHMARKS.length) return { ok: false, cell: 'FAIL (missing par ghosts)' };
  const tilts: string[] = [];
  for (const g of ghosts) {
    const sim = simulate(puzzle, g.blocks);
    if (!sim.solved) return { ok: false, cell: `FAIL (${g.username}: ${sim.reason})` };
    tilts.push(g.tiltDeg.toFixed(2));
  }
  return { ok: true, cell: tilts.join('/') };
}

function modifierOf(puzzle: DailyPuzzle): string {
  return puzzle.modifierLabel ?? 'CLASSIC';
}

function kitOf(puzzle: DailyPuzzle): string {
  const kit = puzzle.inventory.map((i) => MATERIALS[i.material].shortLabel).join('+');
  const fragile = puzzle.fragileZone ? ` | FRAGILE<=${puzzle.fragileZone.maxMass}kg` : '';
  return kit + fragile;
}

function pad(value: string | number, width: number): string {
  return String(value).padEnd(width, ' ');
}

type RowResult = { row: string; ok: boolean; failure: string | null };

function verifyPuzzle(label: string, date: string, puzzle: DailyPuzzle): RowResult {
  const geometryError = checkGeometry(puzzle);
  let refCell = 'n/a';
  let searchCell = 'n/a';
  let parCell = 'n/a';
  let ok = false;
  let note = geometryError ?? '';

  if (!geometryError) {
    const ref = simulate(puzzle, puzzle.referenceSolution);
    refCell = ref.solved
      ? `${ref.finalTiltDeg.toFixed(2)}deg @${ref.solveTimeSec.toFixed(1)}s`
      : `FAIL (${ref.reason})`;

    const found = searchSolution(puzzle);
    if (found && found.result.solved) {
      searchCell = `${found.blocks.length}blk ${found.result.finalTiltDeg.toFixed(2)}deg @${found.result.solveTimeSec.toFixed(1)}s`;
    } else {
      searchCell = `FAIL (${found?.result.reason ?? 'no candidates'})`;
    }

    const par = checkParGhosts(puzzle);
    parCell = par.cell;
    ok = ref.solved && Boolean(found?.result.solved) && par.ok;
    if (!ok) {
      note = [
        ref.solved ? '' : `ref: ${ref.reason}`,
        found?.result.solved ? '' : `search: ${found?.result.reason ?? 'no candidates'}`,
        par.ok ? '' : `par: ${par.cell}`,
      ]
        .filter(Boolean)
        .join('; ');
    }
  }

  const row =
    pad(label, 6) +
    pad(date, 24) +
    pad(modifierOf(puzzle), 46) +
    pad(kitOf(puzzle), 30) +
    pad(geometryError ? 'BAD' : 'ok', 5) +
    pad(refCell, 20) +
    pad(searchCell, 24) +
    pad(parCell, 18) +
    (ok ? 'PASS' : 'FAIL');
  return { row, ok, failure: ok ? null : `${label} ${date}: ${note}` };
}

function main(): void {
  const { start, days } = parseArgs();
  const failures: string[] = [];
  let passCount = 0;
  let practicePass = 0;

  console.log(`CANTILEVER solvability stress test - ${days} days from ${start} (UTC)`);
  console.log(
    `Physics: 60Hz stepPhysics + stepBlockSlip | kit + fragile span enforced | tolerance +/-${BALANCE_TOLERANCE_DEG} deg | hold ${HOLD_REQUIRED_SECONDS}s\n`
  );
  const header =
    pad('DAY', 6) +
    pad('DATE', 24) +
    pad('MODIFIER', 46) +
    pad('KIT', 30) +
    pad('GEOM', 5) +
    pad('REF', 20) +
    pad('SEARCH', 24) +
    pad('PAR (B/S/G)', 18) +
    'RESULT';
  console.log(header);
  console.log('-'.repeat(header.length + 6));

  for (let i = 0; i < days; i++) {
    const dateKey = shiftKey(start, i);
    const puzzle = generateDailyPuzzle(dateKey);
    const res = verifyPuzzle(`#${puzzle.dayNumber}`, dateKey, puzzle);
    console.log(res.row);
    if (res.ok) passCount += 1;
    else if (res.failure) failures.push(res.failure);
  }

  console.log('\nLAB / RIGS practice showcase');
  console.log('-'.repeat(header.length + 6));
  for (let i = 0; i < PRACTICE_RIGS.length; i++) {
    const puzzle = generatePracticeRig(i);
    const res = verifyPuzzle(`P${i + 1}`, puzzle.title, puzzle);
    console.log(res.row);
    if (res.ok) practicePass += 1;
    else if (res.failure) failures.push(res.failure);
  }

  console.log(`\nRESULT: ${passCount}/${days} days pass`);
  console.log(`PRACTICE: ${practicePass}/${PRACTICE_RIGS.length} showcase rigs pass`);
  if (failures.length > 0) {
    console.log('FAILURES:');
    for (const f of failures) console.log(`  - ${f}`);
    process.exit(1);
  }
}

main();
