# CANTILEVER

A daily 60Hz Newtonian physics puzzle built natively for Reddit with **Devvit Web**, **React**, **TypeScript**, **Hono**, and **Redis**.

Play today's rig on **[r/CantileverGame](https://www.reddit.com/r/CantileverGame/)**.

## How to Play
1. **Read the Rig:** Each UTC day unlocks a deterministic cantilever challenge (asymmetric fulcrums, fixed concrete piers, no-build exclusion zones, crosswind gusts, or a rolling steel ballast) introduced by Sir Isaac Newton.
2. **Drag & Balance:** Drag up to 5 physical materials (`CDR`, `BRS`, `IRN`, `DMP`, `LED`) onto the beam to cross the dashed **REACH** line and center the carpenter's spirit bubble.
3. **Hold Equilibrium:** Keep net torque near zero (`±1.5°`, or chase `±0.05°` **GOLD**) for **2.5 seconds** without tilting past material friction limits.
4. **Share, Watch & Duel:** Certify your Blueprint Receipt, post it straight to the Reddit comments, inspect community ghost overlays, click **`▶ WATCH #1`** for an animated block-by-block replay, or enter **`DUEL #1`** to beat the daily leader.

## Key Features
* **Deterministic 60Hz Physics (`src/shared/physics.ts`):** Real-time torque (`∑τ = Iα`), moment of inertia, rolling steel ballast dynamics, crosswind gusts, magnetic iron stacking, rubber damping/chocking, and gravity sliding/tumbling.
* **Native Reddit Loop (`src/server/routes/api.ts`):** Redis-backed leaderboards with personal-best protection, verified daily streaks, automatic user flair awards, Devvit Realtime solve pulses, one-tap formatted comment blueprints, and a 00:00 UTC daily post scheduler.
* **Creator Studio (`src/client/game.tsx`):** Design custom cantilever rigs, pass a live solver proof check, and let the community upvote top rigs into future daily posts.
* **Procedural Audio & Drafting Themes (`src/client/audio.ts`, `src/client/NewtonChalk.tsx`):** Synthesized Web Audio sound effects (harpsichord ticks, magnetic lock chimes, ballast clinks, wood creaks) and Light/Dark architectural drafting themes.

## Tech Stack
* **Platform:** Reddit Devvit Web (`@devvit/web`, `@devvit/analytics`)
* **Frontend:** React, TypeScript, Tailwind CSS, SVG 60Hz viewport, Web Audio API
* **Backend:** Hono server routes, Devvit Redis, Devvit Realtime, Devvit Scheduler

## Local Development

~~~bash
npm install
npm run test:types
npm run build
npx devvit upload
~~~
