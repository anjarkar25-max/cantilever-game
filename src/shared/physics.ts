export type MaterialType = 'cedar' | 'brass' | 'iron' | 'rubber' | 'lead';

export type MedalTier = 'gold' | 'silver' | 'bronze';

export interface MedalInfo {
  tier: MedalTier;
  label: string;
  shortLabel: string;
  accentVar: string;
  nextHint: string | null;
}

export interface MaterialSpec {
  id: MaterialType;
  name: string;
  shortLabel: string;
  mass: number;
  width: number;
  height: number;
  dampingBonus: number;
  snapStep: number;
  slipThresholdDeg: number;
  trait: string;
  fillLight: string;
  fillDark: string;
  strokeLight: string;
  strokeDark: string;
  textLight: string;
  textDark: string;
}

export const MATERIALS: Record<MaterialType, MaterialSpec> = {
  cedar: {
    id: 'cedar',
    name: 'Hollow Cedar',
    shortLabel: 'CDR',
    mass: 1.0,
    width: 1.8,
    height: 0.42,
    dampingBonus: 0,
    snapStep: 0.1,
    slipThresholdDeg: 19.0,
    trait: 'Bridge span',
    fillLight: '#D7A874',
    fillDark: '#A87845',
    strokeLight: '#7D5328',
    strokeDark: '#E5B988',
    textLight: '#3B2510',
    textDark: '#FFF5E8',
  },
  brass: {
    id: 'brass',
    name: 'Machined Brass',
    shortLabel: 'BRS',
    mass: 3.0,
    width: 0.9,
    height: 0.52,
    dampingBonus: 0,
    snapStep: 0.05,
    slipThresholdDeg: 18.0,
    trait: '0.05m micro-dial',
    fillLight: '#D4A53A',
    fillDark: '#B88924',
    strokeLight: '#6F5211',
    strokeDark: '#F0CA6E',
    textLight: '#2E2005',
    textDark: '#FFF8E2',
  },
  iron: {
    id: 'iron',
    name: 'Cast Iron',
    shortLabel: 'IRN',
    mass: 2.2,
    width: 1.1,
    height: 0.48,
    dampingBonus: 0.25,
    snapStep: 0.1,
    slipThresholdDeg: 999,
    trait: 'Mag-lock + stack',
    fillLight: '#5C6673',
    fillDark: '#4A5563',
    strokeLight: '#2C333B',
    strokeDark: '#A5B1C0',
    textLight: '#F7F9FB',
    textDark: '#F2F5F8',
  },
  rubber: {
    id: 'rubber',
    name: 'Rubber Damper',
    shortLabel: 'DMP',
    mass: 1.5,
    width: 1.0,
    height: 0.44,
    dampingBonus: 1.85,
    snapStep: 0.1,
    slipThresholdDeg: 999,
    trait: 'Brake + -72% wind',
    fillLight: '#C95A42',
    fillDark: '#B54B34',
    strokeLight: '#6E2719',
    strokeDark: '#F19681',
    textLight: '#FFF6F4',
    textDark: '#FFF6F4',
  },
  lead: {
    id: 'lead',
    name: 'Lead Core',
    shortLabel: 'LED',
    mass: 4.0,
    width: 0.72,
    height: 0.56,
    dampingBonus: 0,
    snapStep: 0.1,
    slipThresholdDeg: 18.0,
    trait: 'Ultra heavy',
    fillLight: '#343A42',
    fillDark: '#262C34',
    strokeLight: '#14171B',
    strokeDark: '#8A96A6',
    textLight: '#F4F6F8',
    textDark: '#E6ECF2',
  },
};

export interface FixedLoad {
  id: string;
  x: number;
  width: number;
  height: number;
  mass: number;
  label: string;
}

export interface NoBuildZone {
  id: string;
  startX: number;
  endX: number;
  label: string;
}

export interface WindConfig {
  direction: -1 | 1;
  peakTorque: number;
  periodSec: number;
}

export interface BallastConfig {
  railStartX: number;
  railEndX: number;
  mass: number;
  initialX: number;
}

export interface PuzzleBlock {
  id: string;
  material: MaterialType;
}

export interface PlacedBlock {
  blockId: string;
  material: MaterialType;
  x: number;
  tier: 0 | 1;
}

export type KitId = 'standard' | 'iron-cedar' | 'heavy-foundry';

export type KitSpec = {
  id: KitId;
  name: string;
  materials: MaterialType[];
  /** Short rule text shown in the dock and Newton's briefing. */
  rule: string;
};

export const KITS: Record<KitId, KitSpec> = {
  standard: {
    id: 'standard',
    name: 'STANDARD KIT',
    materials: ['cedar', 'brass', 'iron', 'rubber', 'lead'],
    rule: 'All five materials unlocked.',
  },
  'iron-cedar': {
    id: 'iron-cedar',
    name: 'IRON & CEDAR DAY',
    materials: ['cedar', 'brass', 'iron'],
    rule: 'No DMP damper, no LED lead. Stack on Cast Iron to lock the truss.',
  },
  'heavy-foundry': {
    id: 'heavy-foundry',
    name: 'HEAVY FOUNDRY DAY',
    materials: ['brass', 'iron', 'lead'],
    rule: 'Only BRS, IRN and LED. No cedar: counterweight leverage does the work.',
  },
};

export type FragileZone = { start: number; end: number; maxMass: number };

export interface DailyPuzzle {
  dateKey: string;
  dayNumber: number;
  title: string;
  beamHalfLength: number;
  beamMass: number;
  pivotX: number;
  targetSide: 'left' | 'right';
  targetX: number;
  fixedLoads: FixedLoad[];
  inventory: PuzzleBlock[];
  parBlocks: number;
  referenceSolution: PlacedBlock[];
  noBuildZones?: NoBuildZone[];
  wind?: WindConfig;
  ballast?: BallastConfig;
  kit?: KitId;
  fragileZone?: FragileZone;
  modifierLabel?: string;
}

export interface PhysicsState {
  angleDeg: number;
  angularVelDeg: number;
  netTorque: number;
  centerOfMassX: number;
  equilibriumSeconds: number;
  targetReached: boolean;
  isBalanced: boolean;
  isSolved: boolean;
  hitStop: boolean;
  simTime: number;
  windIntensity: number;
  currentWindTorque: number;
  windDamped: boolean;
  ballastX: number;
  ballastVel: number;
  hitBallastStop: boolean;
}

export interface SlipStepResult {
  nextPlaced: PlacedBlock[];
  slippedOut: Array<{ block: PlacedBlock; dir: -1 | 1 }>;
  warningIds: string[];
  brakedIds: string[];
  changed: boolean;
}

