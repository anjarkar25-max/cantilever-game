import {
  GOLD_TOLERANCE_DEG,
  MATERIALS,
  type DailyPuzzle,
  type MaterialSpec,
  type MaterialType,
} from './physics';

/** Pure, read-only helpers for receipts, crowns and verdicts. They never touch physics. */

export type RunHazard = 'wind' | 'fragile' | 'ballast';

const RUN_HAZARDS: readonly RunHazard[] = ['wind', 'fragile', 'ballast'];

export function isRunHazard(value: unknown): value is RunHazard {
  return typeof value === 'string' && RUN_HAZARDS.some((h) => h === value);
}

export function getPuzzleHazards(
  puzzle: Pick<DailyPuzzle, 'wind' | 'fragileZone' | 'ballast'>
): RunHazard[] {
  const out: RunHazard[] = [];
  if (puzzle.wind) out.push('wind');
  if (puzzle.fragileZone) out.push('fragile');
  if (puzzle.ballast) out.push('ballast');
  return out;
}

/** Total mass (kg) of the placed blocks, rounded to 0.1 kg. Unknown materials count as 0. */
export function computeTotalMassKg(blocks: readonly { material: MaterialType }[] | null | undefined): number {
  if (!blocks) return 0;
  let total = 0;
  for (const b of blocks) {
    const spec: MaterialSpec | undefined = b ? MATERIALS[b.material] : undefined;
    if (spec) total += spec.mass;
  }
  return Math.round(total * 10) / 10;
}

type FeatherRankable = {
  totalMassKg?: number | undefined;
  blocks?: readonly { material: MaterialType }[] | undefined;
  blockCount?: number | undefined;
  tiltDeg: number;
};

/** Mass of an entry; older stored solves lack `totalMassKg`, so derive it from their blocks. */
export function getEntryMassKg(entry: FeatherRankable): number {
  if (typeof entry.totalMassKg === 'number' && Number.isFinite(entry.totalMassKg)) {
    return entry.totalMassKg;
  }
  return computeTotalMassKg(entry.blocks);
}

/** Negative when `a` outranks `b`: lowest mass, then fewest blocks, then tightest tilt. */
export function compareFeatherweight(a: FeatherRankable, b: FeatherRankable): number {
  const massDiff = getEntryMassKg(a) - getEntryMassKg(b);
  if (Math.abs(massDiff) > 1e-9) return massDiff;
  const countA = a.blockCount ?? a.blocks?.length ?? 0;
  const countB = b.blockCount ?? b.blocks?.length ?? 0;
  if (countA !== countB) return countA - countB;
  return a.tiltDeg - b.tiltDeg;
}

export function formatFeatherBadge(massKg: number): string {
  return `⚖️ ${massKg.toFixed(1)} kg FEATHERWEIGHT`;
}

export type VerdictInput = {
  tiltDeg: number;
  totalMassKg: number;
  blockCount: number;
  hazards?: readonly RunHazard[];
  isFeatherweight?: boolean;
  droppedBlocks?: number;
};

/** Deterministic one-line Sir Isaac Newton reaction to the exact run stats. */
export function getNewtonVerdict(input: VerdictInput): string {
  const tilt = Number.isFinite(input.tiltDeg) ? Math.abs(input.tiltDeg) : 0;
  const hazards = input.hazards ?? [];
  const has = (h: RunHazard): boolean => hazards.some((x) => x === h);
  const tiltText = tilt.toFixed(2);
  const massText = input.totalMassKg.toFixed(1);
  const ultra = tilt <= 0.02;
  const gold = tilt <= GOLD_TOLERANCE_DEG;
  const dropped = Math.max(0, Math.floor(input.droppedBlocks ?? 0));
  const flavour = Math.round(tilt * 100) % 2;

  if (ultra && has('wind')) {
    return `Balanced to ${tiltText}° against a crosswind. Even Galileo would tip his hat.`;
  }
  if (input.isFeatherweight) {
    return gold
      ? `${massText} kg and dead level — elegance is the highest form of mechanics.`
      : `${massText} kg on the beam — the lightest touch moves the heaviest world.`;
  }
  if (has('fragile') && dropped === 0) {
    return 'Not a single timber splintered. Brunel himself would approve.';
  }
  if (has('ballast') && gold) {
    return 'You tamed the rolling ballast. Even the spheres obey in the end.';
  }
  if (ultra) {
    return `${tiltText}° off level. I have measured planets with less precision.`;
  }
  if (dropped > 0) {
    return dropped === 1
      ? 'One block fell, and the beam held anyway. Even apples teach us something.'
      : `${dropped} blocks fell, yet the beam held. Gravity is a stern but fair examiner.`;
  }
  if (gold) return 'Dead level to the eye of the bubble. A fine day for natural philosophy.';
  return flavour === 0
    ? 'Equilibrium achieved. Gravity will wait until tomorrow.'
    : 'Every action has an equal and opposite reaction. Yours balanced nicely.';
}
