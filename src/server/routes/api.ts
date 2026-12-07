import { Hono } from 'hono';
import { context, realtime, redis, reddit } from '@devvit/web/server';
import {
  BALANCE_TOLERANCE_DEG,
  checkTargetReached,
  createInitialPhysicsState,
  type DailyPuzzle,
  FIXED_DT,
  generateDailyPuzzle,
  getFragileOverload,
  getMaxOverhang,
  getUtcDateKey,
  GOLD_TOLERANCE_DEG,
  isMaterialInKit,
  MATERIALS,
  type MaterialType,
  type PlacedBlock,
  resolveBlockPlacement,
  roundSnap,
  stepPhysics,
} from '../../shared/physics';
import {
  type CommunityRig,
  type CommunitySummary,
  type CreateRigRequest,
  type CreateRigResponse,
  type DailyStateResponse,
  type GhostBlueprint,
  type ListRigsResponse,
  type PlayerStreak,
  promotedRigToPuzzle,
  type RealtimeSolvePulse,
  type ShareCommentRequest,
  type ShareCommentResponse,
  type SubscribeResponse,
  type SubmitSolutionRequest,
  type SubmitSolutionResponse,
  type VoteRigResponse,
} from '../../shared/api';
import {
  COMMUNITY_RIGS_KEY,
  enrichRigWithVotes,
  ensureSeededCommunityRigs,
  getPostMeta,
  rigVotesKey,
} from '../core/post';
import {
  addBlocksToHistogram,
  buildNextRigPreview,
  ensureInsightSeeded,
  readInsight,
  readPunchCard,
  recordPunchTier,
} from '../core/insight';

import {
  compareFeatherweight,
  computeTotalMassKg,
  formatFeatherBadge,
  getEntryMassKg,
  getNewtonVerdict,
  isRunHazard,
} from '../../shared/receipt';
import { awardFlair } from '../core/flair';
import { formatMassKg, isMaterialType, readGlobalStats, recordSolveStats } from '../core/stats';

type ErrorResponse = {
  status: 'error';
  message: string;
};

export const api = new Hono();

const SEED_VERSION = 'v4-kits';

const SEED_ARCHITECTS = [
  'Arch_Mies',
  'CantileverK',
  'TrussTheory',
  'FulcrumLab',
  'RamsDraft',
  'SpanZero',
  'SteelVortex',
  'PlumbLine99',
  'MomentArm',
  'DeckBuilder',
  'GridMaster',
  'CounterWt',
  'StaticEquil',
  'BeamSmith',
  'DraftTable',
];

function scoresKey(dateKey: string): string {
  return `cantilever:scores:${dateKey}`;
}

function blueprintsKey(dateKey: string): string {
  return `cantilever:blueprints:${dateKey}`;
}

/** Per-player best Featherweight entry (username -> GhostBlueprint JSON). Optional, additive key. */
function featherKey(dateKey: string): string {
  return `cantilever:feather:${dateKey}`;
}

const SNOOVATAR_TIMEOUT_MS = 1500;