export const FIXED_DT = 1 / 60;
export const MAX_TILT_DEG = 21;
export const BALANCE_TOLERANCE_DEG = 1.5;
export const SILVER_TOLERANCE_DEG = 0.25;
export const GOLD_TOLERANCE_DEG = 0.05;
export const HOLD_REQUIRED_SECONDS = 2.5;
export const GRAVITY = 9.81;

const LAUNCH_EPOCH_UTC = Date.UTC(2026, 10, 19); // Nov 19, 2026 = Day #1

const RIG_TITLES = [
  'Offset Cantilever',
  'Overhang Truss',
  'Counter-Pier Span',
  'Asymmetric Beam',
  'Suspended Deck',
  'Fulcrum Drift',
  'Gantry Extension',
  'Cantilever Bridge',
  'Twin-Load Rig',
  'Balcony Anchor',
  'Drafting Span',
  'Tension Arm',
];

export function getMedalInfo(tiltDeg: number): MedalInfo {
  const abs = Math.abs(tiltDeg);
  if (abs <= GOLD_TOLERANCE_DEG) {
    return {
      tier: 'gold',
      label: 'GOLD · DEAD-LEVEL',
      shortLabel: 'GOLD',
      accentVar: 'var(--accent-gold)',
      nextHint: null,
    };
  }
  if (abs <= SILVER_TOLERANCE_DEG) {
    return {
      tier: 'silver',
      label: 'SILVER · PRECISION',
      shortLabel: 'SILVER',
      accentVar: 'var(--accent-emerald)',
      nextHint: 'Fine-tune within ±0.05° with Brass (0.05m) for GOLD',
    };
  }
  return {
    tier: 'bronze',
    label: 'CERTIFIED · BALANCED',
    shortLabel: 'CERTIFIED',
    accentVar: 'var(--accent-brass)',
    nextHint: 'Dial within ±0.25° for SILVER or ±0.05° for GOLD',
  };
}

