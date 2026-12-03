import { Hono } from 'hono';
import type { UiResponse } from '@devvit/web/shared';
import { context } from '@devvit/web/server';
import { getUtcDateKey } from '../../shared/physics';
import { createPost } from '../core/post';

export const menu = new Hono();

menu.post('/post-create', async (c) => {
  try {
    const post = await createPost({ dateKey: getUtcDateKey(0) });
    return c.json<UiResponse>(
      {
        navigateTo: `https://reddit.com/r/${context.subredditName}/comments/${post.id}`,
      },
      200
    );
  } catch (error) {
    console.error(`Error creating daily post: ${error}`);
    return c.json<UiResponse>({ showToast: 'Failed to create daily post' }, 400);
  }
});

menu.post('/post-archive-prev', async (c) => {
  try {
    const post = await createPost({ dateKey: getUtcDateKey(-1) });
    return c.json<UiResponse>(
      {
        navigateTo: `https://reddit.com/r/${context.subredditName}/comments/${post.id}`,
      },
      200
    );
  } catch (error) {
    console.error(`Error creating archive post: ${error}`);
    return c.json<UiResponse>({ showToast: 'Failed to create archive post' }, 400);
  }
});

menu.post('/post-promote-rig', async (c) => {
  try {
    const post = await createPost({
      dateKey: getUtcDateKey(1),
      promoteCommunityPick: true,
      onlyIfUserAuthored: false,
    });
    return c.json<UiResponse>(
      {
        navigateTo: `https://reddit.com/r/${context.subredditName}/comments/${post.id}`,
      },
      200
    );
  } catch (error) {
    console.error(`Error promoting community rig: ${error}`);
    return c.json<UiResponse>({ showToast: 'Failed to promote community rig' }, 400);
  }
});