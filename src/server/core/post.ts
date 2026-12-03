import { context, redis, reddit } from '@devvit/web/server';
import { generateDailyPuzzle, getUtcDateKey } from '../../shared/physics';
import type { CommunityRig } from '../../shared/api';

export const COMMUNITY_RIGS_KEY = 'cantilever:community_rigs';
export const POST_META_KEY = 'cantilever:post_meta';
export const PROMOTED_RIGS_KEY = 'cantilever:promoted_rigs';

export interface PostMeta {
  dateKey: string;
  featuredRig: CommunityRig | null;
}

export const SEED_COMMUNITY_RIGS: CommunityRig[] = [
  {
    id: 'rig-seed-1',
    title: 'Skywalk Pier',
    author: 'Arch_Mies',
    pivotX: -0.6,
    targetSide: 'right',
    targetX: 3.4,
    fixedLoadX: -3.2,
    fixedLoadMass: 2.6,
    verifiedBlocks: [
      { blockId: 'blk-1', material: 'cedar', x: 3.0, tier: 0 },
      { blockId: 'blk-4', material: 'rubber', x: 0.7, tier: 0 },
    ],
    verifiedTiltDeg: 0.12,
    createdAt: '2026-11-19T00:00:00.000Z',
    votes: 14,
  },
  {
    id: 'rig-seed-2',
    title: 'Heavy Overhang',
    author: 'RamsDraft',
    pivotX: 0.8,
    targetSide: 'left',
    targetX: -3.5,
    fixedLoadX: 3.5,
    fixedLoadMass: 3.4,
    verifiedBlocks: [
      { blockId: 'blk-1', material: 'cedar', x: -3.2, tier: 0 },
      { blockId: 'blk-4', material: 'rubber', x: -1.6, tier: 0 },
    ],
    verifiedTiltDeg: 0.18,
    createdAt: '2026-11-19T01:00:00.000Z',
    votes: 9,
  },
];

export function rigVotesKey(rigId: string): string {
  return `cantilever:rig_votes:${rigId}`;
}

export async function ensureSeededCommunityRigs(): Promise<void> {
  const existing = await redis.hLen(COMMUNITY_RIGS_KEY);
  if (existing > 0) return;
  const entries: Record<string, string> = {};
  for (const rig of SEED_COMMUNITY_RIGS) {
    entries[rig.id] = JSON.stringify(rig);
  }
  await redis.hSet(COMMUNITY_RIGS_KEY, entries);
}

export async function enrichRigWithVotes(
  rig: CommunityRig,
  username: string
): Promise<CommunityRig> {
  const baseVotes = typeof rig.votes === 'number' ? rig.votes : 1;
  const voteMap = await redis.hGetAll(rigVotesKey(rig.id));
  const extraVotes = Object.values(voteMap).filter((v) => v === '1').length;
  const hasVoted = username !== 'anonymous' && voteMap[username.toLowerCase()] === '1';
  return {
    ...rig,
    votes: baseVotes + extraVotes,
    hasVoted,
  };
}

export async function getPostMeta(postId: string | undefined): Promise<PostMeta | null> {
  if (!postId) return null;
  const raw = await redis.hGet(POST_META_KEY, postId);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<PostMeta>;
    if (parsed.dateKey && /^\d{4}-\d{2}-\d{2}$/.test(parsed.dateKey)) {
      return {
        dateKey: parsed.dateKey,
        featuredRig: parsed.featuredRig ?? null,
      };
    }
    return null;
  } catch {
    return null;
  }
}

export async function pickTopCommunityRigForPromotion(
  onlyUserAuthored = false
): Promise<CommunityRig | null> {
  await ensureSeededCommunityRigs();
  const [rawRigs, promotedMap] = await Promise.all([
    redis.hGetAll(COMMUNITY_RIGS_KEY),
    redis.hGetAll(PROMOTED_RIGS_KEY),
  ]);

  const parsed: CommunityRig[] = [];
  for (const val of Object.values(rawRigs)) {
    try {
      const rig = JSON.parse(val) as CommunityRig;
      if (rig && rig.id && rig.title) {
        parsed.push(rig);
      }
    } catch {
      // Skip malformed entry
    }
  }

  const enriched = await Promise.all(parsed.map((r) => enrichRigWithVotes(r, 'anonymous')));
  enriched.sort((a, b) => b.votes - a.votes || b.createdAt.localeCompare(a.createdAt));

  const unpromoted = enriched.filter((r) => !promotedMap[r.id]);
  const userAuthored = unpromoted.filter((r) => !r.id.startsWith('rig-seed-'));

  if (userAuthored.length > 0) {
    return userAuthored[0] ?? null;
  }
  if (onlyUserAuthored) {
    return null;
  }
  return unpromoted[0] ?? enriched[0] ?? null;
}

export interface CreatePostOptions {
  dateKey?: string;
  promoteCommunityPick?: boolean;
  onlyIfUserAuthored?: boolean;
}

export const createPost = async (options: CreatePostOptions = {}) => {
  const dateKey = options.dateKey ?? getUtcDateKey(0);
  const basePuzzle = generateDailyPuzzle(dateKey);
  const dayTag = String(basePuzzle.dayNumber).padStart(2, '0');

  let featuredRig: CommunityRig | null = null;
  if (options.promoteCommunityPick) {
    featuredRig = await pickTopCommunityRigForPromotion(Boolean(options.onlyIfUserAuthored));
  }

  const title = featuredRig
    ? `CANTILEVER #${dayTag} — ${featuredRig.title} · COMMUNITY PICK by u/${featuredRig.author}`
    : `CANTILEVER #${dayTag} — ${basePuzzle.title}${
        basePuzzle.modifierLabel ? ` · ${basePuzzle.modifierLabel}` : ' · Daily Physics Rig'
      }`;

  const post = await reddit.submitCustomPost({ title });

  const meta: PostMeta = { dateKey, featuredRig };
  await redis.hSet(POST_META_KEY, { [post.id]: JSON.stringify(meta) });

  if (featuredRig) {
    await redis.hSet(PROMOTED_RIGS_KEY, { [featuredRig.id]: dateKey });
    if (context.subredditName && !featuredRig.id.startsWith('rig-seed-')) {
      try {
        await reddit.setUserFlair({
          subredditName: context.subredditName,
          username: featuredRig.author,
          text: `CANTILEVER · Featured Creator`,
        });
      } catch (err) {
        console.warn('Creator flair update skipped:', err);
      }
    }
  }

  return post;
};