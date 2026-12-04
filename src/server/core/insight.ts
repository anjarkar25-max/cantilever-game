import { redis } from '@devvit/web/server';
import {
  type CommunityInsight,
  type GhostBlueprint,
  getPunchTier,
  type NextRigPreview,
  type PunchCardSlot,
  type PunchTier,
  shiftDateKey,
} from '../../shared/api';
import { type DailyPuzzle, generateDailyPuzzle, getUtcDateKey, MATERIALS } from '../../shared/physics';

const BEAM_MIN_X = -5;
const BEAM_MAX_X = 5;
const BIN_WIDTH = 0.25;
const BIN_COUNT = Math.round((BEAM_MAX_X - BEAM_MIN_X) / BIN_WIDTH);
const INSIGHT_SEED_VERSION = 'v1';
const MAX_TIPS_PER_USER_PER_DAY = 25;
const PUNCH_DAYS = 7;

const VALID_DATE = /^\d{4}-\d{2}-\d{2}$/;

export function isValidDayKey(value: unknown): value is string {
  return typeof value === 'string' && VALID_DATE.test(value);
}

function tipsKey(dateKey: string): string {
  return `cantilever:tips:${dateKey}`;
}

function tipUserKey(dateKey: string): string {
  return `cantilever:tipusers:${dateKey}`;
}

function massHistKey(dateKey: string): string {
  return `cantilever:xhist:${dateKey}`;
}

function insightSeedKey(dateKey: string): string {
  return `cantilever:insight_seed:${dateKey}`;
}

function punchKey(username: string): string {
  return `cantilever:punch:${username.toLowerCase()}`;
}

function blueprintsHashKey(dateKey: string): string {
  return `cantilever:blueprints:${dateKey}`;
}

function binIndex(x: number): number {
  const idx = Math.floor((x - BEAM_MIN_X) / BIN_WIDTH);
  return Math.max(0, Math.min(BIN_COUNT - 1, idx));
}

