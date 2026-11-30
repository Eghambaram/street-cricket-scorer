import { useMemo } from 'react';
import { Crown } from 'lucide-react';
import { Spinner } from '@/components/common/Spinner';
import { useStatsSource } from '@/hooks/useStatsSource';
import { computeAwardsData, sortedCaptains } from '@/utils/awards';
import { cn } from '@/utils/cn';
import type { SavedTeam } from '@/types/player.types';
import type { Season } from '@/types/season.types';

interface Props {
  season?: Season;
  teams: SavedTeam[];
}

const MEDALS = ['🥇', '🥈', '🥉'];

/** Captain table: wins, losses, ties and win % for everyone who led a side in scope. */
export function CaptainsView({ season, teams }: Props) {
  const { raw, roster } = useStatsSource(teams);
  const captains = useMemo(
    () => (raw ? sortedCaptains(computeAwardsData({ ...raw, roster, season })) : null),
    [raw, roster, season],
  );

  if (!captains) return <div className="flex justify-center py-12"><Spinner /></div>;

  if (captains.length === 0) {
    return (
      <div className="text-center py-14 px-8">
        <p className="text-4xl select-none">👑</p>
        <p className="text-white font-bold mt-3">No captains recorded yet</p>
        <p className="text-muted text-sm mt-1 leading-relaxed">
          Pick a captain when setting up a match, or start from the Squad generator — it picks captains fairly.
        </p>
      </div>
    );
  }

  // Ranks shared on equal wins and win %
  const rankOf = (i: number): number => {
    if (i === 0) return 1;
    const [a, b] = [captains[i - 1], captains[i]];
    return a.captainWins === b.captainWins && a.captainWinPct === b.captainWinPct ? rankOf(i - 1) : i + 1;
  };

  return (
    <div className="px-4 space-y-2">
      <div className="flex items-center justify-between px-1 pb-1">
        <p className="text-muted text-[11px] font-bold uppercase tracking-wider">
          {captains.length} captain{captains.length !== 1 ? 's' : ''} · {season?.name ?? 'all matches'}
        </p>
        <p className="text-muted/60 text-[10px]">Most wins, then win %</p>
      </div>
      {captains.map((c, i) => {
        const rank = rankOf(i);
        const pct = Math.round(c.captainWinPct ?? 0);
        return (
          <div
            key={c.playerId}
            className={cn(
              'flex items-center gap-3 px-3.5 py-3 rounded-2xl bg-pitch-light',
              rank === 1 && 'border border-gold/30 bg-gradient-to-r from-gold/10 to-transparent',
            )}
          >
            <span className="w-7 text-center text-sm font-black shrink-0">
              {rank <= 3 ? MEDALS[rank - 1] : <span className="text-muted/60">{rank}</span>}
            </span>
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-1.5">
                {rank === 1 && <Crown size={13} className="text-gold shrink-0" />}
                <p className={cn('text-sm font-bold truncate', rank === 1 ? 'text-gold' : 'text-white')}>{c.playerName}</p>
              </div>
              <p className="text-muted text-[11px] mt-0.5">
                <span className="text-safe font-semibold">{c.captainWins}W</span>
                <span className="mx-1 opacity-40">·</span>
                <span className="text-wicket font-semibold">{c.captainLosses}L</span>
                {c.captainTies > 0 && <><span className="mx-1 opacity-40">·</span>{c.captainTies}T</>}
                <span className="mx-1 opacity-40">·</span>
                {c.captainMatches} match{c.captainMatches !== 1 ? 'es' : ''}
                {c.captainWins > 0 && (
                  <span className="text-muted/60"> · {c.captainWinsBattingFirst} batting first, {c.captainWinsChasing} chasing</span>
                )}
              </p>
            </div>
            <div className="text-right shrink-0">
              <p className={cn('font-black text-lg leading-none tabular-nums', rank === 1 ? 'text-gold' : 'text-white')}>{pct}%</p>
              <p className="text-muted/60 text-[10px] mt-0.5">win rate</p>
            </div>
          </div>
        );
      })}
    </div>
  );
}
