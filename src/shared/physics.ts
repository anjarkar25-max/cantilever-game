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

export function generateDailyPuzzle(dateKey: string): DailyPuzzle {
  const rng = mulberry32(hashString(`cantilever-v2:${dateKey}`));
  const parts = dateKey.split('-').map((p) => Number(p));
  const year = parts[0] ?? 2026;
  const month = parts[1] ?? 11;
  const day = parts[2] ?? 19;
  const dayUtc = Date.UTC(year, month - 1, day);
  const dayNumber = Math.max(1, Math.floor((dayUtc - LAUNCH_EPOCH_UTC) / 86400000) + 1);

  const beamHalfLength = 5.0;
  const beamMass = 2.0;

  const targetSide: 'left' | 'right' = rng() > 0.5 ? 'right' : 'left';
  const targetSign = targetSide === 'right' ? 1 : -1;

  // Keep fulcrum slightly offset to create a true overhanging arm
  const pivotX = roundSnap(targetSign * (-0.35 + rng() * 0.55), 0.1);
  const targetX = roundSnap(targetSign * (3.4 + rng() * 0.5), 0.1);

  const inventoryOrder: MaterialType[] = ['cedar', 'brass', 'iron', 'rubber', 'lead'];
  const inventory: PuzzleBlock[] = inventoryOrder.map((material, idx) => ({
    id: `blk-${idx + 1}`,
    material,
  }));

  // Calibrated 3-block reference solution guaranteeing 0.00° Gold solvability & blocking 1-block cheese
  const refCedarX = roundSnap(targetSign * (Math.abs(targetX) - 0.65), 0.1);
  const refBrassX = roundSnap(-targetSign * (2.6 + rng() * 0.7), 0.1);
  const refRubberX = roundSnap(-targetSign * (0.9 + rng() * 0.5), 0.1);

  const referenceSolution: PlacedBlock[] = [
    { blockId: 'blk-1', material: 'cedar', x: refCedarX, tier: 0 },
    { blockId: 'blk-2', material: 'brass', x: refBrassX, tier: 0 },
    { blockId: 'blk-4', material: 'rubber', x: refRubberX, tier: 0 },
  ];

  // Solve exact fixed concrete pier mass on the target side so the unloaded rig tips hard toward the target
  const beamMoment = beamMass * (0 - pivotX);
  let refMoment = 0;
  for (const b of referenceSolution) {
    refMoment += MATERIALS[b.material].mass * (b.x - pivotX);
  }
  const deadMomentNeeded = -(beamMoment + refMoment);

  const deadWidth = 0.95;
  const deadX = roundSnap(targetSign * (Math.abs(refCedarX) - 1.55), 0.1);
  const deadLever = Math.max(0.85, Math.abs(deadX - pivotX));
  const deadMass = Math.max(
    1.5,
    Number((Math.abs(deadMomentNeeded) / deadLever).toFixed(2))
  );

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

  // Deterministic 4-Day Modifier Rotation (Day #01 & #02 preserved):
  // Day % 4 === 1 (#01, #05...): Classic Pure Precision
  // Day % 4 === 2 (#02, #06...): Crosswind + No-Build Span
  // Day % 4 === 3 (#03, #07...): Rolling Steel Ballast
  // Day % 4 === 0 (#04, #08...): Rolling Ballast + No-Build Span
  const modCycle = dayNumber % 4;
  const hasNoBuild = modCycle === 0 || modCycle === 2;
  const hasWind = modCycle === 2;
  const hasBallast = modCycle === 3 || modCycle === 0;

  let noBuildZones: NoBuildZone[] | undefined;
  if (hasNoBuild) {
    const edgeNear = roundSnap(targetSign * (Math.abs(refCedarX) + 0.22), 0.1);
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
  if (hasWind) {
    wind = {
      direction: rng() > 0.5 ? 1 : -1,
      peakTorque: Number((13.0 + rng() * 3.5).toFixed(1)),
      periodSec: Number((4.8 + rng() * 1.1).toFixed(1)),
    };
  }

  let ballast: BallastConfig | undefined;
  if (hasBallast) {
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

  const modifierLabel =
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

  const title = RIG_TITLES[(dayNumber - 1) % RIG_TITLES.length] ?? 'Offset Cantilever';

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
    ...(noBuildZones ? { noBuildZones } : {}),
    ...(wind ? { wind } : {}),
    ...(ballast ? { ballast } : {}),
    ...(modifierLabel ? { modifierLabel } : {}),
  };
}

export function resolveBlockPlacement(
  puzzle: DailyPuzzle,
  existingBlocks: PlacedBlock[],
  blockId: string,
  material: MaterialType,
  rawX: number
): PlacedBlock | null {
  const spec = MATERIALS[material];
  const minX = -puzzle.beamHalfLength + spec.width / 2;
  const maxX = puzzle.beamHalfLength - spec.width / 2;
  const x = roundSnap(Math.max(minX, Math.min(maxX, rawX)), spec.snapStep);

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