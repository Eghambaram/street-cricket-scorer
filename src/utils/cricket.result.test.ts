import { describe, expect, it } from 'vitest';
import { computeMatchResult, describeDelivery } from '@/utils/cricket';
import type { Delivery } from '@/types/delivery.types';
import type { Innings, Match } from '@/types/match.types';
import type { InningsStats } from '@/types/delivery.types';

const match = {
  teams: [
    { id: 'A', name: 'Team A', players: [] },
    { id: 'B', name: 'Team B', players: [] },
  ],
  config: { overs: 5, ballsPerOver: 6, playersPerSide: 6, teamSizes: { A: 6, B: 7 }, ballType: 'tennis', isSinglePlayerMode: false },
} as unknown as Match;
const inn2 = { battingTeamId: 'B', bowlingTeamId: 'A' } as Innings;
const stats = (totalRuns: number, wickets: number) => ({ totalRuns, wickets }) as InningsStats;

describe('computeMatchResult', () => {
  it('chasing side wins by wickets left (uses its own squad size)', () => {
    expect(computeMatchResult(match, inn2, 48, stats(52, 4))).toEqual({ winnerId: 'B', margin: 3, marginType: 'wickets', resultText: 'Team B won by 3 wickets' });
  });
  it('defending side wins by runs', () => {
    expect(computeMatchResult(match, inn2, 48, stats(40, 7))).toMatchObject({ winnerId: 'A', margin: 8, resultText: 'Team A won by 8 runs' });
  });
  it('level scores are a tie', () => {
    expect(computeMatchResult(match, inn2, 48, stats(48, 2))).toMatchObject({ winnerId: null, marginType: 'tie', resultText: 'Match Tied' });
  });
});

describe('describeDelivery', () => {
  const names: Record<string, string> = { a: 'Arun', b: 'Babu' };
  const nameOf = (id: string) => names[id] ?? id;
  const d = (over: Partial<Delivery>): Delivery => ({
    id: 'x', inningsId: 'i', overIndex: 0, ballIndex: 0, deliverySequence: 0, batsmanId: 'a', bowlerId: 'b',
    runs: 0, extras: { wide: 0, noBall: 0, bye: 0, legBye: 0 }, totalRuns: 0, timestamp: 0, ...over,
  });
  it('describes the winning ball the way the scorer sees it', () => {
    expect(describeDelivery(d({ runs: 6, totalRuns: 6 }), nameOf)).toBe('6 runs by Arun');
    expect(describeDelivery(d({ runs: 1, totalRuns: 1 }), nameOf)).toBe('1 run by Arun');
    expect(describeDelivery(d({ extras: { wide: 3, noBall: 0, bye: 0, legBye: 0 }, totalRuns: 3 }), nameOf)).toBe('Wide + 2');
    expect(describeDelivery(d({ extras: { wide: 0, noBall: 0, bye: 2, legBye: 0 }, totalRuns: 2 }), nameOf)).toBe('2 byes');
    expect(describeDelivery(d({ wicket: { type: 'run_out', runOutBatsmanId: 'b' }, runs: 1, totalRuns: 1 }), nameOf)).toBe('Babu out (run out) · 1 run');
  });
});
