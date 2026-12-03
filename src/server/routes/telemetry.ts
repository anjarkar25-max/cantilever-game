import { Hono } from 'hono';
import { telemetry } from '@devvit/analytics/server/reddit';

export const telemetryRoutes = new Hono();

type ProgressBody = Parameters<typeof telemetry.journeyProgress>[0];
type InteractionBody = Parameters<typeof telemetry.journeyInteraction>[0];
type EndBody = Parameters<typeof telemetry.endJourney>[0];

telemetryRoutes.post('/journey/app-ready', async (c) => {
  try {
    const res = await telemetry.appReady();
    return c.json(res);
  } catch (err) {
    console.warn('Journeys appReady skipped:', err);
    return c.json({
      receipt: { status: 'JOURNEY_RECEIPT_UNSPECIFIED', message: 'Fallback receipt' },
    });
  }
});

telemetryRoutes.post('/journey/start', async (c) => {
  try {
    const res = await telemetry.startJourney();
    return c.json(res);
  } catch (err) {
    console.warn('Journeys start skipped:', err);
    return c.json({
      journeyId: '',
      receipt: { status: 'JOURNEY_RECEIPT_UNSPECIFIED', message: 'Fallback receipt' },
    });
  }
});

telemetryRoutes.post('/journey/progress', async (c) => {
  try {
    const body = (await c.req.json()) as ProgressBody;
    const res = await telemetry.journeyProgress(body);
    return c.json(res);
  } catch (err) {
    console.warn('Journeys progress skipped:', err);
    return c.json({
      receipt: { status: 'JOURNEY_RECEIPT_UNSPECIFIED', message: 'Fallback receipt' },
    });
  }
});

telemetryRoutes.post('/journey/interaction', async (c) => {
  try {
    const body = (await c.req.json()) as InteractionBody;
    const res = await telemetry.journeyInteraction(body);
    return c.json(res);
  } catch (err) {
    console.warn('Journeys interaction skipped:', err);
    return c.json({
      receipt: { status: 'JOURNEY_RECEIPT_UNSPECIFIED', message: 'Fallback receipt' },
    });
  }
});

telemetryRoutes.post('/journey/end', async (c) => {
  try {
    const body = (await c.req.json()) as EndBody;
    const res = await telemetry.endJourney(body);
    return c.json(res);
  } catch (err) {
    console.warn('Journeys end skipped:', err);
    return c.json({
      receipt: { status: 'JOURNEY_RECEIPT_UNSPECIFIED', message: 'Fallback receipt' },
    });
  }
});