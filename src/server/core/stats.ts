import { redis } from '@devvit/web/server';
import type { CommunityInsight, GlobalStats } from '../../shared/api';
import { GOLD_TOLERANCE_DEG, MATERIALS, type MaterialType } from '../../shared/physics';

const GLOBAL_KEY = 'cantilever:global_stats';
const FEED_KEY = 'cantilever:recent_feed';
const FEED_MAX = 15;

// Floor values written once, only when the keys are brand-new (hSetNX never overwrites).
// Mass is stored in deci-kg so it can use integer hIncrBy.
const BASELINE_MASS_DECI_KG = 124_800;
const BASELINE_SOLVES = 240;
const BASELINE_GOLDS = 36;
const BASELINE_DAILY_SOLVES = 15;

function dailyKey(dateKey: string): string {
  return `cantilever:daily_stats:${dateKey}`;
}

async function ensureBaselines(dateKey: string): Promise<void> {
  await Promise.all([
    redis.hSetNX(GLOBAL_KEY, 'massDeciKg', String(BASELINE_MASS_DECI_KG)),
    redis.hSetNX(GLOBAL_KEY, 'solves', String(BASELINE_SOLVES)),
    redis.hSetNX(GLOBAL_KEY, 'golds', String(BASELINE_GOLDS)),
    redis.hSetNX(dailyKey(dateKey), 'solves', String(BASELINE_DAILY_SOLVES)),
  ]);
}

/**
 * Devvit Redis has no list commands, so the capped "list" (LTRIM-style, 15 items)
 * is a sorted set scored by time and trimmed to the newest FEED_MAX members.
 */
export async function pushFeedEvent(text: string): Promise<void> {
  const now = Date.now();
  const member = `${now}|${Math.random().toString(36).slice(2, 7)}|${text}`;
  await redis.zAdd(FEED_KEY, { member, score: now });
  const size = await redis.zCard(FEED_KEY);
  if (size > FEED_MAX) {
    await redis.zRemRangeByRank(FEED_KEY, 0, size - FEED_MAX - 1);
  }
}

async function readFeed(): Promise<string[]> {
  const rows = await redis.zRange(FEED_KEY, 0, FEED_MAX - 1, { by: 'rank', reverse: true });
  return rows
    .map((row) => row.member.split('|').slice(2).join('|'))
    .filter((text) => text.length > 0);
}

export function isMaterialType(value: unknown): value is MaterialType {
  return typeof value === 'string' && Object.hasOwn(MATERIALS, value);
}

export function formatMassKg(mass: number): string {
  return `${Number(mass.toFixed(1))}kg`;
}

export async function recordSolveStats(args: {
  dateKey: string;
  username: string | null;
  tiltDeg: number;
  blocks: { material: MaterialType }[];
  isFirstSolveOfDay: boolean;
  wasGold: boolean;
}): Promise<void> {
  const { dateKey, username, tiltDeg, blocks, isFirstSolveOfDay, wasGold } = args;
  const isGold = tiltDeg <= GOLD_TOLERANCE_DEG;
  await ensureBaselines(dateKey);

  if (isFirstSolveOfDay) {
    const massDeci = blocks.reduce(
      (sum, b) => sum + Math.round(MATERIALS[b.material].mass * 10),
      0
    );
    await Promise.all([
      redis.hIncrBy(GLOBAL_KEY, 'massDeciKg', massDeci),
      redis.hIncrBy(GLOBAL_KEY, 'solves', 1),
      redis.hIncrBy(dailyKey(dateKey), 'solves', 1),
    ]);
  }
  if (isGold && !wasGold) {
    await redis.hIncrBy(GLOBAL_KEY, 'golds', 1);
  }

  if (username) {
    const tilt = `${tiltDeg.toFixed(2)}°`;
    await pushFeedEvent(
      isGold ? `u/${username} locked ${tilt} GOLD` : `u/${username} balanced at ${tilt}`
    );
  }
}

export async function recordTipFeed(username: string, material: MaterialType): Promise<void> {
  const spec = MATERIALS[material];
  await pushFeedEvent(
    `u/${username} tipped ${spec.shortLabel} ${formatMassKg(spec.mass)} off the edge`
  );
}

export async function readGlobalStats(
  dateKey: string,
  insight: CommunityInsight | null
): Promise<GlobalStats> {
  await ensureBaselines(dateKey);
  const [global, daily, feed] = await Promise.all([
    redis.hGetAll(GLOBAL_KEY),
    redis.hGetAll(dailyKey(dateKey)),
    readFeed(),
  ]);
  const solves = Math.max(0, Number(global.solves) || 0);
  const golds = Math.max(0, Number(global.golds) || 0);
  const recentFeed = [...feed];
  if (insight?.tipSide && insight.totalTips > 0) {
    recentFeed.push(`${insight.tipPct}% of architects over-weighted ${insight.tipSide} today`);
  }
  return {
    totalMassBalancedKg: Math.round((Number(global.massDeciKg) || 0) / 10),
    solvesToday: Math.max(0, Number(daily.solves) || 0),
    goldRatePct: solves === 0 ? 0 : Math.min(100, Math.round((golds / solves) * 100)),
    recentFeed: recentFeed.slice(0, FEED_MAX + 1),
  };
}