function hashString(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function getUtcDateKey(offsetDays = 0): string {
  const now = new Date();
  const utc = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + offsetDays)
  );
  const y = utc.getUTCFullYear();
  const m = String(utc.getUTCMonth() + 1).padStart(2, '0');
  const d = String(utc.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function roundSnap(value: number, step = 0.1): number {
  return Number((Math.round(value / step) * step).toFixed(2));
}

function rangesOverlap(aCenter: number, aWidth: number, bCenter: number, bWidth: number): boolean {
  const pad = 0.04;
  return Math.abs(aCenter - bCenter) < (aWidth + bWidth) / 2 - pad;
}

export type RigRecipe = {
  kit: KitId;
  noBuild: boolean;
  wind: boolean;
  ballast: boolean;
  fragile: boolean;
};

/**
 * Deterministic rotation of modifiers and curated material kits.
 * Modifier cycle (unchanged since v0.0.21): d%4 = 1 classic, 2 crosswind + no-build,
 * 3 rolling ballast, 0 ballast + no-build. Kits and the Fragile Span rotate on a slower
 * per-lane cycle so the same "DMP + CDR" heuristic does not work every day.
 * Crosswind days always keep the full kit (a damper is the only way to hold them).
 * Days #01-#04 are the standard-kit intro days.
 */
export function getDailyRecipe(dayNumber: number): RigRecipe {
  const lane = dayNumber % 4;
  const base = {
    noBuild: lane === 0 || lane === 2,
    wind: lane === 2,
    ballast: lane === 3 || lane === 0,
  };
  const standard: RigRecipe = { ...base, kit: 'standard', fragile: false };

  if (lane === 1) {
    const k = Math.floor((dayNumber - 1) / 4) % 4;
    if (k === 1) return { ...standard, kit: 'iron-cedar' };
    if (k === 2) return { ...standard, kit: 'heavy-foundry' };
    if (k === 3) return { ...standard, fragile: true };
    return standard;
  }
  if (lane === 2) {
    const k = Math.floor((dayNumber - 2) / 4) % 3;
    return k === 2 ? { ...standard, fragile: true } : standard;
  }
  if (lane === 3) {
    const k = Math.floor((dayNumber - 3) / 4) % 3;
    if (k === 1) return { ...standard, fragile: true };
    if (k === 2) return { ...standard, kit: 'iron-cedar' };
    return standard;
  }
  const k = Math.floor(dayNumber / 4 - 1) % 3;
  if (k === 1) return { ...standard, kit: 'iron-cedar' };
  if (k === 2) return { ...standard, fragile: true };
  return standard;
}

const BLOCK_ID_BY_MATERIAL: Record<MaterialType, string> = {
  cedar: 'blk-1',
  brass: 'blk-2',
  iron: 'blk-3',
  rubber: 'blk-4',
  lead: 'blk-5',
};

const FRAGILE_MAX_MASS = 2.5;

function kitInventory(kit: KitId): PuzzleBlock[] {
  const allowed = KITS[kit].materials;
  return (Object.keys(BLOCK_ID_BY_MATERIAL) as MaterialType[])
    .filter((m) => allowed.includes(m))
    .map((material) => ({ id: BLOCK_ID_BY_MATERIAL[material], material }));
}

export function isMaterialInKit(puzzle: DailyPuzzle, material: MaterialType): boolean {
  return puzzle.inventory.some((item) => item.material === material);
}

export function getKitBadge(puzzle: DailyPuzzle): string | null {
  const parts: string[] = [];
  if (puzzle.kit && puzzle.kit !== 'standard') parts.push(KITS[puzzle.kit].name);
  if (puzzle.fragileZone) parts.push('FRAGILE SPAN');
  return parts.length > 0 ? parts.join(' + ') : null;
}

export function generateDailyPuzzle(dateKey: string): DailyPuzzle {
  const parts = dateKey.split('-').map((p) => Number(p));
  const year = parts[0] ?? 2026;
  const month = parts[1] ?? 11;
  const day = parts[2] ?? 19;
  const dayUtc = Date.UTC(year, month - 1, day);
  const dayNumber = Math.max(1, Math.floor((dayUtc - LAUNCH_EPOCH_UTC) / 86400000) + 1);
  const title = RIG_TITLES[(dayNumber - 1) % RIG_TITLES.length] ?? 'Offset Cantilever';
  return buildRig(dateKey, dateKey, dayNumber, title, getDailyRecipe(dayNumber));
}

/**
 * Builds one rig from a recipe. `seedKey` drives the RNG; the number and order of RNG draws is
 * identical for every kit so crosswind parameters never shift between recipes.
 */
export function buildRig(
  dateKey: string,
  seedKey: string,
  dayNumber: number,
  title: string,
  recipe: RigRecipe
): DailyPuzzle {
  const rng = mulberry32(hashString(`cantilever-v2:${seedKey}`));

  const beamHalfLength = 5.0;
  const beamMass = 2.0;

  const targetSide: 'left' | 'right' = rng() > 0.5 ? 'right' : 'left';
  const targetSign = targetSide === 'right' ? 1 : -1;

  // Keep fulcrum slightly offset to create a true overhanging arm
  const pivotX = roundSnap(targetSign * (-0.35 + rng() * 0.55), 0.1);
  const targetX = roundSnap(targetSign * (3.4 + rng() * 0.5), 0.1);

  const inventory = kitInventory(recipe.kit);

  // Calibrated reference solutions guarantee a ~0.00 deg Gold solve inside the day's kit.
  const r1 = rng();
  const r2 = rng();
  const reachCedarX = roundSnap(targetSign * (Math.abs(targetX) - 0.65), 0.1);
  let reachX = reachCedarX;
  let referenceSolution: PlacedBlock[];

  if (recipe.kit === 'iron-cedar') {
    // Magnetic truss: Cast Iron anchor with Machined Brass stacked on its ledge.
    const ironX = roundSnap(-targetSign * (1.9 + r1 * 0.4), 0.1);
    const brassX = roundSnap(ironX + (r2 - 0.5) * 0.4, 0.05);
    referenceSolution = [
      { blockId: 'blk-1', material: 'cedar', x: reachCedarX, tier: 0 },
      { blockId: 'blk-3', material: 'iron', x: ironX, tier: 0 },
      { blockId: 'blk-2', material: 'brass', x: brassX, tier: 1 },
    ];
  } else if (recipe.kit === 'heavy-foundry') {
    // No cedar: a brass block reaches the target and a lead + iron lever balances it.
    reachX = roundSnap(targetSign * (Math.abs(targetX) - 0.43), 0.05);
    referenceSolution = [
      { blockId: 'blk-2', material: 'brass', x: reachX, tier: 0 },
      {
        blockId: 'blk-5',
        material: 'lead',
        x: roundSnap(-targetSign * (2.7 + r1 * 0.7), 0.1),
        tier: 0,
      },
      {
        blockId: 'blk-3',
        material: 'iron',
        x: roundSnap(-targetSign * (1.0 + r2 * 0.5), 0.1),
        tier: 0,
      },
    ];
  } else if (recipe.fragile) {
    // Fragile counter-side: heavy mass must sit inside the safe inner span.
    referenceSolution = [
      { blockId: 'blk-1', material: 'cedar', x: reachCedarX, tier: 0 },
      {
        blockId: 'blk-2',
        material: 'brass',
        x: roundSnap(-targetSign * (2.0 + r1 * 0.35), 0.1),
        tier: 0,
      },
      {
        blockId: 'blk-4',
        material: 'rubber',
        x: roundSnap(-targetSign * (0.6 + r2 * 0.3), 0.1),
        tier: 0,
      },
    ];
  } else {
    referenceSolution = [
      { blockId: 'blk-1', material: 'cedar', x: reachCedarX, tier: 0 },
      {
        blockId: 'blk-2',
        material: 'brass',
        x: roundSnap(-targetSign * (2.6 + r1 * 0.7), 0.1),
        tier: 0,
      },
      {
        blockId: 'blk-4',
        material: 'rubber',
        x: roundSnap(-targetSign * (0.9 + r2 * 0.5), 0.1),
        tier: 0,
      },
    ];
  }

  // Solve exact fixed concrete pier mass on the target side so the unloaded rig tips hard toward the target
  const beamMoment = beamMass * (0 - pivotX);
  let refMoment = 0;
  for (const b of referenceSolution) {
    refMoment += MATERIALS[b.material].mass * (b.x - pivotX);
  }
  const deadMomentNeeded = -(beamMoment + refMoment);

  const deadWidth = 0.95;
  let deadX = roundSnap(targetSign * (Math.abs(reachX) - 1.55), 0.1);
  let deadLever = Math.max(0.85, Math.abs(deadX - pivotX));
  if (Math.abs(deadMomentNeeded) / deadLever < 1.5) {
    // Light counterweight set: slide the pier toward the fulcrum so it still weighs >= 1.5kg.
    const innerLever = Math.max(0.9, Math.abs(deadMomentNeeded) / 1.5);
    const innerX = roundSnap(pivotX + targetSign * innerLever, 0.1);
    if (Math.abs(innerX - pivotX) >= 0.85 && Math.abs(innerX) < Math.abs(deadX)) {
      deadX = innerX;
      deadLever = Math.abs(deadX - pivotX);
    }
  }
  const deadMass = Math.max(1.5, Number((Math.abs(deadMomentNeeded) / deadLever).toFixed(2)));

  const fixedLoads: FixedLoad[] = [
    {
      id: 'pier-1',
      x: deadX,
      width: deadWidth,
      height: 0.62,
      mass: deadMass,
      label: `${deadMass.toFixed(1)}kg`,
    },
  ];

  let noBuildZones: NoBuildZone[] | undefined;
  if (recipe.noBuild) {
    const edgeNear = roundSnap(targetSign * (Math.abs(reachX) + 0.22), 0.1);
    const edgeFar = targetSign * 4.95;
    noBuildZones = [
      {
        id: 'nb-1',
        startX: Math.min(edgeNear, edgeFar),
        endX: Math.max(edgeNear, edgeFar),
        label: 'NO-BUILD',
      },
    ];
  }

  let wind: WindConfig | undefined;
  if (recipe.wind) {
    wind = {
      direction: rng() > 0.5 ? 1 : -1,
      peakTorque: Number((13.0 + rng() * 3.5).toFixed(1)),
      periodSec: Number((4.8 + rng() * 1.1).toFixed(1)),
    };
  }

  let ballast: BallastConfig | undefined;
  if (recipe.ballast) {
    const railHalf = 1.65;
    const railStartX = roundSnap(Math.max(-4.3, pivotX - railHalf), 0.1);
    const railEndX = roundSnap(Math.min(4.3, pivotX + railHalf), 0.1);
    ballast = {
      railStartX,
      railEndX,
      mass: 1.35,
      initialX: roundSnap(pivotX + targetSign * 0.7, 0.1),
    };
  }

  let fragileZone: FragileZone | undefined;
  if (recipe.fragile) {
    const a = -targetSign * 2.5;
    const b = -targetSign * 4.95;
    fragileZone = { start: Math.min(a, b), end: Math.max(a, b), maxMass: FRAGILE_MAX_MASS };
  }

  const hasNoBuild = recipe.noBuild;
  const hasWind = recipe.wind;
  const hasBallast = recipe.ballast;
  const baseLabel =
    hasNoBuild && hasWind
      ? 'CROSSWIND + NO-BUILD'
      : hasBallast && hasNoBuild
        ? 'BALLAST + NO-BUILD'
        : hasBallast
          ? 'ROLLING BALLAST'
          : hasWind
            ? 'CROSSWIND GUSTS'
            : hasNoBuild
              ? 'NO-BUILD SPAN'
              : undefined;
  const labelParts = [
    baseLabel,
    recipe.kit !== 'standard' ? KITS[recipe.kit].name : undefined,
    recipe.fragile ? 'FRAGILE SPAN' : undefined,
  ].filter((p): p is string => Boolean(p));
  const modifierLabel = labelParts.length > 0 ? labelParts.join(' + ') : undefined;

  return {
    dateKey,
    dayNumber,
    title,
    beamHalfLength,
    beamMass,
    pivotX,
    targetSide,
    targetX,
    fixedLoads,
    inventory,
    parBlocks: 3,
    referenceSolution,
    kit: recipe.kit,
    ...(noBuildZones ? { noBuildZones } : {}),
    ...(wind ? { wind } : {}),
    ...(ballast ? { ballast } : {}),
    ...(fragileZone ? { fragileZone } : {}),
    ...(modifierLabel ? { modifierLabel } : {}),
  };
}

/* -------------------------------------------------------------------------- */
/*  Fragile Span                                                              */
/* -------------------------------------------------------------------------- */

export function isInFragileZone(puzzle: DailyPuzzle, block: PlacedBlock): boolean {
  const zone = puzzle.fragileZone;
  return Boolean(zone && block.x >= zone.start && block.x <= zone.end);
}

export function getFragileMass(puzzle: DailyPuzzle, placed: PlacedBlock[]): number {
  let total = 0;
  for (const b of placed) {
    if (isInFragileZone(puzzle, b)) total += MATERIALS[b.material].mass;
  }
  return Number(total.toFixed(3));
}

/** Blocks whose centers sit in the zone, heaviest dropped first until the span holds. */
export function getFragileOverload(puzzle: DailyPuzzle, placed: PlacedBlock[]): string[] {
  const zone = puzzle.fragileZone;
  if (!zone) return [];
  const inside = placed
    .map((block, idx) => ({ block, idx }))
    .filter(({ block }) => isInFragileZone(puzzle, block))
    .sort(
      (a, b) =>
        MATERIALS[b.block.material].mass - MATERIALS[a.block.material].mass || b.idx - a.idx
    );
  let load = inside.reduce((sum, e) => sum + MATERIALS[e.block.material].mass, 0);
  const dropped: string[] = [];
  for (const entry of inside) {
    if (load <= zone.maxMass + 1e-9) break;
    dropped.push(entry.block.blockId);
    load -= MATERIALS[entry.block.material].mass;
  }
  return dropped;
}

function tier1IsSupported(block: PlacedBlock, tier0: PlacedBlock[]): boolean {
  return tier0.some((base) => {
    const baseSpec = MATERIALS[base.material];
    const tol = base.material === 'iron' ? baseSpec.width * 0.72 : baseSpec.width * 0.56;
    return Math.abs(block.x - base.x) <= tol;
  });
}

/** Snaps overloading blocks off the beam; stacked blocks that lose their base fall too. */
export function resolveFragileSpan(
  puzzle: DailyPuzzle,
  placed: PlacedBlock[]
): { nextPlaced: PlacedBlock[]; dropped: PlacedBlock[] } {
  const overload = new Set(getFragileOverload(puzzle, placed));
  if (overload.size === 0) return { nextPlaced: placed, dropped: [] };
  const dropped = placed.filter((b) => overload.has(b.blockId));
  let kept = placed.filter((b) => !overload.has(b.blockId));
  const tier0 = kept.filter((b) => b.tier === 0);
  const orphaned = kept.filter((b) => b.tier === 1 && !tier1IsSupported(b, tier0));
  if (orphaned.length > 0) {
    const orphanIds = new Set(orphaned.map((b) => b.blockId));
    kept = kept.filter((b) => !orphanIds.has(b.blockId));
    dropped.push(...orphaned);
  }
  return { nextPlaced: kept, dropped };
}

export function resolveBlockPlacement(
  puzzle: DailyPuzzle,
  existingBlocks: PlacedBlock[],
  blockId: string,
  material: MaterialType,
  rawX: number,
  snapStepOverride?: number
): PlacedBlock | null {
  if (!isMaterialInKit(puzzle, material)) return null;
  const spec = MATERIALS[material];
  const minX = -puzzle.beamHalfLength + spec.width / 2;
  const maxX = puzzle.beamHalfLength - spec.width / 2;
  const x = roundSnap(Math.max(minX, Math.min(maxX, rawX)), snapStepOverride ?? spec.snapStep);

  for (const load of puzzle.fixedLoads) {
    if (rangesOverlap(x, spec.width, load.x, load.width)) {
      return null;
    }
  }

  const others = existingBlocks.filter((b) => b.blockId !== blockId);
  const overlapsTier0 = others.filter(
    (b) => b.tier === 0 && rangesOverlap(x, spec.width, b.x, MATERIALS[b.material].width)
  );

  if (overlapsTier0.length === 0) {
    // Center bolt footing cannot mount directly onto a No-Build Span (Cedar can still cantilever over it)
    const hitsNoBuild = (puzzle.noBuildZones ?? []).some((zone) => {
      const zoneCenter = (zone.startX + zone.endX) / 2;
      const zoneWidth = Math.abs(zone.endX - zone.startX);
      return rangesOverlap(x, 0.34, zoneCenter, zoneWidth);
    });
    if (hitsNoBuild) return null;

    return { blockId, material, x, tier: 0 };
  }

  // Cast Iron acts as an enhanced Magnetic Stack Anchor with a wider forgiving support ledge
  const supported = overlapsTier0.some((b) => {
    const baseSpec = MATERIALS[b.material];
    const tolerance = b.material === 'iron' ? baseSpec.width * 0.68 : baseSpec.width * 0.5;
    return Math.abs(x - b.x) <= tolerance;
  });

  if (!supported) return null;

  const overlapsTier1 = others.some(
    (b) => b.tier === 1 && rangesOverlap(x, spec.width, b.x, MATERIALS[b.material].width)
  );

  if (overlapsTier1) return null;

  return { blockId, material, x, tier: 1 };
}

export function checkTargetReached(puzzle: DailyPuzzle, placed: PlacedBlock[]): boolean {
  for (const block of placed) {
    const halfW = MATERIALS[block.material].width / 2;
    if (puzzle.targetSide === 'right' && block.x + halfW >= puzzle.targetX - 0.02) {
      return true;
    }
    if (puzzle.targetSide === 'left' && block.x - halfW <= puzzle.targetX + 0.02) {
      return true;
    }
  }
  return false;
}

export function getMaxOverhang(puzzle: DailyPuzzle, placed: PlacedBlock[]): number {
  let best = 0;
  for (const block of placed) {
    const halfW = MATERIALS[block.material].width / 2;
    const reach =
      puzzle.targetSide === 'right' ? block.x + halfW : -(block.x - halfW);
    if (reach > best) best = reach;
  }
  return Number(best.toFixed(2));
}

export function createInitialPhysicsState(puzzle: DailyPuzzle): PhysicsState {
  const initialBallastX = puzzle.ballast ? puzzle.ballast.initialX : puzzle.pivotX;
  const initial = stepPhysics(
    puzzle,
    [],
    {
      angleDeg: 0,
      angularVelDeg: 0,
      netTorque: 0,
      centerOfMassX: 0,
      equilibriumSeconds: 0,
      targetReached: false,
      isBalanced: false,
      isSolved: false,
      hitStop: false,
      simTime: 0,
      windIntensity: 0,
      currentWindTorque: 0,
      windDamped: false,
      ballastX: initialBallastX,
      ballastVel: 0,
      hitBallastStop: false,
    },
    FIXED_DT
  );
  return {
    ...initial,
    angleDeg: initial.netTorque >= 0 ? 4 : -4,
    angularVelDeg: 0,
    equilibriumSeconds: 0,
    isSolved: false,
    hitStop: false,
    simTime: 0,
    ballastX: initialBallastX,
    ballastVel: 0,
    hitBallastStop: false,
  };
}

const RESTORING_STIFFNESS = 105; // Calibrated low-CG fulcrum restoring torque (N·m/rad)

export function stepPhysics(
  puzzle: DailyPuzzle,
  placed: PlacedBlock[],
  prev: PhysicsState,
  dt: number = FIXED_DT
): PhysicsState {
  const nextSimTime = prev.simTime + dt;
  const rad = (prev.angleDeg * Math.PI) / 180;
  const cosT = Math.cos(rad);
  const sinT = Math.sin(rad);

  const beamDx = 0 - puzzle.pivotX;
  const beamLength = puzzle.beamHalfLength * 2;
  let totalMass = puzzle.beamMass;
  let weightedX = puzzle.beamMass * 0;
  let netMoment = puzzle.beamMass * (beamDx * cosT);
  let inertia =
    (1 / 12) * puzzle.beamMass * beamLength * beamLength + puzzle.beamMass * beamDx * beamDx;

  for (const load of puzzle.fixedLoads) {
    const dx = load.x - puzzle.pivotX;
    const y = 0.22;
    totalMass += load.mass;
    weightedX += load.mass * load.x;
    netMoment += load.mass * (dx * cosT);
    inertia += load.mass * (dx * dx + y * y);
  }

  let extraDamping = 0;
  let hasDamper = false;
  for (const block of placed) {
    const spec = MATERIALS[block.material];
    const dx = block.x - puzzle.pivotX;
    const y = block.tier === 0 ? 0.2 : 0.62;
    totalMass += spec.mass;
    weightedX += spec.mass * block.x;
    netMoment += spec.mass * (dx * cosT);
    inertia += spec.mass * (dx * dx + y * y);
    extraDamping += spec.dampingBonus;
    if (block.material === 'rubber') hasDamper = true;
  }

  // Rolling Steel Ballast along recessed concave steel dish rail centered on fulcrum
  let nextBallastX = prev.ballastX;
  let nextBallastVel = prev.ballastVel;
  let hitBallastStop = false;

  if (puzzle.ballast) {
    const railCenter = puzzle.pivotX;
    const dishStiffness = 2.4;
    const rollDamping = hasDamper ? 3.2 : 0.95;
    const gravityPush = GRAVITY * sinT * 0.72;
    const ballastAccel =
      gravityPush - dishStiffness * (prev.ballastX - railCenter) - rollDamping * prev.ballastVel;

    nextBallastVel = prev.ballastVel + ballastAccel * dt;
    nextBallastX = prev.ballastX + nextBallastVel * dt;

    if (nextBallastX < puzzle.ballast.railStartX) {
      nextBallastX = puzzle.ballast.railStartX;
      if (nextBallastVel < -0.55) hitBallastStop = true;
      nextBallastVel = -nextBallastVel * 0.36;
    } else if (nextBallastX > puzzle.ballast.railEndX) {
      nextBallastX = puzzle.ballast.railEndX;
      if (nextBallastVel > 0.55) hitBallastStop = true;
      nextBallastVel = -nextBallastVel * 0.36;
    }

    const bDx = nextBallastX - puzzle.pivotX;
    totalMass += puzzle.ballast.mass;
    weightedX += puzzle.ballast.mass * nextBallastX;
    netMoment += puzzle.ballast.mass * (bDx * cosT);
    inertia += puzzle.ballast.mass * (bDx * bDx + 0.08);
  }

  // Deterministic Crosswind Gust modifier (Rubber Damper absorbs 72% of gust force)
  let windIntensity = 0;
  let currentWindTorque = 0;
  if (puzzle.wind) {
    const phase = (nextSimTime % puzzle.wind.periodSec) / puzzle.wind.periodSec;
    if (phase > 0.14 && phase < 0.64) {
      windIntensity = Math.sin(((phase - 0.14) / 0.5) * Math.PI);
    }
    const windFactor = prev.isSolved ? 0.12 : hasDamper ? 0.28 : 1.0;
    currentWindTorque =
      puzzle.wind.direction * puzzle.wind.peakTorque * windIntensity * windFactor;
  }

  const netTorque = netMoment * GRAVITY + currentWindTorque - RESTORING_STIFFNESS * sinT;
  const angularVelRad = (prev.angularVelDeg * Math.PI) / 180;

  const dampingCoeff = 42 + extraDamping * 56;
  const angularAccelRad = (netTorque - dampingCoeff * angularVelRad) / Math.max(12, inertia);

  let nextVelRad = angularVelRad + angularAccelRad * dt;
  let nextAngleDeg = prev.angleDeg + ((nextVelRad * 180) / Math.PI) * dt;
  let hitStop = false;

  if (nextAngleDeg > MAX_TILT_DEG) {
    nextAngleDeg = MAX_TILT_DEG;
    if (nextVelRad > 0.18) hitStop = true;
    nextVelRad = -nextVelRad * 0.22;
  } else if (nextAngleDeg < -MAX_TILT_DEG) {
    nextAngleDeg = -MAX_TILT_DEG;
    if (nextVelRad < -0.18) hitStop = true;
    nextVelRad = -nextVelRad * 0.22;
  }

  const nextVelDeg = (nextVelRad * 180) / Math.PI;
  const targetReached = checkTargetReached(puzzle, placed);
  const ballastSettled = !puzzle.ballast || Math.abs(nextBallastVel) <= 0.55;
  const isBalanced =
    placed.length > 0 &&
    Math.abs(nextAngleDeg) <= BALANCE_TOLERANCE_DEG &&
    Math.abs(nextVelDeg) <= 4.5 &&
    ballastSettled &&
    targetReached;

  let equilibriumSeconds = prev.equilibriumSeconds;
  if (prev.isSolved) {
    equilibriumSeconds = HOLD_REQUIRED_SECONDS;
  } else if (isBalanced) {
    equilibriumSeconds = Math.min(HOLD_REQUIRED_SECONDS, equilibriumSeconds + dt);
  } else {
    equilibriumSeconds = Math.max(0, equilibriumSeconds - dt * 2.5);
  }

  const isSolved = prev.isSolved || equilibriumSeconds >= HOLD_REQUIRED_SECONDS;

  return {
    angleDeg: nextAngleDeg,
    angularVelDeg: nextVelDeg,
    netTorque,
    centerOfMassX: weightedX / Math.max(0.1, totalMass),
    equilibriumSeconds,
    targetReached,
    isBalanced,
    isSolved,
    hitStop,
    simTime: nextSimTime,
    windIntensity,
    currentWindTorque,
    windDamped: Boolean((puzzle.wind || puzzle.ballast) && hasDamper),
    ballastX: nextBallastX,
    ballastVel: nextBallastVel,
    hitBallastStop,
  };
}

/**
 * Gravity Sliding & Tumbling Physics (Playtest-tuned for fair rescue windows):
 * - Pauses slip timers whenever the player is actively dragging a block.
 * - Gives a generous 2.2s grace window (3.2s for first block) + 0.95s SLIP! shudder warning.
 * - Rubber Dampers & Cast Iron act as physical downhill chocks / magnetic locks.
 */
export function stepBlockSlip(
  puzzle: DailyPuzzle,
  placed: PlacedBlock[],
  angleDeg: number,
  dt: number,
  slipTimers: Record<string, number>,
  placedTimestamps: Record<string, number>,
  nowMs: number,
  draggingBlockId: string | null
): SlipStepResult {
  const absAngle = Math.abs(angleDeg);

  // Never punish a player mid-drag; freeze slip countdown while holding a block
  if (draggingBlockId !== null) {
    return { nextPlaced: placed, slippedOut: [], warningIds: [], brakedIds: [], changed: false };
  }

  if (placed.length === 0 || absAngle < 17.5) {
    for (const key of Object.keys(slipTimers)) {
      const val = slipTimers[key] ?? 0;
      if (val > 0) slipTimers[key] = Math.max(0, val - dt * 2.5);
    }
    return { nextPlaced: placed, slippedOut: [], warningIds: [], brakedIds: [], changed: false };
  }

  const dir: -1 | 1 = angleDeg > 0 ? 1 : -1;
  const graceMs = placed.length === 1 ? 3200 : 2200;
  const warnDurationSec = 0.95;
  const tier0 = placed.filter((b) => b.tier === 0);
  const tier1 = placed.filter((b) => b.tier === 1);

  const sortedTier0 = [...tier0].sort((a, b) => (dir > 0 ? b.x - a.x : a.x - b.x));
  const nextTier0: PlacedBlock[] = [];
  const slippedOut: Array<{ block: PlacedBlock; dir: -1 | 1 }> = [];
  const warningIds: string[] = [];
  const brakedIds: string[] = [];
  let changed = false;

  for (const block of sortedTier0) {
    const spec = MATERIALS[block.material];
    if (spec.slipThresholdDeg > 90 || absAngle < spec.slipThresholdDeg) {
      slipTimers[block.blockId] = Math.max(0, (slipTimers[block.blockId] ?? 0) - dt * 2);
      nextTier0.push(block);
      continue;
    }

    const age = nowMs - (placedTimestamps[block.blockId] ?? 0);
    if (age < graceMs) {
      if (age > graceMs - 850) {
        warningIds.push(block.blockId);
      }
      nextTier0.push(block);
      continue;
    }

    const nextTimer = (slipTimers[block.blockId] ?? 0) + dt;
    slipTimers[block.blockId] = nextTimer;

    if (nextTimer < warnDurationSec) {
      warningIds.push(block.blockId);
      nextTier0.push(block);
      continue;
    }

    // Active sliding (rescuable pace)
    const speed = 1.15 + (absAngle - spec.slipThresholdDeg) * 0.28;
    let candidateX = block.x + dir * speed * dt;
    let blockedByChock = false;

    for (const load of puzzle.fixedLoads) {
      if ((load.x - block.x) * dir > 0) {
        const stopX = load.x - dir * ((spec.width + load.width) / 2 + 0.02);
        if ((candidateX - stopX) * dir > 0) {
          candidateX = stopX;
          blockedByChock = true;
        }
      }
    }

    for (const other of nextTier0) {
      const otherSpec = MATERIALS[other.material];
      if ((other.x - block.x) * dir > 0) {
        const stopX = other.x - dir * ((spec.width + otherSpec.width) / 2 + 0.02);
        if ((candidateX - stopX) * dir > 0) {
          candidateX = stopX;
          if (other.material === 'rubber' || other.material === 'iron') {
            blockedByChock = true;
          }
        }
      }
    }

    if (blockedByChock) {
      brakedIds.push(block.blockId);
    } else {
      warningIds.push(block.blockId);
    }

    if (candidateX < -puzzle.beamHalfLength - 0.05 || candidateX > puzzle.beamHalfLength + 0.05) {
      slippedOut.push({ block, dir });
      delete slipTimers[block.blockId];
      changed = true;
      continue;
    }

    const roundedX = Number(candidateX.toFixed(3));
    if (Math.abs(roundedX - block.x) > 0.0005) {
      changed = true;
    }
    nextTier0.push({ ...block, x: roundedX });
  }

  const nextTier1: PlacedBlock[] = [];
  for (const block of tier1) {
    const spec = MATERIALS[block.material];
    const support = nextTier0.find((base) => {
      const baseSpec = MATERIALS[base.material];
      const tol = base.material === 'iron' ? baseSpec.width * 0.72 : baseSpec.width * 0.56;
      return Math.abs(block.x - base.x) <= tol;
    });

    if (!support) {
      slippedOut.push({ block, dir });
      delete slipTimers[block.blockId];
      changed = true;
      continue;
    }

    if (support.material === 'iron' || spec.slipThresholdDeg > 90 || absAngle < spec.slipThresholdDeg) {
      nextTier1.push(block);
      continue;
    }

    const age = nowMs - (placedTimestamps[block.blockId] ?? 0);
    if (age < graceMs) {
      if (age > graceMs - 850) warningIds.push(block.blockId);
      nextTier1.push(block);
      continue;
    }

    const nextTimer = (slipTimers[block.blockId] ?? 0) + dt;
    slipTimers[block.blockId] = nextTimer;
    if (nextTimer < warnDurationSec) {
      warningIds.push(block.blockId);
      nextTier1.push(block);
      continue;
    }

    const speed = 1.3 + (absAngle - spec.slipThresholdDeg) * 0.3;
    const candidateX = Number((block.x + dir * speed * dt).toFixed(3));
    const stillSupported = nextTier0.some((base) => {
      const baseSpec = MATERIALS[base.material];
      return Math.abs(candidateX - base.x) <= baseSpec.width * 0.56;
    });

    if (!stillSupported || Math.abs(candidateX) > puzzle.beamHalfLength) {
      slippedOut.push({ block, dir });
      delete slipTimers[block.blockId];
      changed = true;
      continue;
    }

    warningIds.push(block.blockId);
    changed = true;
    nextTier1.push({ ...block, x: candidateX });
  }

  return {
    nextPlaced: [...nextTier0, ...nextTier1],
    slippedOut,
    warningIds,
    brakedIds,
    changed,
  };
}

/* -------------------------------------------------------------------------- */
/*  Master Architect Par Ghosts                                               */
/* -------------------------------------------------------------------------- */

export type ParTier = 'bronze' | 'silver' | 'gold';

export type ParGhost = {
  username: string;
  blocks: PlacedBlock[];
  tiltDeg: number;
  blockCount: number;
  overhang: number;
  elapsedSec: number;
  score: number;
  isSeeded: true;
  isPar: true;
  parTier: ParTier;
  parLabel: string;
  parNominalDeg: number;
};

export const PAR_BENCHMARKS: Array<{
  username: string;
  tier: ParTier;
  label: string;
  nominalDeg: number;
  elapsedSec: number;
}> = [
  { username: 'GALILEO', tier: 'bronze', label: 'BRONZE PAR', nominalDeg: 0.85, elapsedSec: 74 },
  { username: 'BRUNEL', tier: 'silver', label: 'SILVER PAR', nominalDeg: 0.22, elapsedSec: 48 },
  { username: 'NEWTON', tier: 'gold', label: 'GOLD PAR', nominalDeg: 0.04, elapsedSec: 31 },
];

/** Calm-air 60Hz settle (no gusts) used for benchmark tilts; deterministic. */
export function simulateSettledTilt(
  puzzle: DailyPuzzle,
  placed: PlacedBlock[],
  steps = 300
): number {
  if (placed.length === 0) return MAX_TILT_DEG;
  const { wind: _ignoredWind, ...calm } = puzzle;
  let state = createInitialPhysicsState(calm);
  for (let i = 0; i < steps; i++) state = stepPhysics(calm, placed, state, FIXED_DT);
  return Number(Math.abs(state.angleDeg).toFixed(2));
}

function rebuildWithShifts(
  puzzle: DailyPuzzle,
  base: PlacedBlock[],
  shifts: number[]
): PlacedBlock[] | null {
  const out: PlacedBlock[] = [];
  for (let i = 0; i < base.length; i++) {
    const b = base[i];
    if (!b) return null;
    const placed = resolveBlockPlacement(
      puzzle,
      out,
      b.blockId,
      b.material,
      b.x + (shifts[i] ?? 0) * 0.05,
      0.05
    );
    if (!placed || placed.tier !== b.tier) return null;
    out.push(placed);
  }
  return out;
}

/**
 * Three permanent benchmark rigs computed from the day's own reference geometry: the
 * reference is dialed with 0.05-unit vernier shifts until its real 60Hz settled tilt lands
 * nearest each par target. They exist on every rig, including the first player on a new sub.
 */
export function buildParGhosts(puzzle: DailyPuzzle): ParGhost[] {
  const base = rebuildWithShifts(
    puzzle,
    puzzle.referenceSolution,
    puzzle.referenceSolution.map(() => 0)
  );
  if (!base) return [];
  const n = base.length;

  type Candidate = { blocks: PlacedBlock[]; tilt: number; effort: number; sig: string };
  const candidates: Candidate[] = [];
  const seen = new Set<string>();
  const consider = (shifts: number[]): void => {
    const blocks = rebuildWithShifts(puzzle, base, shifts);
    if (!blocks) return;
    const sig = blocks.map((b) => `${b.blockId}:${b.x}:${b.tier}`).join('|');
    if (seen.has(sig)) return;
    seen.add(sig);
    if (!checkTargetReached(puzzle, blocks) || getFragileOverload(puzzle, blocks).length > 0) {
      return;
    }
    candidates.push({
      blocks,
      tilt: simulateSettledTilt(puzzle, blocks),
      effort: shifts.reduce((s, k) => s + Math.abs(k), 0),
      sig,
    });
  };

  consider(new Array<number>(n).fill(0));
  for (let i = 0; i < n; i++) {
    for (let k = -8; k <= 8; k++) {
      if (k === 0) continue;
      const shifts = new Array<number>(n).fill(0);
      shifts[i] = k;
      consider(shifts);
    }
    for (let j = i + 1; j < n; j++) {
      for (let ki = -4; ki <= 4; ki++) {
        for (let kj = -4; kj <= 4; kj++) {
          if (ki === 0 || kj === 0) continue;
          const shifts = new Array<number>(n).fill(0);
          shifts[i] = ki;
          shifts[j] = kj;
          consider(shifts);
        }
      }
      for (let l = j + 1; l < n; l++) {
        for (let ki = -3; ki <= 3; ki++) {
          for (let kj = -3; kj <= 3; kj++) {
            for (let kl = -3; kl <= 3; kl++) {
              if (ki === 0 || kj === 0 || kl === 0) continue;
              const shifts = new Array<number>(n).fill(0);
              shifts[i] = ki;
              shifts[j] = kj;
              shifts[l] = kl;
              consider(shifts);
            }
          }
        }
      }
    }
  }

  const used = new Set<string>();
  const picked = new Map<ParTier, Candidate>();
  for (const bench of [...PAR_BENCHMARKS].reverse()) {
    let best: Candidate | null = null;
    for (const c of candidates) {
      if (used.has(c.sig)) continue;
      if (
        !best ||
        Math.abs(c.tilt - bench.nominalDeg) < Math.abs(best.tilt - bench.nominalDeg) - 1e-9 ||
        (Math.abs(Math.abs(c.tilt - bench.nominalDeg) - Math.abs(best.tilt - bench.nominalDeg)) <=
          1e-9 &&
          c.effort < best.effort)
      ) {
        best = c;
      }
    }
    if (best) {
      used.add(best.sig);
      picked.set(bench.tier, best);
    }
  }

  const ghosts: ParGhost[] = [];
  for (const bench of PAR_BENCHMARKS) {
    const c = picked.get(bench.tier);
    if (!c) continue;
    const overhang = getMaxOverhang(puzzle, c.blocks);
    const score = Math.max(
      10,
      Math.max(0, 1000 - Math.round(c.tilt * 500)) +
        Math.max(0, (5 - c.blocks.length) * 85) +
        Math.round(overhang * 25)
    );
    ghosts.push({
      username: bench.username,
      blocks: c.blocks,
      tiltDeg: c.tilt,
      blockCount: c.blocks.length,
      overhang,
      elapsedSec: bench.elapsedSec,
      score,
      isSeeded: true,
      isPar: true,
      parTier: bench.tier,
      parLabel: bench.label,
      parNominalDeg: bench.nominalDeg,
    });
  }
  return ghosts;
}

/* -------------------------------------------------------------------------- */
/*  Practice showcase rigs (LAB / RIGS)                                       */
/* -------------------------------------------------------------------------- */

export type PracticeRigMeta = {
  id: string;
  title: string;
  blurb: string;
  recipe: RigRecipe;
};

const NO_MODS = { noBuild: false, wind: false, ballast: false, fragile: false };

export const PRACTICE_RIGS: PracticeRigMeta[] = [
  {
    id: 'rolling-ballast',
    title: 'Rolling Ballast',
    blurb: 'A steel sphere rolls on a rail under the beam. Damp it with DMP or time your counterweight.',
    recipe: { ...NO_MODS, kit: 'standard', ballast: true },
  },
  {
    id: 'crosswind-gusts',
    title: 'Crosswind Gusts',
    blurb: 'Periodic gusts push the beam. A Rubber Damper absorbs 72% of the force.',
    recipe: { ...NO_MODS, kit: 'standard', wind: true },
  },
  {
    id: 'fragile-span',
    title: 'Fragile Span',
    blurb: 'Timber segment, MAX 2.5kg. Overload it and the blocks snap off.',
    recipe: { ...NO_MODS, kit: 'standard', fragile: true },
  },
  {
    id: 'no-damper-iron-truss',
    title: 'No-Damper Iron Truss',
    blurb: 'CDR, BRS and IRN only. Stack on Cast Iron to lock the truss.',
    recipe: { ...NO_MODS, kit: 'iron-cedar' },
  },
  {
    id: 'exclusion-zone',
    title: 'Exclusion Zone',
    blurb: 'No footings on the hatched span. Cantilever Hollow Cedar across the void.',
    recipe: { ...NO_MODS, kit: 'standard', noBuild: true },
  },
];

export function generatePracticeRig(index: number): DailyPuzzle {
  const meta = PRACTICE_RIGS[Math.max(0, Math.min(PRACTICE_RIGS.length - 1, index))];
  if (!meta) throw new Error('No practice rigs configured');
  return buildRig(`practice-${meta.id}`, `practice:${meta.id}`, 0, meta.title, meta.recipe);
}

/* -------------------------------------------------------------------------- */
/*  Ballistic spin-tumble for blocks leaving the beam                         */
/* -------------------------------------------------------------------------- */

export type TumbleGeometry = {
  pivotScreenX: number;
  pivotScreenY: number;
  pxPerM: number;
  beamThicknessPx: number;
};

export type TumbleBody = {
  id: string;
  material: MaterialType;
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** Degrees. */
  rot: number;
  /** Radians per second. */
  omega: number;
  /** Direction of the tipping edge (-1 left, 1 right). */
  dir: -1 | 1;
  age: number;
  alpha: number;
};

const TIP_PHASE_SEC = 0.2;
const TUMBLE_FADE_SEC = 0.28;
const TUMBLE_MAX_AGE_SEC = 7;

/**
 * Spawns a tumbling body from a placed block. Velocity = beam tangential velocity at the
 * block + slide speed along the beam; spin starts from the beam's angular velocity and the
 * edge-tip torque adds on in `stepTumbleBody`.
 */
export function spawnTumbleBody(args: {
  id: string;
  block: PlacedBlock;
  pivotX: number;
  angleDeg: number;
  angularVelDeg: number;
  dir: -1 | 1;
  slideSpeedMps: number;
  geometry: TumbleGeometry;
}): TumbleBody {
  const { block, geometry: g, dir } = args;
  const spec = MATERIALS[block.material];
  const rad = (args.angleDeg * Math.PI) / 180;
  const cosT = Math.cos(rad);
  const sinT = Math.sin(rad);
  const localX = (block.x - args.pivotX) * g.pxPerM;
  const localY =
    -g.beamThicknessPx / 2 - (spec.height * g.pxPerM) / 2 - (block.tier === 1 ? 0.48 * g.pxPerM : 0);
  const rx = localX * cosT - localY * sinT;
  const ry = localX * sinT + localY * cosT;
  const beamOmega = (args.angularVelDeg * Math.PI) / 180;
  const slidePx = args.slideSpeedMps * g.pxPerM;
  return {
    id: args.id,
    material: block.material,
    x: g.pivotScreenX + rx,
    y: g.pivotScreenY + ry,
    // v = omega x r (screen y points down, positive angle is clockwise)
    vx: -beamOmega * ry + dir * slidePx * cosT,
    vy: beamOmega * rx + dir * slidePx * sinT,
    rot: args.angleDeg,
    omega: beamOmega,
    dir,
    age: 0,
    alpha: 1,
  };
}

/** One fixed 60Hz step. Returns null when the body has faded out. */
export function stepTumbleBody(
  body: TumbleBody,
  dt: number,
  pxPerM: number,
  viewW: number,
  viewH: number
): TumbleBody | null {
  const spec = MATERIALS[body.material];
  const age = body.age + dt;
  if (age > TUMBLE_MAX_AGE_SEC) return null;

  let omega = body.omega;
  if (age <= TIP_PHASE_SEC) {
    // Overhanging mass levers the block over the edge; heavier blocks tip with less spin.
    omega += body.dir * (16 / (0.7 + spec.mass * 0.45)) * dt;
  }
  const vy = body.vy + GRAVITY * pxPerM * dt;
  const x = body.x + body.vx * dt;
  const y = body.y + vy * dt;
  const rot = body.rot + ((omega * 180) / Math.PI) * dt;

  const clearOfViewport = y - spec.height * pxPerM > viewH + 24 || Math.abs(x - viewW / 2) > viewW;
  const alpha = clearOfViewport ? body.alpha - dt / TUMBLE_FADE_SEC : body.alpha;
  if (alpha <= 0) return null;

  return { ...body, x, y, vy, rot, omega, age, alpha };
}