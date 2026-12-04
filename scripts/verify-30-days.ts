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
 *   4. independently searches for a solution (deterministic placement search) and replays it.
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
  getUtcDateKey,
  HOLD_REQUIRED_SECONDS,
  MATERIALS,
  type MaterialType,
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
  const rebuilt: PlacedBlock[] = [];
  for (const ref of puzzle.referenceSolution) {
    const placed = resolveBlockPlacement(puzzle, rebuilt, ref.blockId, ref.material, ref.x);
    if (!placed) return `reference block ${ref.blockId} not placeable`;
    rebuilt.push(placed);
  }
  return null;
}

/** Real 60Hz replay: physics + gravity-slip stepping exactly as the client loop runs them. */
function simulate(puzzle: DailyPuzzle, blocks: PlacedBlock[]): SimResult {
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

/** Candidate cedar placements that reach the target line, innermost legal first. */
function cedarReachCandidates(puzzle: DailyPuzzle): PlacedBlock[] {
  const spec = MATERIALS.cedar;
  const sign = puzzle.targetSide === 'right' ? 1 : -1;
  const out: PlacedBlock[] = [];
  for (let k = 0; k < 16 && out.length < 5; k++) {
    // Innermost reaching position first, then progressively further out (clears fixed piers).
    const rawX = puzzle.targetX - sign * (spec.width / 2) + sign * 0.02 + sign * k * spec.snapStep;
    const placed = resolveBlockPlacement(puzzle, [], BLOCK_IDS.cedar, 'cedar', rawX);
    if (placed && checkTargetReached(puzzle, [placed])) {
      if (!out.some((o) => o.x === placed.x)) out.push(placed);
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

const SUBSETS: MaterialType[][] = [
  ['brass'],
  ['lead'],
  ['brass', 'rubber'],
  ['lead', 'rubber'],
  ['brass', 'lead'],
  ['brass', 'lead', 'rubber'],
  ['brass', 'iron', 'rubber'],
  ['lead', 'iron', 'rubber'],
];

/** Deterministic counterweight search, independent of the shipped reference solution. */
function searchSolution(puzzle: DailyPuzzle): { blocks: PlacedBlock[]; result: SimResult } | null {
  const cedars = cedarReachCandidates(puzzle);
  let bestFail: SimResult | null = null;
  for (const subset of SUBSETS) {
    const grids = subset.map((m) => gridPositions(m, subset.length >= 3));
    const scored: Array<{ blocks: PlacedBlock[]; cost: number }> = [];

    for (const cedar of cedars) {
      const recurse = (idx: number, acc: PlacedBlock[]): void => {
        if (idx === subset.length) {
          const cost = Math.abs(staticMoment(puzzle, acc));
          if (cost <= 0.25) scored.push({ blocks: acc, cost });
          return;
        }
        const material = subset[idx] as MaterialType;
        for (const x of grids[idx] ?? []) {
          const placed = resolveBlockPlacement(puzzle, acc, BLOCK_IDS[material], material, x);
          if (!placed || placed.tier !== 0) continue;
          recurse(idx + 1, [...acc, placed]);
        }
      };
      recurse(0, [cedar]);
    }

    scored.sort((a, b) => a.cost - b.cost);
    for (const cand of scored.slice(0, 40)) {
      const result = simulate(puzzle, cand.blocks);
      if (result.solved) return { blocks: cand.blocks, result };
      bestFail = result;
    }
  }
  return bestFail ? { blocks: [], result: bestFail } : null;
}

function modifierOf(puzzle: DailyPuzzle): string {
  return puzzle.modifierLabel ?? 'CLASSIC';
}

function pad(value: string | number, width: number): string {
  return String(value).padEnd(width, ' ');
}

function main(): void {
  const { start, days } = parseArgs();
  const rows: string[] = [];
  const failures: string[] = [];
  let passCount = 0;

  console.log(`CANTILEVER solvability stress test - ${days} days from ${start} (UTC)`);
  console.log(`Physics: 60Hz stepPhysics + stepBlockSlip | tolerance +/-${BALANCE_TOLERANCE_DEG} deg | hold ${HOLD_REQUIRED_SECONDS}s\n`);
  const header =
    pad('DAY', 5) + pad('DATE', 12) + pad('MODIFIER', 24) + pad('GEOM', 6) + pad('REF', 22) + pad('SEARCH', 26) + 'RESULT';
  console.log(header);
  console.log('-'.repeat(header.length + 6));

  for (let i = 0; i < days; i++) {
    const dateKey = shiftKey(start, i);
    const puzzle = generateDailyPuzzle(dateKey);
    const geometryError = checkGeometry(puzzle);

    let refCell = 'n/a';
    let searchCell = 'n/a';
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
      ok = ref.solved || Boolean(found?.result.solved);
      if (!ok) note = `ref: ${ref.reason}; search: ${found?.result.reason ?? 'no candidates'}`;
    }

    if (ok) passCount += 1;
    else failures.push(`${dateKey} (#${puzzle.dayNumber}): ${note}`);

    rows.push(
      pad(`#${puzzle.dayNumber}`, 5) +
        pad(dateKey, 12) +
        pad(modifierOf(puzzle), 24) +
        pad(geometryError ? 'BAD' : 'ok', 6) +
        pad(refCell, 22) +
        pad(searchCell, 26) +
        (ok ? 'PASS' : 'FAIL')
    );
    console.log(rows[rows.length - 1]);
  }

  console.log(`\nRESULT: ${passCount}/${days} days pass`);
  if (failures.length > 0) {
    console.log('FAILURES:');
    for (const f of failures) console.log(`  - ${f}`);
    process.exit(1);
  }
}

main();
