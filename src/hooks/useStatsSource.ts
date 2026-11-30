import { useEffect, useMemo, useState } from 'react';
import { getAllMatches } from '@/db/repos/matchRepo';
import { getAllInnings } from '@/db/repos/inningsRepo';
import { getAllDeliveries } from '@/db/repos/playerRepo';
import type { RosterPlayer } from '@/utils/awards';
import type { Delivery } from '@/types/delivery.types';
import type { Innings, Match } from '@/types/match.types';
import type { SavedTeam } from '@/types/player.types';

export interface StatsSource { matches: Match[]; innings: Innings[]; deliveries: Delivery[] }

/** All match data plus the de-duplicated club roster, for the awards / captains views. */
export function useStatsSource(teams: SavedTeam[]) {
  const [raw, setRaw] = useState<StatsSource | null>(null);

  useEffect(() => {
    let alive = true;
    Promise.all([getAllMatches(), getAllInnings(), getAllDeliveries()]).then(([matches, innings, deliveries]) => {
      if (alive) setRaw({ matches, innings, deliveries });
    });
    return () => { alive = false; };
  }, []);

  // One entry per club player (the same person can be saved in several squads)
  const roster: RosterPlayer[] = useMemo(() => [
    ...new Map(teams.flatMap((t) => t.players.map((p) => [p.id, { id: p.id, name: p.name }] as const))).values(),
  ], [teams]);

  return { raw, roster };
}