function hashSeed(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/* ---------- Tomorrow's rig teaser ---------- */

function mechanicLabel(puzzle: DailyPuzzle): string {
  switch (puzzle.modifierLabel) {
    case 'NO-BUILD SPAN':
      return 'EXCLUSION ZONE';
    case 'CROSSWIND + NO-BUILD':
      return 'CROSSWIND + EXCLUSION ZONE';
    case 'BALLAST + NO-BUILD':
      return 'ROLLING BALLAST + EXCLUSION ZONE';
    case undefined:
      return Math.abs(puzzle.pivotX) >= 0.2 ? 'ASYMMETRIC FULCRUM' : 'CONCRETE PIER';
    default:
      return puzzle.modifierLabel;
  }
}

export function buildNextRigPreview(): NextRigPreview {
  const todayKey = getUtcDateKey(0);
  const tomorrowKey = shiftDateKey(todayKey, 1);
  const puzzle = generateDailyPuzzle(tomorrowKey);
  const [y, m, d] = tomorrowKey.split('-').map(Number);
  return {
    dayNumber: puzzle.dayNumber,
    dateKey: tomorrowKey,
    mechanic: mechanicLabel(puzzle),
    nextUtcResetMs: Date.UTC(y ?? 2026, (m ?? 1) - 1, d ?? 1),
  };
}

/* ---------- 7-day punch card ---------- */

export async function recordPunchTier(
  username: string,
  dateKey: string,
  tiltDeg: number
): Promise<void> {
  if (!username || username === 'anonymous') return;
  const key = punchKey(username);
  await redis.hSet(key, { [dateKey]: getPunchTier(tiltDeg) });
  // Keep the hash small: drop entries older than the visible window.
  const cutoff = shiftDateKey(getUtcDateKey(0), -(PUNCH_DAYS + 7));
  const all = await redis.hGetAll(key);
  const stale = Object.keys(all).filter((k) => isValidDayKey(k) && k < cutoff);
  if (stale.length > 0) await redis.hDel(key, stale);
}

export async function readPunchCard(username: string): Promise<PunchCardSlot[]> {
  const todayKey = getUtcDateKey(0);
  const keys: string[] = [];
  for (let i = PUNCH_DAYS - 1; i >= 0; i--) keys.push(shiftDateKey(todayKey, -i));

  if (!username || username === 'anonymous') {
    return keys.map((dateKey) => ({ dateKey, tier: 'none' as PunchTier }));
  }

  const stored = await redis.hGetAll(punchKey(username));
  return Promise.all(
    keys.map(async (dateKey) => {
      const saved = stored[dateKey];
      if (saved === 'gold' || saved === 'silver' || saved === 'pass' || saved === 'none') {
        return { dateKey, tier: saved };
      }
      // Backfill from saved blueprints so players with history see their streak.
      const raw = await redis.hGet(blueprintsHashKey(dateKey), username);
      if (!raw) return { dateKey, tier: 'none' as PunchTier };
      try {
        const bp = JSON.parse(raw) as GhostBlueprint;
        return { dateKey, tier: getPunchTier(Number(bp.tiltDeg)) };
      } catch {
        return { dateKey, tier: 'none' as PunchTier };
      }
    })
  );
}

/* ---------- Tip telemetry + placement histogram ---------- */

export async function recordTip(
  dayKey: string,
  side: 'left' | 'right',
  username: string
): Promise<boolean> {
  const perUser = await redis.hIncrBy(tipUserKey(dayKey), username.toLowerCase(), 1);
  if (perUser > MAX_TIPS_PER_USER_PER_DAY) return false;
  await redis.hIncrBy(tipsKey(dayKey), side, 1);
  return true;
}

function massWeight(block: { material: keyof typeof MATERIALS }): number {
  return Math.max(1, Math.round(MATERIALS[block.material].mass * 10));
}

export async function addBlocksToHistogram(
  dateKey: string,
  blocks: GhostBlueprint['blocks'],
  sign: 1 | -1 = 1
): Promise<void> {
  const delta = new Map<number, number>();
  for (const b of blocks) {
    const idx = binIndex(b.x);
    delta.set(idx, (delta.get(idx) ?? 0) + sign * massWeight(b));
  }
  for (const [idx, amount] of delta) {
    await redis.hIncrBy(massHistKey(dateKey), String(idx), amount);
  }
}

/**
 * Seeds a bell-curve placement histogram around the day's reference solution
 * and a plausible tumble split, once per day, so day-one players still see data.
 */
export async function ensureInsightSeeded(dateKey: string, puzzle: DailyPuzzle): Promise<void> {
  const seeded = await redis.get(insightSeedKey(dateKey));
  if (seeded === INSIGHT_SEED_VERSION) return;
  await redis.set(insightSeedKey(dateKey), INSIGHT_SEED_VERSION);

  const hash = hashSeed(`insight:${dateKey}`);
  const SEED_ARCHITECTS_COUNT = 96;
  const sigma = 0.55;
  const bins = new Map<number, number>();
  for (const ref of puzzle.referenceSolution) {
    const w = massWeight(ref);
    for (let i = 0; i < BIN_COUNT; i++) {
      const centre = BEAM_MIN_X + (i + 0.5) * BIN_WIDTH;
      const z = (centre - ref.x) / sigma;
      const amount = Math.round(SEED_ARCHITECTS_COUNT * w * Math.exp(-0.5 * z * z) * 0.35);
      if (amount > 0) bins.set(i, (bins.get(i) ?? 0) + amount);
    }
  }
  for (const [idx, amount] of bins) {
    await redis.hIncrBy(massHistKey(dateKey), String(idx), amount);
  }

  // Unloaded rigs tip toward the target; most tumbles go that way.
  const totalTips = 110 + (hash % 60);
  const towardTargetPct = 0.56 + ((hash >>> 8) % 15) / 100;
  const toward = Math.round(totalTips * towardTargetPct);
  const away = totalTips - toward;
  const targetIsRight = puzzle.targetSide === 'right';
  await redis.hIncrBy(tipsKey(dateKey), 'right', targetIsRight ? toward : away);
  await redis.hIncrBy(tipsKey(dateKey), 'left', targetIsRight ? away : toward);
}

export async function readInsight(dateKey: string): Promise<CommunityInsight | null> {
  const [tips, hist] = await Promise.all([
    redis.hGetAll(tipsKey(dateKey)),
    redis.hGetAll(massHistKey(dateKey)),
  ]);

  const left = Math.max(0, Number(tips.left) || 0);
  const right = Math.max(0, Number(tips.right) || 0);
  const totalTips = left + right;

  const density: number[] = Array.from({ length: BIN_COUNT }, (_, i) =>
    Math.max(0, Number(hist[String(i)]) || 0)
  );
  const peak = Math.max(...density);
  if (totalTips === 0 && peak === 0) return null;

  const tipSide: 'left' | 'right' | null =
    totalTips === 0 ? null : right >= left ? 'right' : 'left';
  const dominant = Math.max(left, right);

  return {
    tipSide,
    tipPct: totalTips === 0 ? 0 : Math.round((dominant / totalTips) * 100),
    totalTips,
    density: peak > 0 ? density.map((v) => Number((v / peak).toFixed(3))) : density,
    minX: BEAM_MIN_X,
    maxX: BEAM_MAX_X,
  };
}
