import { describe, expect, it } from 'vitest';
import ExcelJS from 'exceljs';
import { buildAwardsWorkbook } from '@/utils/awardsWorkbook';
import { computeAwards, SEASON_QUALIFICATION } from '@/utils/awards';
import type { AwardsData, MatchLogRow, PlayerTotals } from '@/types/awards.types';

const totals = (id: string, name: string, runs: number, wickets: number): PlayerTotals => ({
  playerId: id, playerName: name, matches: 1, innings: 1, runs, ballsFaced: 20, fours: 2, sixes: 1,
  highScore: runs, notOuts: 0, dismissals: 1, wickets, maidens: 0, legalBallsBowled: 12, runsConceded: 15,
  bestWickets: wickets, bestRuns: 15, catches: 0, runouts: 0, stumpings: 0, dotBalls: 4, ducks: 0, extrasConceded: 1,
  battingAvg: runs, strikeRate: runs * 5, economy: 7.5, mvp: runs + 20 * wickets,
  highScoreNotOut: false, twentyFives: runs >= 25 ? 1 : 0, fifties: 0, bowlingInnings: 1, threeWicketHauls: wickets >= 3 ? 1 : 0,
  wides: 1, noBalls: 0, bowlingAvg: 15 / wickets, bowlingStrikeRate: 12 / wickets,
  captainMatches: id === 'a' ? 1 : 0, captainWins: id === 'a' ? 1 : 0, captainLosses: 0, captainTies: 0,
  captainWinsBattingFirst: id === 'a' ? 1 : 0, captainWinsChasing: 0, captainWinPct: id === 'a' ? 100 : null,
});

const row = (id: string, name: string, runs: number, wickets: number): MatchLogRow => ({
  week: 1, date: Date.UTC(2026, 11, 2), matchId: 'm1', matchName: 'Match 1', playerId: id, playerName: name,
  teamName: 'Team A', result: 'Team A won', batted: true, runs, ballsFaced: 20, fours: 2, sixes: 1, notOut: false,
  wickets, legalBallsBowled: 12, maidens: 0, runsConceded: 15, catches: 0, runouts: 0, stumpings: 0, dotBalls: 4,
  duck: false, extrasConceded: 1, bowled: true, wides: 1, noBalls: 0,
  captainResult: id === 'a' ? 'won' : null, captainBattedFirst: id === 'a' ? true : null,
});

describe('buildAwardsWorkbook', () => {
  it('writes the tracker sheets with formulas, results and award winners', async () => {
    const t = [totals('a', 'Arun', 40, 1), totals('b', 'Babu', 25, 3)];
    const data: AwardsData = {
      rows: [row('a', 'Arun', 40, 1), row('b', 'Babu', 25, 3)],
      totals: t,
      awards: computeAwards(t, SEASON_QUALIFICATION),
      matchCount: 1,
      qualification: SEASON_QUALIFICATION,
      weeksWithMatches: [1],
    };
    const blob = await buildAwardsWorkbook({
      title: 'Season 1 Awards',
      scopeLabel: 'Season to date',
      data,
      weekByWeek: [{ week: 1, label: 'Week 1', awards: data.awards }],
    });

    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(await blob.arrayBuffer());
    expect(wb.worksheets.map((w) => w.name)).toEqual(['Start Here', 'Players', 'Match Log', 'Leaderboard', 'Batting', 'Bowling', 'Awards', 'Captains', 'Week by Week']);

    const batting = wb.getWorksheet('Batting')!;
    expect(batting.getCell('B4').value).toBe('Arun');   // most runs
    expect(batting.getCell('F4').value).toBe(40);
    expect(batting.getCell('I4').value).toBe('—');      // 20 balls is under the 30-ball bar
    expect(batting.getCell('M4').value).toBe(1);        // one 25+ score

    const bowling = wb.getWorksheet('Bowling')!;
    expect(bowling.getCell('B4').value).toBe('Babu');   // most wickets
    expect(bowling.getCell('E4').value).toBe('2.0');
    expect(bowling.getCell('I4').value).toBe('3/15');
    expect(bowling.getCell('J4').value).toBe(5);        // 15 runs ÷ 3 wickets
    expect(bowling.getCell('N4').value).toBe(1);        // a 3-wicket haul

    const captains = wb.getWorksheet('Captains')!;
    expect(captains.getCell('B4').value).toBe('Arun');
    expect(captains.getCell('D4').value).toBe(1);

    const players = wb.getWorksheet('Players')!;
    expect(players.getRow(3).values).toEqual([undefined, 'Player Name', 'Matches']);

    const log = wb.getWorksheet('Match Log')!;
    expect(log.getCell('D4').value).toBe('Arun');
    expect(log.getCell('K4').value).toBe(2); // 12 balls = 2.00 overs
    expect(log.getCell('U4').value).toBe('W'); // Arun captained and won

    const lb = wb.getWorksheet('Leaderboard')!;
    expect(lb.getCell('A4').value).toBe('Babu'); // ranked by MVP: 25 + 60 > 40 + 20
    const runs = lb.getCell('C4').value as { formula: string; result: number };
    expect(runs.formula).toContain("SUMIF('Match Log'!$D$4");
    expect(runs.result).toBe(25);

    const awards = wb.getWorksheet('Awards')!;
    expect(awards.getCell('B4').value).toBe('Run Machine');
    expect(awards.getCell('D4').value).toBe('Arun (40)');
    expect(awards.getCell('D11').value).toBe('Babu (3)');           // Wicket Hunter
    expect(awards.getCell('B19').value).toBe('Most Successful Captain');
    expect(awards.getCell('D19').value).toBe('Arun (1/1 won · 100%)');
    expect(awards.getCell('G20').value).toContain('Organizer pick'); // first special award
  });
});
