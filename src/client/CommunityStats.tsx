import React, { useEffect, useState } from 'react';
import type { GlobalStats } from '../shared/api';

const SLATE_BG = '#171d27';
const SLATE_BORDER = 'rgba(224, 176, 79, 0.35)';
const BRASS = '#e0b04f';
const SLATE_TEXT = '#c9d1dc';

/** Slim dark-slate & brass counter strip: TOTAL MASS BALANCED · SOLVES TODAY · GOLD RATE. */
export const GlobalCounterStrip = ({
  stats,
}: {
  stats: GlobalStats | null | undefined;
}): React.JSX.Element | null => {
  if (!stats) return null;
  const items: [string, string][] = [
    ['TOTAL MASS BALANCED', `${stats.totalMassBalancedKg.toLocaleString()} kg`],
    ['SOLVES TODAY', stats.solvesToday.toLocaleString()],
    ['GOLD RATE', `${stats.goldRatePct}%`],
  ];
  return (
    <div
      className="tabular-mono flex w-full max-w-full flex-wrap items-center justify-center gap-x-1.5 gap-y-0.5 rounded border px-2 py-1 text-[8.5px] leading-tight tracking-[0.04em] sm:text-[10px]"
      style={{ backgroundColor: SLATE_BG, borderColor: SLATE_BORDER, color: SLATE_TEXT }}
      aria-label="Global engineering stats"
    >
      {items.map(([label, value], i) => (
        <React.Fragment key={label}>
          {i > 0 && (
            <span aria-hidden style={{ color: BRASS }}>
              ·
            </span>
          )}
          <span className="whitespace-nowrap">
            {label}: <span style={{ color: BRASS, fontWeight: 700 }}>{value}</span>
          </span>
        </React.Fragment>
      ))}
    </div>
  );
};

/** Single-line brass ticker that crossfades through the recent subreddit events every 4s. */
export const LiveTicker = ({
  feed,
}: {
  feed: string[] | null | undefined;
}): React.JSX.Element | null => {
  const [index, setIndex] = useState(0);
  const [visible, setVisible] = useState(true);
  const count = feed?.length ?? 0;

  useEffect(() => {
    if (count < 2) return;
    let swap = 0;
    const timer = window.setInterval(() => {
      setVisible(false);
      swap = window.setTimeout(() => {
        setIndex((i) => (i + 1) % count);
        setVisible(true);
      }, 350);
    }, 4000);
    return () => {
      window.clearInterval(timer);
      window.clearTimeout(swap);
    };
  }, [count]);

  if (!feed || count === 0) return null;
  const text = feed[index % count] ?? feed[0] ?? '';

  return (
    <div
      className="tabular-mono flex w-full max-w-full items-center gap-1.5 overflow-hidden rounded border px-2 py-1 text-[9.5px] leading-tight sm:text-[10.5px]"
      style={{ backgroundColor: SLATE_BG, borderColor: SLATE_BORDER, color: BRASS }}
      role="status"
      aria-live="off"
    >
      <span
        aria-hidden
        className="inline-block h-1.5 w-1.5 shrink-0 rounded-full"
        style={{ backgroundColor: BRASS }}
      />
      <span className="shrink-0 font-bold tracking-[0.12em]">LIVE</span>
      <span
        className="min-w-0 flex-1 truncate"
        style={{ opacity: visible ? 1 : 0, transition: 'opacity 350ms ease' }}
      >
        {text}
      </span>
    </div>
  );
};
