import {
  BALANCE_TOLERANCE_DEG,
  type DailyPuzzle,
  GOLD_TOLERANCE_DEG,
  type MaterialType,
  type ParTier,
  type PlacedBlock,
  SILVER_TOLERANCE_DEG,
} from './physics';

export interface GhostBlueprint {
  username: string;
  blocks: PlacedBlock[];
  tiltDeg: number;
  blockCount: number;
  overhang: number;
  elapsedSec: number;
  score: number;
  isSeeded?: boolean;
  /** Permanent Master Architect benchmark (always available, even for the first player). */
  isPar?: boolean;
  parTier?: ParTier;
  parLabel?: string;
  /** Sum of placed block masses. Absent on solves stored before v0.0.30. */
  totalMassKg?: number;
  /** Server-cached Snoovatar image. Absent for Par Ghosts, seeded architects and older solves. */
  snoovatarUrl?: string;
}

export interface PlayerStreak {
  current: number;
  best: number;
  lastSolvedDate: string | null;
}

export interface CommunitySummary {
  totalSolvers: number;
  precisionLeader: GhostBlueprint | null;
  wildestOverhang: GhostBlueprint | null;
  sampleGhosts: GhostBlueprint[];
  /** Lightest rig of the day (mass, then block count, then tilt). Optional for old payloads. */
  featherweightBest?: GhostBlueprint | null;
  /** Top Featherweight entries, best first. */
  featherweightLeaders?: GhostBlueprint[];
}

export interface CommunityRig {
  id: string;
  title: string;
  author: string;
  pivotX: number;
  targetSide: 'left' | 'right';
  targetX: number;
  fixedLoadX: number;
  fixedLoadMass: number;
  verifiedBlocks: PlacedBlock[];
  verifiedTiltDeg: number;
  createdAt: string;
  votes: number;
  hasVoted?: boolean;
}

export type PunchTier = 'gold' | 'silver' | 'pass' | 'none';

/** Punch-card tiers share the in-game medal thresholds (gold 0.05°, silver 0.25°, pass 1.5°). */
export function getPunchTier(tiltDeg: number): PunchTier {
  if (tiltDeg <= GOLD_TOLERANCE_DEG) return 'gold';
  if (tiltDeg <= SILVER_TOLERANCE_DEG) return 'silver';
  if (tiltDeg <= BALANCE_TOLERANCE_DEG) return 'pass';
  return 'none';
}

/** Player-facing mechanic name for a puzzle (used by the splash and next-rig teaser). */
export function getMechanicLabel(puzzle: DailyPuzzle): string {
  const hasWind = Boolean(puzzle.wind);
  const hasBallast = Boolean(puzzle.ballast);
  const hasNoBuild = Boolean(puzzle.noBuildZones?.length);
  const parts: string[] = [];
  if (hasWind) parts.push('CROSSWIND');
  if (hasBallast) parts.push('ROLLING BALLAST');
  if (hasNoBuild) parts.push('EXCLUSION ZONE');
  if (puzzle.fragileZone) parts.push('FRAGILE SPAN');
  if (puzzle.kit === 'iron-cedar') parts.push('IRON & CEDAR KIT');
  if (puzzle.kit === 'heavy-foundry') parts.push('HEAVY FOUNDRY KIT');
  if (parts.length > 0) return parts.join(' + ');
  if (puzzle.modifierLabel?.includes('COMMUNITY PICK')) return puzzle.modifierLabel;
  return Math.abs(puzzle.pivotX) >= 0.2 ? 'ASYMMETRIC FULCRUM' : 'CONCRETE PIER';
}

export interface PunchCardSlot {
  dateKey: string;
  tier: PunchTier;
}

export interface NextRigPreview {
  dayNumber: number;
  dateKey: string;
  mechanic: string;
  nextUtcResetMs: number;
}

export interface CommunityInsight {
  /** Side that most block tumbles went toward (null when no data). */
  tipSide: 'left' | 'right' | null;
  tipPct: number;
  totalTips: number;
  /** Normalised 0..1 mass density per bin across the beam, left to right. */
  density: number[];
  minX: number;
  maxX: number;
}

/** Aggregate community counters + recent event ticker (served with the state/submit payloads). */
export type GlobalStats = {
  totalMassBalancedKg: number;
  solvesToday: number;
  goldRatePct: number;
  /** Newest first, max 15 entries. */
  recentFeed: string[];
};

export interface SubscribeResponse {
  subscribed: boolean;
}

export interface TelemetryTipRequest {
  dayKey: string;
  side: 'left' | 'right';
  /** Material of the block that tumbled (used for the subreddit ticker). */
  material?: MaterialType;
}

