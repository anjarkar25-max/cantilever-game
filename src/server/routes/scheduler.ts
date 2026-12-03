import { Hono } from 'hono';
import { context, redis } from '@devvit/web/server';
import { getUtcDateKey } from '../../shared/physics';
import { createPost } from '../core/post';

export const scheduler = new Hono();

scheduler.post('/daily-post', async (c) => {
  const dateKey = getUtcDateKey(0);
  const postedKey = `cantilever:daily_posted:${dateKey}`;

  try {
    const existingPostId = await redis.get(postedKey);
    if (existingPostId) {
      return c.json({ status: 'skipped', dateKey, postId: existingPostId }, 200);
    }

    // Automatically promote an unpromoted user-authored Community Rig if one is waiting;
    // otherwise publish today's deterministic daily modifier puzzle.
    const post = await createPost({
      dateKey,
      promoteCommunityPick: true,
      onlyIfUserAuthored: true,
    });

    await redis.set(postedKey, post.id);
    console.log(
      `Scheduled daily CANTILEVER post ${post.id} created in r/${context.subredditName} for ${dateKey}`
    );

    return c.json({ status: 'ok', dateKey, postId: post.id }, 200);
  } catch (error) {
    console.error('Scheduled daily-post failed:', error);
    return c.json(
      {
        status: 'error',
        message: error instanceof Error ? error.message : 'Failed to create scheduled post',
      },
      500
    );
  }
});