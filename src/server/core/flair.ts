import { redis, reddit } from '@devvit/web/server';
import { GOLD_TOLERANCE_DEG } from '../../shared/physics';

export type FlairTier = 'apprentice' | 'streak' | 'gold';

export type FlairPlan = {
  tier: FlairTier;
  text: string;
  backgroundColor: string;
  textColor: 'dark' | 'light';
};

const TIER_RANK: Record<FlairTier, number> = { apprentice: 1, streak: 2, gold: 3 };
const MIN_STREAK_FOR_FLAIR = 3;

function flairKey(username: string): string {
  return `cantilever:flair:${username.toLowerCase()}`;
}

/** Picks the flair a solve has earned. Reddit only accepts 'dark' or 'light' text colours. */
export function planFlair(tiltDeg: number, streak: number): FlairPlan {
  if (tiltDeg <= GOLD_TOLERANCE_DEG) {
    return {
      tier: 'gold',
      text: '0.01\u00B0 Newton Fellow',
      backgroundColor: '#d4a843',
      textColor: 'dark',
    };
  }
  if (streak >= MIN_STREAK_FOR_FLAIR) {
    return {
      tier: 'streak',
      text: `${streak}-Day Architect`,
      backgroundColor: '#1e3a2f',
      textColor: 'light',
    };
  }
  return {
    tier: 'apprentice',
    text: 'Apprentice Architect',
    backgroundColor: '#1a2232',
    textColor: 'light',
  };
}

/**
 * Awards an earned user flair. Never throws and never downgrades: a stored higher tier
 * (or an equal streak tier with a longer or equal streak) is kept. Returns the flair text
 * only when a flair was actually granted or upgraded.
 */
export async function awardFlair(args: {
  subredditName: string | undefined;
  username: string | undefined;
  tiltDeg: number;
  streak: number;
}): Promise<string | undefined> {
  const { subredditName, username } = args;
  if (!subredditName || !username) return undefined;
  try {
    const plan = planFlair(args.tiltDeg, args.streak);
    const prev = await redis.hGetAll(flairKey(username));
    const prevTier = prev.tier;
    const prevRank =
      prevTier === 'apprentice' || prevTier === 'streak' || prevTier === 'gold'
        ? TIER_RANK[prevTier]
        : 0;
    const prevStreak = Number(prev.streak ?? 0) || 0;
    const rank = TIER_RANK[plan.tier];
    if (prevRank > rank) return undefined;
    if (prevRank === rank && (plan.tier !== 'streak' || args.streak <= prevStreak)) {
      return undefined;
    }
    await reddit.setUserFlair({
      subredditName,
      username,
      text: plan.text,
      backgroundColor: plan.backgroundColor,
      textColor: plan.textColor,
    });
    await redis.hSet(flairKey(username), { tier: plan.tier, streak: String(args.streak) });
    return plan.text;
  } catch (err) {
    console.warn('Flair skipped:', err);
    return undefined;
  }
}