export interface DailyStateResponse {
  type: 'state';
  postId: string;
  dateKey: string;
  dayNumber: number;
  title: string;
  username: string;
  streak: PlayerStreak;
  userSolution: GhostBlueprint | null;
  userPercentile: number | null;
  community: CommunitySummary;
  featuredRig: CommunityRig | null;
  nextRigPreview: NextRigPreview;
  punchCard: PunchCardSlot[];
  insight: CommunityInsight | null;
  globalStats?: GlobalStats;
  featherweightBest?: GhostBlueprint | null;
}

export interface SubmitSolutionRequest {
  dateKey: string;
  blocks: PlacedBlock[];
  tiltDeg: number;
  elapsedSec: number;
}

export interface SubmitSolutionResponse {
  type: 'submit';
  verified: boolean;
  solution: GhostBlueprint;
  percentile: number;
  rank: number;
  streak: PlayerStreak;
  community: CommunitySummary;
  punchCard?: PunchCardSlot[];
  insight?: CommunityInsight | null;
  globalStats?: GlobalStats;
  flairAwarded?: string;
  /** True when this player currently holds the Featherweight crown for the rig. */
  isFeatherweightRecord?: boolean;
  featherweightBest?: GhostBlueprint | null;
}

export interface ShareCommentRequest {
  dateKey: string;
  dayNumber: number;
  title: string;
  tiltDeg: number;
  blockCount: number;
  totalBlocks: number;
  overhang: number;
  percentile: number;
  streak: number;
  medal?: string;
  /** Materials the player placed, and those available in today's kit (for the challenge hook). */
  usedMaterials?: MaterialType[];
  kitMaterials?: MaterialType[];
  duelVictory?: { username: string; delta: number; isPar?: boolean };
  /** Hazards active on the rig and blocks that tumbled, used for the Newton verdict line. */
  hazards?: string[];
  droppedBlocks?: number;
  isFeatherweightRecord?: boolean;
}

export interface ShareCommentResponse {
  type: 'share-comment';
  ok: boolean;
  commentId?: string;
  mode?: 'user' | 'app';
  message?: string;
}

export interface ListRigsResponse {
  type: 'rigs';
  rigs: CommunityRig[];
}

export interface CreateRigRequest {
  title: string;
  pivotX: number;
  targetSide: 'left' | 'right';
  targetX: number;
  fixedLoadX: number;
  fixedLoadMass: number;
  verifiedBlocks: PlacedBlock[];
  verifiedTiltDeg: number;
}

export interface CreateRigResponse {
  type: 'rig-created';
  ok: boolean;
  rig?: CommunityRig;
  message?: string;
}

export interface VoteRigResponse {
  type: 'rig-vote';
  ok: boolean;
  rigId: string;
  votes: number;
  hasVoted: boolean;
  message?: string;
}

export type RealtimeSolvePulse = {
  type: 'solve-pulse';
  dateKey: string;
  username: string;
  tiltDeg: number;
  totalSolvers: number;
};

export function shiftDateKey(dateKey: string, offsetDays: number): string {
  const parts = dateKey.split('-').map(Number);
  const utc = new Date(
    Date.UTC(parts[0] ?? 2026, (parts[1] ?? 11) - 1, (parts[2] ?? 19) + offsetDays)
  );
  const y = utc.getUTCFullYear();
  const m = String(utc.getUTCMonth() + 1).padStart(2, '0');
  const d = String(utc.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function promotedRigToPuzzle(
  rig: CommunityRig,
  dateKey: string,
  dayNumber: number
): DailyPuzzle {
  return {
    dateKey,
    dayNumber,
    title: rig.title,
    beamHalfLength: 5.0,
    beamMass: 2.0,
    pivotX: rig.pivotX,
    targetSide: rig.targetSide,
    targetX: rig.targetX,
    fixedLoads: [
      {
        id: 'pier-1',
        x: rig.fixedLoadX,
        width: 0.95,
        height: 0.62,
        mass: rig.fixedLoadMass,
        label: `${rig.fixedLoadMass.toFixed(1)}kg`,
      },
    ],
    inventory: [
      { id: 'blk-1', material: 'cedar' },
      { id: 'blk-2', material: 'brass' },
      { id: 'blk-3', material: 'iron' },
      { id: 'blk-4', material: 'rubber' },
      { id: 'blk-5', material: 'lead' },
    ],
    parBlocks: 3,
    referenceSolution: rig.verifiedBlocks,
    modifierLabel: `COMMUNITY PICK · u/${rig.author}`,
  };
}

// Preserved starter types so unused template hooks stay type-safe
export type InitResponse = {
  type: 'init';
  postId: string;
  count: number;
  username: string;
};

export type IncrementResponse = {
  type: 'increment';
  postId: string;
  count: number;
};

export type DecrementResponse = {
  type: 'decrement';
  postId: string;
  count: number;
};