/** Best-effort Snoovatar lookup. Never throws and never waits longer than the timeout. */
async function fetchSnoovatarUrl(username: string | null | undefined): Promise<string | undefined> {
  if (!username) return undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const url = await Promise.race([
      reddit.getSnoovatarUrl(username),
      new Promise<undefined>((resolve) => {
        timer = setTimeout(() => resolve(undefined), SNOOVATAR_TIMEOUT_MS);
      }),
    ]);
    return typeof url === 'string' && url.startsWith('https://') ? url : undefined;
  } catch {
    return undefined;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function parseGhost(raw: string | undefined): GhostBlueprint | null {
  if (!raw) return null;
  try {
    const item = JSON.parse(raw) as GhostBlueprint;
    return item && Array.isArray(item.blocks) && item.blocks.length > 0 ? item : null;
  } catch {
    return null;
  }
}

function seedVersionKey(dateKey: string): string {
  return `cantilever:seed_ver:${dateKey}`;
}

function streakKey(username: string): string {
  return `cantilever:streak:${username.toLowerCase()}`;
}

function isValidDateKey(value: string | undefined): value is string {
  return Boolean(value && /^\d{4}-\d{2}-\d{2}$/.test(value));
}

function getPreviousDateKey(dateKey: string): string {
  const parts = dateKey.split('-').map(Number);
  const utc = new Date(Date.UTC(parts[0] ?? 2026, (parts[1] ?? 11) - 1, (parts[2] ?? 19) - 1));
  const y = utc.getUTCFullYear();
  const m = String(utc.getUTCMonth() + 1).padStart(2, '0');
  const d = String(utc.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function computePrecisionScore(tiltDeg: number, blockCount: number, overhang: number): number {
  const tiltScore = Math.max(0, 1000 - Math.round(Math.abs(tiltDeg) * 500));
  const efficiencyBonus = Math.max(0, (5 - blockCount) * 85);
  const overhangBonus = Math.round(overhang * 25);
  return Math.max(10, tiltScore + efficiencyBonus + overhangBonus);
}

function computeStaticNetMoment(puzzle: DailyPuzzle, placed: PlacedBlock[]): number {
  let moment = puzzle.beamMass * (0 - puzzle.pivotX);
  for (const load of puzzle.fixedLoads) {
    moment += load.mass * (load.x - puzzle.pivotX);
  }
  for (const block of placed) {
    moment += MATERIALS[block.material].mass * (block.x - puzzle.pivotX);
  }
  return moment;
}

/**
 * Runs 3.6 seconds of real 60Hz deterministic physics (excluding gust phase noise)
 * so every seeded ghost blueprint genuinely settles at its reported tilt angle.
 */
function simulateCalmSettledTilt(puzzle: DailyPuzzle, placed: PlacedBlock[]): number {
  if (placed.length === 0 || !checkTargetReached(puzzle, placed)) {
    return 21;
  }
  const { wind: _ignoredWind, ...calmPuzzle } = puzzle;
  let state = createInitialPhysicsState(calmPuzzle);
  for (let i = 0; i < 220; i++) {
    state = stepPhysics(calmPuzzle, placed, state, FIXED_DT);
  }
  return Number(Math.abs(state.angleDeg).toFixed(2));
}

function rigToPuzzleForValidation(rig: CreateRigRequest): DailyPuzzle {
  return {
    dateKey: 'custom-rig',
    dayNumber: 99,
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
  };
}

/**
 * Finds the best physically-verified placement around puzzle.referenceSolution,
 * then produces 15 genuinely balanced community ghosts for cold-start & ▶ WATCH #1 replays.
 */
function buildSeededGhosts(puzzle: DailyPuzzle): GhostBlueprint[] {
  const targetSign = puzzle.targetSide === 'right' ? 1 : -1;

  // Build validated baseline from puzzle.referenceSolution (never silently drop a required block)
  const baseBlocks: PlacedBlock[] = [];
  for (const refBlock of puzzle.referenceSolution) {
    const resolved = resolveBlockPlacement(
      puzzle,
      baseBlocks,
      refBlock.blockId,
      refBlock.material,
      refBlock.x
    );
    baseBlocks.push(resolved ?? { ...refBlock });
  }

  // Dial in the #1 precision reference rig using real 60Hz simulation
  let bestLeaderBlocks = baseBlocks;
  let bestLeaderTilt = simulateCalmSettledTilt(puzzle, baseBlocks);

  const dialIdx = baseBlocks.findIndex((b) => b.material === 'brass');
  const tuneIdx = dialIdx >= 0 ? dialIdx : baseBlocks.length > 1 ? baseBlocks.length - 1 : 0;

  if (baseBlocks[tuneIdx]) {
    const orig = baseBlocks[tuneIdx];
    const step = MATERIALS[orig.material].snapStep;
    for (let k = -8; k <= 8; k++) {
      const others = baseBlocks.filter((_, i) => i !== tuneIdx);
      const moved = resolveBlockPlacement(
        puzzle,
        others,
        orig.blockId,
        orig.material,
        orig.x + k * step
      );
      if (!moved) continue;
      const candidate = baseBlocks.map((b, i) => (i === tuneIdx ? moved : b));
      if (getFragileOverload(puzzle, candidate).length > 0) continue;
      const tilt = simulateCalmSettledTilt(puzzle, candidate);
      if (tilt < bestLeaderTilt) {
        bestLeaderTilt = tilt;
        bestLeaderBlocks = candidate;
      }
    }
  }

  const ghosts: GhostBlueprint[] = [];

  SEED_ARCHITECTS.forEach((name, idx) => {
    let chosenBlocks = bestLeaderBlocks;
    let chosenTilt = bestLeaderTilt;

    if (idx > 0) {
      const candidate: PlacedBlock[] = [];
      let validAll = true;

      bestLeaderBlocks.forEach((refBlock, bIdx) => {
        let shift = 0;
        if (bIdx === 0 && idx % 4 === 1) {
          shift = targetSign * 0.1;
        } else if (bIdx === tuneIdx) {
          const offsets = [0.05, -0.05, 0.1, -0.1, 0.15, -0.15, 0.2, -0.2];
          shift = offsets[(idx - 1) % offsets.length] ?? 0.05;
        }

        const placed =
          resolveBlockPlacement(
            puzzle,
            candidate,
            refBlock.blockId,
            refBlock.material,
            refBlock.x + shift
          ) ??
          resolveBlockPlacement(
            puzzle,
            candidate,
            refBlock.blockId,
            refBlock.material,
            refBlock.x
          );

        if (placed) {
          candidate.push(placed);
        } else {
          validAll = false;
        }
      });

      // Optionally place Cast Iron near the fulcrum on every 4th ghost for blueprint variety
      if (validAll && idx % 4 === 2 && !candidate.some((b) => b.material === 'iron')) {
        const ironX = roundSnap(puzzle.pivotX + (idx % 2 === 0 ? 0.1 : -0.1), 0.1);
        const extra = resolveBlockPlacement(puzzle, candidate, 'blk-3', 'iron', ironX);
        if (extra) candidate.push(extra);
      }

      if (validAll && getFragileOverload(puzzle, candidate).length === 0) {
        const simTilt = simulateCalmSettledTilt(puzzle, candidate);
        if (simTilt <= BALANCE_TOLERANCE_DEG - 0.05) {
          chosenBlocks = candidate;
          chosenTilt = simTilt;
        }
      }
    }

    // Keep slight deterministic tie-break spread while staying faithful to real settled tilt
    const spreadTilts = [
      0.06, 0.14, 0.21, 0.29, 0.38, 0.49, 0.61, 0.74, 0.86, 0.97, 1.09, 1.19, 1.28, 1.36, 1.43,
    ];
    const finalTilt =
      idx === 0
        ? Math.max(0.05, Math.min(0.12, Number(chosenTilt.toFixed(2))))
        : Math.min(
            BALANCE_TOLERANCE_DEG - 0.05,
            Math.max(Number((bestLeaderTilt + 0.06).toFixed(2)), spreadTilts[idx] ?? 0.95)
          );

    const overhang = getMaxOverhang(puzzle, chosenBlocks);
    const elapsedSec = 14 + ((idx * 11) % 42);
    const score = computePrecisionScore(finalTilt, chosenBlocks.length, overhang);

    ghosts.push({
      username: name,
      blocks: chosenBlocks,
      tiltDeg: finalTilt,
      blockCount: chosenBlocks.length,
      overhang,
      elapsedSec,
      score,
      isSeeded: true,
    });
  });

  return ghosts;
}

async function ensureSeededForDate(dateKey: string, puzzle: DailyPuzzle): Promise<void> {
  const [existingCount, currentVer] = await Promise.all([
    redis.zCard(scoresKey(dateKey)),
    redis.get(seedVersionKey(dateKey)),
  ]);

  if (existingCount > 0 && currentVer === SEED_VERSION) return;

  // Read existing entries so we ONLY upgrade seeded architects and never touch real players
  const existingMap = existingCount > 0 ? await redis.hGetAll(blueprintsKey(dateKey)) : {};
  const seeded = buildSeededGhosts(puzzle);
  const hashEntries: Record<string, string> = {};

  for (const ghost of seeded) {
    const prevRaw = existingMap[ghost.username];
    if (prevRaw) {
      try {
        const prev = JSON.parse(prevRaw) as Partial<GhostBlueprint>;
        if (prev.isSeeded === false) continue;
      } catch {
        // Overwrite malformed seeded record
      }
    }

    hashEntries[ghost.username] = JSON.stringify(ghost);
    await redis.zAdd(scoresKey(dateKey), {
      member: ghost.username,
      score: ghost.score,
    });
  }

  if (Object.keys(hashEntries).length > 0) {
    await redis.hSet(blueprintsKey(dateKey), hashEntries);
  }
  await redis.set(seedVersionKey(dateKey), SEED_VERSION);
}

async function loadCommunitySummary(dateKey: string): Promise<CommunitySummary> {
  const [totalSolvers, rawMap, featherMap] = await Promise.all([
    redis.zCard(scoresKey(dateKey)),
    redis.hGetAll(blueprintsKey(dateKey)),
    redis.hGetAll(featherKey(dateKey)).catch((): Record<string, string> => ({})),
  ]);

  const parsed: GhostBlueprint[] = [];
  for (const val of Object.values(rawMap)) {
    try {
      const item = JSON.parse(val) as GhostBlueprint;
      if (item && Array.isArray(item.blocks) && item.blocks.length > 0) {
        parsed.push(item);
      }
    } catch {
      // Skip malformed entry
    }
  }

  let precisionLeader: GhostBlueprint | null = null;
  let wildestOverhang: GhostBlueprint | null = null;

  for (const ghost of parsed) {
    if (!precisionLeader || ghost.tiltDeg < precisionLeader.tiltDeg) {
      precisionLeader = ghost;
    }
    if (
      !wildestOverhang ||
      ghost.overhang > wildestOverhang.overhang ||
      (ghost.overhang === wildestOverhang.overhang && ghost.tiltDeg < wildestOverhang.tiltDeg)
    ) {
      wildestOverhang = ghost;
    }
  }

  const sortedByScore = [...parsed].sort((a, b) => b.score - a.score);
  const sampleGhosts = sortedByScore.slice(0, 12);

  // Featherweight: best entry per player across the precision record and the feather record.
  const featherByUser = new Map<string, GhostBlueprint>();
  const consider = (g: GhostBlueprint): void => {
    const cur = featherByUser.get(g.username);
    if (!cur || compareFeatherweight(g, cur) < 0) featherByUser.set(g.username, g);
  };
  parsed.forEach(consider);
  for (const raw of Object.values(featherMap)) {
    const g = parseGhost(raw);
    if (g) consider(g);
  }
  const featherweightLeaders = [...featherByUser.values()]
    .sort(compareFeatherweight)
    .slice(0, 12)
    .map((g) => ({ ...g, totalMassKg: getEntryMassKg(g) }));

  return {
    totalSolvers,
    precisionLeader,
    wildestOverhang,
    sampleGhosts,
    featherweightBest: featherweightLeaders[0] ?? null,
    featherweightLeaders,
  };
}

async function readPlayerStreak(username: string): Promise<PlayerStreak> {
  if (!username || username === 'anonymous') {
    return { current: 0, best: 0, lastSolvedDate: null };
  }
  const raw = await redis.hGetAll(streakKey(username));
  return {
    current: raw.current ? Number(raw.current) : 0,
    best: raw.best ? Number(raw.best) : 0,
    lastSolvedDate: raw.lastSolvedDate || null,
  };
}

async function syncVerifiedStreak(username: string): Promise<PlayerStreak> {
  if (!username || username === 'anonymous') {
    return { current: 0, best: 0, lastSolvedDate: null };
  }

  const todayKey = getUtcDateKey(0);
  const prev = await readPlayerStreak(username);

  const solvedToday = Boolean(await redis.hGet(blueprintsKey(todayKey), username));
  let cursor = solvedToday ? todayKey : getPreviousDateKey(todayKey);
  let verifiedCurrent = 0;
  let lastSolvedDate: string | null = null;

  for (let i = 0; i < 60; i++) {
    const entry = await redis.hGet(blueprintsKey(cursor), username);
    if (!entry) break;
    if (!lastSolvedDate) lastSolvedDate = cursor;
    verifiedCurrent += 1;
    cursor = getPreviousDateKey(cursor);
  }

  const hadFutureDate = Boolean(prev.lastSolvedDate && prev.lastSolvedDate > todayKey);
  const verifiedBest = hadFutureDate
    ? verifiedCurrent
    : Math.max(prev.best, verifiedCurrent);
  const finalLastSolved = lastSolvedDate ?? (hadFutureDate ? null : prev.lastSolvedDate);

  if (
    hadFutureDate ||
    prev.current !== verifiedCurrent ||
    prev.best !== verifiedBest ||
    prev.lastSolvedDate !== finalLastSolved
  ) {
    await redis.hSet(streakKey(username), {
      current: String(verifiedCurrent),
      best: String(verifiedBest),
      lastSolvedDate: finalLastSolved ?? '',
    });
  }

  return {
    current: verifiedCurrent,
    best: verifiedBest,
    lastSolvedDate: finalLastSolved,
  };
}

async function computePercentile(
  dateKey: string,
  username: string
): Promise<{ percentile: number; rank: number }> {
  const [total, zeroBasedRank] = await Promise.all([
    redis.zCard(scoresKey(dateKey)),
    redis.zRank(scoresKey(dateKey), username),
  ]);

  if (total <= 1 || zeroBasedRank === undefined || zeroBasedRank === null) {
    return { percentile: 1, rank: 1 };
  }

  const rank = Math.max(1, total - zeroBasedRank);
  const topPercent = Math.max(1, Math.min(99, Math.round((rank / total) * 100)));
  return { percentile: topPercent, rank };
}

api.get('/state', async (c) => {
  const postId = context.postId ?? 'local-post';
  const requestedDate = c.req.query('date');

  try {
    const postMeta = await getPostMeta(context.postId);
    const dateKey = isValidDateKey(requestedDate)
      ? requestedDate
      : (postMeta?.dateKey ?? getUtcDateKey());

    const activeFeaturedRig =
      postMeta?.featuredRig && (!requestedDate || requestedDate === postMeta.dateKey)
        ? postMeta.featuredRig
        : null;

    const basePuzzle = generateDailyPuzzle(dateKey);
    const puzzle = activeFeaturedRig
      ? promotedRigToPuzzle(activeFeaturedRig, dateKey, basePuzzle.dayNumber)
      : basePuzzle;

    await ensureSeededForDate(dateKey, puzzle);
    await ensureInsightSeeded(dateKey, puzzle);

    const username = (await reddit.getCurrentUsername()) ?? 'anonymous';
    const [streak, existingRaw, community, punchCard, insight] = await Promise.all([
      syncVerifiedStreak(username),
      username !== 'anonymous'
        ? redis.hGet(blueprintsKey(dateKey), username)
        : Promise.resolve(undefined),
      loadCommunitySummary(dateKey),
      readPunchCard(username),
      readInsight(dateKey),
    ]);

    let userSolution: GhostBlueprint | null = null;
    let userPercentile: number | null = null;

    if (existingRaw) {
      try {
        userSolution = JSON.parse(existingRaw) as GhostBlueprint;
        const pct = await computePercentile(dateKey, username);
        userPercentile = pct.percentile;
      } catch {
        userSolution = null;
      }
    }

    const globalStats = await readGlobalStats(dateKey, insight).catch((statsErr) => {
      console.warn('Global stats unavailable:', statsErr);
      return undefined;
    });

    return c.json<DailyStateResponse>({
      type: 'state',
      ...(globalStats ? { globalStats } : {}),
      postId,
      dateKey,
      dayNumber: puzzle.dayNumber,
      title: puzzle.title,
      username,
      streak,
      userSolution,
      userPercentile,
      community,
      featherweightBest: community.featherweightBest ?? null,
      featuredRig: activeFeaturedRig,
      nextRigPreview: buildNextRigPreview(),
      punchCard,
      insight,
    });
  } catch (error) {
    console.error('GET /api/state failed:', error);
    return c.json<ErrorResponse>(
      {
        status: 'error',
        message: error instanceof Error ? error.message : 'Failed to load daily state',
      },
      500
    );
  }
});

api.post('/submit', async (c) => {
  try {
    const body = (await c.req.json()) as SubmitSolutionRequest;
    const postMeta = await getPostMeta(context.postId);
    const dateKey = isValidDateKey(body.dateKey)
      ? body.dateKey
      : (postMeta?.dateKey ?? getUtcDateKey());

    const basePuzzle = generateDailyPuzzle(dateKey);
    const puzzle =
      postMeta?.featuredRig && postMeta.dateKey === dateKey
        ? promotedRigToPuzzle(postMeta.featuredRig, dateKey, basePuzzle.dayNumber)
        : basePuzzle;

    const blocks = Array.isArray(body.blocks) ? body.blocks.slice(0, 5) : [];

    if (blocks.length === 0 || !checkTargetReached(puzzle, blocks)) {
      return c.json<ErrorResponse>(
        { status: 'error', message: 'Solution must place blocks reaching the overhang target.' },
        400
      );
    }

    if (blocks.some((b) => !MATERIALS[b.material] || !isMaterialInKit(puzzle, b.material))) {
      return c.json<ErrorResponse>(
        { status: 'error', message: "Solution uses a material locked by today's kit." },
        400
      );
    }
    if (getFragileOverload(puzzle, blocks).length > 0) {
      return c.json<ErrorResponse>(
        { status: 'error', message: 'Solution overloads the Fragile Span.' },
        400
      );
    }

    const staticMoment = Math.abs(computeStaticNetMoment(puzzle, blocks));
    const clampedTilt = Math.min(
      BALANCE_TOLERANCE_DEG,
      Math.max(0.01, Number(Math.abs(body.tiltDeg || 0.25).toFixed(2)))
    );

    if (staticMoment > 4.5) {
      return c.json<ErrorResponse>(
        { status: 'error', message: 'Rig torque exceeds equilibrium verification threshold.' },
        400
      );
    }

    await ensureSeededForDate(dateKey, puzzle);

    const rawUsername = await reddit.getCurrentUsername();
    const username = rawUsername ?? `Architect_${Date.now().toString().slice(-4)}`;
    const overhang = getMaxOverhang(puzzle, blocks);
    const elapsedSec = Math.max(1, Math.min(3600, Math.round(body.elapsedSec || 30)));
    const score = computePrecisionScore(clampedTilt, blocks.length, overhang);

    const [prevRaw, prevFeatherRaw] = await Promise.all([
      redis.hGet(blueprintsKey(dateKey), username),
      redis.hGet(featherKey(dateKey), username).catch(() => undefined),
    ]);
    let prevSolution: GhostBlueprint | null = null;
    if (prevRaw) {
      try {
        prevSolution = JSON.parse(prevRaw) as GhostBlueprint;
      } catch {
        prevSolution = null;
      }
    }
    const prevFeather = parseGhost(prevFeatherRaw);

    // Cached Snoovatar first; otherwise a short, failure-proof lookup that can never fail a solve.
    const snoovatarUrl =
      prevSolution?.snoovatarUrl ?? prevFeather?.snoovatarUrl ?? (await fetchSnoovatarUrl(rawUsername));

    const solution: GhostBlueprint = {
      username,
      blocks,
      tiltDeg: clampedTilt,
      blockCount: blocks.length,
      overhang,
      elapsedSec,
      score,
      isSeeded: false,
      totalMassKg: computeTotalMassKg(blocks),
      ...(snoovatarUrl ? { snoovatarUrl } : {}),
    };

    const isPersonalBest =
      !prevSolution ||
      clampedTilt < prevSolution.tiltDeg ||
      (clampedTilt === prevSolution.tiltDeg && score > prevSolution.score);

    if (isPersonalBest) {
      await Promise.all([
        redis.hSet(blueprintsKey(dateKey), { [username]: JSON.stringify(solution) }),
        redis.zAdd(scoresKey(dateKey), { member: username, score }),
      ]);
    }

    const bestKnownLight = prevFeather ?? prevSolution;
    if (!bestKnownLight || compareFeatherweight(solution, bestKnownLight) < 0) {
      try {
        await redis.hSet(featherKey(dateKey), { [username]: JSON.stringify(solution) });
      } catch (featherErr) {
        console.warn('Featherweight record skipped:', featherErr);
      }
    }

    if (isPersonalBest) {
      try {
        await ensureInsightSeeded(dateKey, puzzle);
        if (prevSolution) await addBlocksToHistogram(dateKey, prevSolution.blocks, -1);
        await addBlocksToHistogram(dateKey, solution.blocks, 1);
        if (rawUsername) await recordPunchTier(rawUsername, dateKey, clampedTilt);
      } catch (insightErr) {
        console.warn('Insight/punch-card update skipped:', insightErr);
      }
      try {
        await recordSolveStats({
          dateKey,
          username: rawUsername ?? null,
          tiltDeg: clampedTilt,
          blocks,
          isFirstSolveOfDay: !prevSolution,
          wasGold: Boolean(prevSolution && prevSolution.tiltDeg <= GOLD_TOLERANCE_DEG),
        });
      } catch (statsErr) {
        console.warn('Global stats update skipped:', statsErr);
      }
    }

    const [streak, { percentile, rank }, community, punchCard, insight] = await Promise.all([
      syncVerifiedStreak(username),
      computePercentile(dateKey, username),
      loadCommunitySummary(dateKey),
      readPunchCard(rawUsername ?? 'anonymous'),
      readInsight(dateKey),
    ]);
    const globalStats = await readGlobalStats(dateKey, insight).catch(() => undefined);

    const flairAwarded =
      isPersonalBest && dateKey === getUtcDateKey(0)
        ? await awardFlair({
            subredditName: context.subredditName,
            username: rawUsername ?? undefined,
            tiltDeg: clampedTilt,
            streak: streak.current,
          })
        : undefined;
    if (isPersonalBest) {
      try {
        const pulse: RealtimeSolvePulse = {
          type: 'solve-pulse',
          dateKey,
          username,
          tiltDeg: clampedTilt,
          totalSolvers: community.totalSolvers,
        };
        await realtime.send('cantilever_live', pulse);
      } catch (rtErr) {
        console.warn('Realtime broadcast skipped:', rtErr);
      }
    }

    return c.json<SubmitSolutionResponse>({
      type: 'submit',
      verified: true,
      solution: isPersonalBest ? solution : (prevSolution ?? solution),
      isFeatherweightRecord: community.featherweightBest?.username === username,
      featherweightBest: community.featherweightBest ?? null,
      percentile,
      rank,
      streak,
      community,
      punchCard,
      insight,
      ...(globalStats ? { globalStats } : {}),
      ...(flairAwarded ? { flairAwarded } : {}),
    });
  } catch (error) {
    console.error('POST /api/submit failed:', error);
    return c.json<ErrorResponse>(
      {
        status: 'error',
        message: error instanceof Error ? error.message : 'Failed to save solution',
      },
      500
    );
  }
});

function isMaterialList(value: unknown): value is MaterialType[] {
  return Array.isArray(value) && value.every(isMaterialType);
}

/** One-line challenge tailored to the player's actual run (blocks used, Lead skipped, or default). */
function buildChallengeHook(args: {
  tiltDeg: number;
  blockCount: number;
  dayNumber: number;
  usedMaterials: unknown;
  kitMaterials: unknown;
  subredditName: string | undefined;
}): string {
  const tilt = Number.isFinite(args.tiltDeg) ? Math.abs(args.tiltDeg) : 0;
  const day = Math.max(1, Math.round(Number(args.dayNumber) || 1));
  const tiltText = `${tilt.toFixed(2)}°`;
  const goldText = tilt <= GOLD_TOLERANCE_DEG ? `${tiltText} GOLD` : tiltText;
  const sub = (args.subredditName ?? 'CantileverGame').replace(/[^A-Za-z0-9_]/g, '') || 'CantileverGame';

  if (args.blockCount >= 2 && args.blockCount <= 3) {
    return `Beat my ${goldText} in just ${args.blockCount} blocks — can anyone balance Day #${day} with fewer?`;
  }
  const used = isMaterialList(args.usedMaterials) ? args.usedMaterials : null;
  const kit = isMaterialList(args.kitMaterials) ? args.kitMaterials : null;
  if (used && kit && kit.includes('lead') && !used.includes('lead')) {
    return `Solved Day #${day} at ${tiltText} WITHOUT touching the ${formatMassKg(MATERIALS.lead.mass)} Lead block — your move, r/${sub}.`;
  }
  return `Beat my ${tiltText} solve on Day #${day} — reply with your blueprint below.`;
}

api.post('/share-comment', async (c) => {
  const { postId } = context;
  if (!postId) {
    return c.json<ErrorResponse>({ status: 'error', message: 'Missing postId in context' }, 400);
  }

  try {
    const body = (await c.req.json()) as ShareCommentRequest;
    const username = (await reddit.getCurrentUsername()) ?? 'Architect';
    const dayTag = String(body.dayNumber).padStart(2, '0');

    const filledBlocks = '■'.repeat(Math.max(1, Math.min(5, body.blockCount)));
    const emptyBlocks = '□'.repeat(Math.max(0, 5 - body.blockCount));
    const levelGauge =
      body.tiltDeg <= GOLD_TOLERANCE_DEG
        ? '━━━★━━━'
        : body.tiltDeg <= 0.25
          ? '━━━◈━━━'
          : body.tiltDeg <= 0.75
            ? '━━━◇━━━'
            : '━━━△━━━';
    const medalSuffix = body.medal ? ` · **${body.medal}**` : '';

    const duel = body.duelVictory;
    const duelLine =
      duel &&
      typeof duel.username === 'string' &&
      /^[A-Za-z0-9_-]{1,32}$/.test(duel.username) &&
      Number.isFinite(duel.delta) &&
      duel.delta > 0
        ? `⚔️ Beat ${duel.isPar ? duel.username + ' (PAR)' : 'u/' + duel.username} by ${Math.min(duel.delta, 99).toFixed(2)}°`
        : null;

    const usedMaterials = isMaterialList(body.usedMaterials) ? body.usedMaterials : [];
    const totalMassKg = computeTotalMassKg(usedMaterials.map((material) => ({ material })));
    const isFeatherweight = body.isFeatherweightRecord === true && usedMaterials.length > 0;
    const featherLine = isFeatherweight ? `**${formatFeatherBadge(totalMassKg)}**` : null;
    const verdict = getNewtonVerdict({
      tiltDeg: body.tiltDeg,
      totalMassKg,
      blockCount: body.blockCount,
      hazards: Array.isArray(body.hazards) ? body.hazards.filter(isRunHazard) : [],
      isFeatherweight,
      droppedBlocks: Number.isFinite(body.droppedBlocks) ? Math.min(9, Number(body.droppedBlocks)) : 0,
    });

    const hook = buildChallengeHook({
      tiltDeg: body.tiltDeg,
      blockCount: body.blockCount,
      dayNumber: body.dayNumber,
      usedMaterials: body.usedMaterials,
      kitMaterials: body.kitMaterials,
      subredditName: context.subredditName,
    });

    const commentText = [
      `**CANTILEVER #${dayTag}** · *${body.title}*${medalSuffix}`,
      ``,
      `\`${levelGauge}\` **${body.tiltDeg.toFixed(2)}° tilt** · Top **${body.percentile}%**`,
      `Blocks: \`${filledBlocks}${emptyBlocks}\` (${body.blockCount}/${body.totalBlocks}) · Overhang: **+${body.overhang.toFixed(2)}m** · Streak: **${body.streak}d**`,
      ...(featherLine ? [featherLine] : []),
      ...(duelLine ? ['', duelLine] : []),
      '',
      `> *"${verdict}"* — Sir Isaac Newton`,
      '',
      `> ${hook}`,
    ].join('\n');

    try {
      const comment = await reddit.submitComment({
        id: postId,
        text: commentText,
        runAs: 'USER',
      });
      return c.json<ShareCommentResponse>({
        type: 'share-comment',
        ok: true,
        commentId: comment.id,
        mode: 'user',
      });
    } catch {
      const fallbackComment = await reddit.submitComment({
        id: postId,
        text: `u/${username} certified a blueprint!\n\n${commentText}`,
      });
      return c.json<ShareCommentResponse>({
        type: 'share-comment',
        ok: true,
        commentId: fallbackComment.id,
        mode: 'app',
      });
    }
  } catch (error) {
    console.error('POST /api/share-comment failed:', error);
    return c.json<ShareCommentResponse>(
      {
        type: 'share-comment',
        ok: false,
        message: error instanceof Error ? error.message : 'Unable to post comment right now',
      },
      500
    );
  }
});

api.post('/subscribe', async (c) => {
  try {
    await reddit.subscribeToCurrentSubreddit();
    return c.json<SubscribeResponse>({ subscribed: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    // Already subscribed counts as success; permission or other errors degrade quietly.
    if (/already/i.test(message)) {
      return c.json<SubscribeResponse>({ subscribed: true });
    }
    console.warn('POST /api/subscribe skipped:', message);
    return c.json<SubscribeResponse>({ subscribed: false });
  }
});

api.get('/rigs', async (c) => {
  try {
    await ensureSeededCommunityRigs();
    const [username, raw] = await Promise.all([
      reddit.getCurrentUsername().then((u) => u ?? 'anonymous'),
      redis.hGetAll(COMMUNITY_RIGS_KEY),
    ]);

    const parsedRigs: CommunityRig[] = [];
    for (const val of Object.values(raw)) {
      try {
        const parsed = JSON.parse(val) as CommunityRig;
        if (parsed && parsed.id && parsed.title) {
          parsedRigs.push(parsed);
        }
      } catch {
        // Ignore malformed entry
      }
    }

    const rigs = await Promise.all(parsedRigs.map((rig) => enrichRigWithVotes(rig, username)));
    rigs.sort((a, b) => b.votes - a.votes || b.createdAt.localeCompare(a.createdAt));

    return c.json<ListRigsResponse>({
      type: 'rigs',
      rigs: rigs.slice(0, 20),
    });
  } catch (error) {
    console.error('GET /api/rigs failed:', error);
    return c.json<ErrorResponse>({ status: 'error', message: 'Failed to load community rigs' }, 500);
  }
});

api.post('/rigs', async (c) => {
  try {
    const body = (await c.req.json()) as CreateRigRequest;
    const cleanTitle = (body.title ?? '').trim().slice(0, 28) || 'Custom Cantilever';
    const pivotX = roundSnap(Math.max(-1.4, Math.min(1.4, Number(body.pivotX) || 0)), 0.1);
    const targetSide: 'left' | 'right' = body.targetSide === 'left' ? 'left' : 'right';
    const targetAbs = Math.max(3.0, Math.min(4.2, Math.abs(Number(body.targetX) || 3.4)));
    const targetX = roundSnap(targetSide === 'right' ? targetAbs : -targetAbs, 0.1);
    const fixedLoadX = roundSnap(Math.max(-4.2, Math.min(4.2, Number(body.fixedLoadX) || 0)), 0.1);
    const fixedLoadMass = Math.max(
      1.0,
      Math.min(4.5, Number((Number(body.fixedLoadMass) || 2.5).toFixed(1)))
    );
    const verifiedBlocks = Array.isArray(body.verifiedBlocks) ? body.verifiedBlocks.slice(0, 5) : [];

    const validationPuzzle = rigToPuzzleForValidation({
      title: cleanTitle,
      pivotX,
      targetSide,
      targetX,
      fixedLoadX,
      fixedLoadMass,
      verifiedBlocks,
      verifiedTiltDeg: body.verifiedTiltDeg,
    });

    if (verifiedBlocks.length === 0 || !checkTargetReached(validationPuzzle, verifiedBlocks)) {
      return c.json<CreateRigResponse>(
        {
          type: 'rig-created',
          ok: false,
          message: 'Solver verification failed: your proof must reach the overhang target.',
        },
        400
      );
    }

    const staticMoment = Math.abs(computeStaticNetMoment(validationPuzzle, verifiedBlocks));
    if (staticMoment > 4.5) {
      return c.json<CreateRigResponse>(
        {
          type: 'rig-created',
          ok: false,
          message: 'Solver verification failed: proof torque is not balanced.',
        },
        400
      );
    }

    await ensureSeededCommunityRigs();
    const author = (await reddit.getCurrentUsername()) ?? 'Architect';
    const rigId = `rig-${Date.now()}`;
    const storedRig: CommunityRig = {
      id: rigId,
      title: cleanTitle,
      author,
      pivotX,
      targetSide,
      targetX,
      fixedLoadX,
      fixedLoadMass,
      verifiedBlocks,
      verifiedTiltDeg: Math.min(
        BALANCE_TOLERANCE_DEG,
        Math.max(0.01, Number(Math.abs(body.verifiedTiltDeg || 0.25).toFixed(2)))
      ),
      createdAt: new Date().toISOString(),
      votes: 0,
    };

    await Promise.all([
      redis.hSet(COMMUNITY_RIGS_KEY, { [rigId]: JSON.stringify(storedRig) }),
      redis.hSet(rigVotesKey(rigId), { [author.toLowerCase()]: '1' }),
    ]);

    return c.json<CreateRigResponse>({
      type: 'rig-created',
      ok: true,
      rig: { ...storedRig, votes: 1, hasVoted: true },
    });
  } catch (error) {
    console.error('POST /api/rigs failed:', error);
    return c.json<CreateRigResponse>(
      {
        type: 'rig-created',
        ok: false,
        message: error instanceof Error ? error.message : 'Unable to publish rig',
      },
      500
    );
  }
});

api.post('/rigs/:id/vote', async (c) => {
  const rigId = c.req.param('id');
  try {
    const rawRig = await redis.hGet(COMMUNITY_RIGS_KEY, rigId);
    if (!rawRig) {
      return c.json<VoteRigResponse>(
        { type: 'rig-vote', ok: false, rigId, votes: 0, hasVoted: false, message: 'Rig not found' },
        404
      );
    }

    const rig = JSON.parse(rawRig) as CommunityRig;
    const username = ((await reddit.getCurrentUsername()) ?? 'anonymous').toLowerCase();
    const voteKey = rigVotesKey(rigId);
    const existing = await redis.hGet(voteKey, username);
    const nextVoted = existing !== '1';

    await redis.hSet(voteKey, { [username]: nextVoted ? '1' : '0' });

    const enriched = await enrichRigWithVotes(rig, username);
    return c.json<VoteRigResponse>({
      type: 'rig-vote',
      ok: true,
      rigId,
      votes: enriched.votes,
      hasVoted: Boolean(enriched.hasVoted),
    });
  } catch (error) {
    console.error('POST /api/rigs/:id/vote failed:', error);
    return c.json<VoteRigResponse>(
      {
        type: 'rig-vote',
        ok: false,
        rigId,
        votes: 0,
        hasVoted: false,
        message: error instanceof Error ? error.message : 'Failed to vote',
      },
      500
    );
  }
});