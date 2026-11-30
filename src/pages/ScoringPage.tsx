import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ClipboardList, MoreVertical } from 'lucide-react';
import { useTheme } from '@/hooks/useTheme';
import { Scoreboard } from '@/components/scoring/Scoreboard';
import { BatsmanPanel } from '@/components/scoring/BatsmanPanel';
import { BowlerPanel } from '@/components/scoring/BowlerPanel';
import { OverTracker } from '@/components/scoring/OverTracker';
import { BallButtons } from '@/components/scoring/BallButtons';
import { WicketModal } from '@/components/scoring/WicketModal';
import { ExtrasModal } from '@/components/scoring/ExtrasModal';
import { NewOverModal } from '@/components/scoring/NewOverModal';
import { InningsBreakModal } from '@/components/scoring/InningsBreakModal';
import { UndoBar } from '@/components/scoring/UndoBar';
import { BattingOrderPanel } from '@/components/scoring/BattingOrderPanel';
import { ChangeBatsmanModal } from '@/components/scoring/ChangeBatsmanModal';
import { ChangeBowlerModal } from '@/components/scoring/ChangeBowlerModal';
import { CloseInningsModal } from '@/components/scoring/CloseInningsModal';
import { CloseMatchModal } from '@/components/scoring/CloseMatchModal';
import { EventFlash } from '@/components/scoring/EventFlash';
import { Spinner } from '@/components/common/Spinner';
import { Modal } from '@/components/common/Modal';
import { Button } from '@/components/common/Button';
import { useScoring } from '@/hooks/useScoring';
import { useScoringStore } from '@/store/scoringStore';
import { useMatch } from '@/hooks/useMatch';
import { useTeams } from '@/hooks/useTeams';
import { useUIStore } from '@/store/uiStore';
import { buildRosterIndex } from '@/utils/roster';
import { getMatch } from '@/db/repos/matchRepo';
import { getMatchInnings, saveInnings } from '@/db/repos/inningsRepo';
import { getInningsDeliveries } from '@/db/repos/playerRepo';
import type { Innings, Match } from '@/types/match.types';
import type { DeliveryExtras, InningsStats, Wicket } from '@/types/delivery.types';
import {
  computeInningsStats, computeMatchResult, describeDelivery, getMaxWickets, getTeamSize, addPlayersToTeam,
} from '@/utils/cricket';
import { ConfirmResultModal } from '@/components/scoring/ConfirmResultModal';
import { formatScore } from '@/utils/format';
import { canContinueWithLoneBatter, getRemainingBatsmenCount } from '@/utils/inningsFlow';
import { v4 as uuid } from 'uuid';

type ExtrasType = 'wide' | 'no_ball' | 'bye' | 'leg_bye' | null;

export default function ScoringPage() {
  const { matchId } = useParams<{ matchId: string }>();
  const navigate = useNavigate();
  const { score, undo, loadInnings, finaliseInnings, rotateStrike, changeBatsman, changeBowler, retireHurt, recallRetiredBatsman, toggleFreeHit, innings, match, stats, deliveries, lastDelivery, clear, selectNextBatsman } = useScoring();
  const { upsertMatch } = useMatch();
  const { addToast } = useUIStore();
  // Club roster: late joiners who are regulars keep their roster id (stats count)
  const { teams: savedTeams, loadTeams } = useTeams();
  const roster = buildRosterIndex(savedTeams);
  useEffect(() => { loadTeams(); }, [loadTeams]);

  const [loading, setLoading] = useState(true);
  const [showWicket, setShowWicket] = useState(false);
  const [extrasType, setExtrasType] = useState<ExtrasType>(null);
  const [showNewOver, setShowNewOver] = useState(false);
  const [showInningsBreak, setShowInningsBreak] = useState(false);
  const [inn1Stats, setInn1Stats] = useState(stats);
  const [completedOverRuns, setCompletedOverRuns] = useState(0);
  const [completedOverWickets, setCompletedOverWickets] = useState(0);
  const [showPauseConfirm, setShowPauseConfirm] = useState(false);
  const [changeBatsmanPosition, setChangeBatsmanPosition] = useState<0 | 1 | null>(null);
  const [changeBatsmanContext, setChangeBatsmanContext] = useState<'post_wicket' | 'voluntary'>('voluntary');
  const [showChangeBowler, setShowChangeBowler] = useState(false);
  const [showMenu, setShowMenu] = useState(false);
  const [showCloseInnings, setShowCloseInnings] = useState(false);
  const [showCloseMatch, setShowCloseMatch] = useState(false);
  const [showInningsSettings, setShowInningsSettings] = useState(false);
  const [settingsOvers, setSettingsOvers] = useState('');
  const [settingsLastManStands, setSettingsLastManStands] = useState(false);
  // Late-joining players staged in Innings Settings, keyed by team id; applied on Save.
  const [settingsNewPlayers, setSettingsNewPlayers] = useState<Record<string, string[]>>({});
  const [settingsPlayerDrafts, setSettingsPlayerDrafts] = useState<Record<string, string>>({});
  // A ball ended the match; the result waits for the scorer's confirmation
  const [pendingResult, setPendingResult] = useState<{ reason: 'target_achieved' | 'all_out' | 'overs_complete'; stats: InningsStats } | null>(null);
  const [resolvingResult, setResolvingResult] = useState(false);
  const [pendingInningsBreak, setPendingInningsBreak] = useState<{ match: Match; completedInnings: Innings } | null>(null);
  const { isDark, toggle: toggleTheme } = useTheme();

  useEffect(() => {
    if (!match) return;
    setSettingsOvers(String(match.config.overs));
    setSettingsLastManStands(match.rules.lastManStands);
    setSettingsNewPlayers({});
    setSettingsPlayerDrafts({});
  }, [match]);

  const stageNewPlayer = (teamId: string) => {
    const team = match?.teams.find((t) => t.id === teamId);
    if (!team) return;
    const staged = settingsNewPlayers[teamId] ?? [];
    const name = (settingsPlayerDrafts[teamId] ?? '').trim() || `Player ${team.players.length + staged.length + 1}`;
    const taken = [...team.players.map((p) => p.name), ...staged].some((n) => n.toLowerCase() === name.toLowerCase());
    if (taken) {
      addToast(`${name} already in ${team.name}`, 'info');
      return;
    }
    setSettingsNewPlayers({ ...settingsNewPlayers, [teamId]: [...staged, name] });
    setSettingsPlayerDrafts({ ...settingsPlayerDrafts, [teamId]: '' });
  };

  const unstageNewPlayer = (teamId: string, index: number) => {
    setSettingsNewPlayers({
      ...settingsNewPlayers,
      [teamId]: (settingsNewPlayers[teamId] ?? []).filter((_, i) => i !== index),
    });
  };

  const closeInningsSettings = () => {
    setShowInningsSettings(false);
    setSettingsNewPlayers({});
    setSettingsPlayerDrafts({});
  };

  useEffect(() => {
    (async () => {
      if (!matchId) return;
      const m = await getMatch(matchId);
      if (!m) { navigate('/'); return; }
      const allInnings = await getMatchInnings(matchId);
      const activeInnings = allInnings.find((i) => i.status === 'active');
      const inn1 = allInnings.find((i) => i.inningsNumber === 1);
      const inn2 = allInnings.find((i) => i.inningsNumber === 2);
      if (!activeInnings) {
        if (m.status !== 'completed' && inn1?.status === 'completed' && !inn2) {
          const d = await getInningsDeliveries(inn1.id);
          setInn1Stats(computeInningsStats(d));
          setPendingInningsBreak({ match: m, completedInnings: inn1 });
          setShowInningsBreak(true);
          setLoading(false);
          return;
        }
        // 2nd innings ended by a ball but the result was never confirmed (app
        // closed on the sheet): reopen it so the scorer can confirm or undo.
        const unconfirmed = m.status !== 'completed' && inn2?.status === 'completed'
          && inn2.completedReason !== 'declared' && inn2.completedReason !== 'abandoned';
        if (!unconfirmed || !inn1 || !inn2) {
          navigate(`/match/${matchId}/summary`);
          return;
        }
      }
      const current = activeInnings ?? inn2!;
      let inn1Total = 0;
      if (current.inningsNumber === 2 && inn1) {
        const s1 = computeInningsStats(await getInningsDeliveries(inn1.id));
        inn1Total = s1.totalRuns;
        setInn1Stats(s1);
      }
      await loadInnings(m, current);
      // Re-show the confirm sheet for an unconfirmed match-ending ball
      if (current.inningsNumber === 2) {
        const s2 = computeInningsStats(await getInningsDeliveries(current.id));
        const ended = current.status === 'completed' || s2.totalRuns > inn1Total;
        if (ended) {
          const reason = s2.totalRuns > inn1Total ? 'target_achieved'
            : s2.wickets >= getMaxWickets(m, current.battingTeamId) ? 'all_out' : 'overs_complete';
          setPendingResult({ reason, stats: s2 });
        }
      }
      setLoading(false);
    })();
    return () => clear();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [matchId]);

  // Need bowler selection on load if currentBowlerId is null
  const needsBowlerSelection = innings && !innings.currentBowlerId;

  // Need batsman selection if a slot is empty and innings is still active.
  // Exception: Last Man Stands allows continuing with a lone batter when no
  // unused batter remains.
  const needsBatsmanSelection = (() => {
    if (!innings || innings.status !== 'active') return false;
    const hasEmptySlot = innings.currentBatsmanIds.some((id) => id === '' || id == null);
    if (!hasEmptySlot) return false;
    if (!match) return true;
    return !canContinueWithLoneBatter(match, innings);
  })();

  // Ball buttons should be disabled when either selection is pending
  const ballsDisabled = (needsBowlerSelection || needsBatsmanSelection) ?? undefined;

  // Auto-open bowler modal on first load when no opening bowler chosen yet
  useEffect(() => {
    if (!loading && needsBowlerSelection) setShowNewOver(true);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading]);

  const handleRun = async (runs: number) => {
    if (!innings || !match) return;
    const result = await score({ runs, extras: { wide: 0, noBall: 0, bye: 0, legBye: 0 } });
    await handlePostDelivery(result);
  };

  // Bug 6 fix: close NewOverModal on undo so it doesn't stay stuck open
  const handleUndo = async () => {
    setShowNewOver(false);
    await undo();
  };

  // Undo from the innings break: reopen the 1st innings. After a page reload the
  // break screen has nothing in the scoring store yet, so load the 1st innings first.
  const handleUndoFromInningsBreak = async () => {
    if (!useScoringStore.getState().innings && pendingInningsBreak) {
      await loadInnings(pendingInningsBreak.match, pendingInningsBreak.completedInnings);
    }
    await undo();
    if (useScoringStore.getState().innings?.status === 'active') {
      setShowInningsBreak(false);
      setPendingInningsBreak(null);
    }
  };

  const handleExtrasConfirm = async (extras: DeliveryExtras, batsmanRuns: number) => {
    setExtrasType(null);
    const result = await score({ runs: batsmanRuns, extras });
    await handlePostDelivery(result);
  };

  const handleWicketConfirm = async (wicket: Wicket, nextBatsmanId: string | null, runs: number, extras: DeliveryExtras) => {
    setShowWicket(false);
    if (!innings || !match) return;

    // Score the wicket FIRST — store clears the dismissed batsman's slot.
    const result = await score({ runs, extras, wicket });

    if (!result.isInningsOver) {
      if (nextBatsmanId) {
        // Batsman was pre-selected in the modal — fill the slot immediately.
        const currentInnings = useScoringStore.getState().innings!;
        const updatedInnings = selectNextBatsman(currentInnings, nextBatsmanId);
        await saveInnings(updatedInnings);
        await loadInnings(match!, updatedInnings);
      } else {
        const freshInnings = useScoringStore.getState().innings!;

        // Last-man-stands: if no unused batter remains, allow the surviving
        // batter to continue alone by occupying both crease slots.
        if (match.rules.lastManStands && getRemainingBatsmenCount(match, freshInnings) === 0) {
          const survivorId = (freshInnings.currentBatsmanIds.find((id) => !!id && id !== '') ?? '') as string;
          if (survivorId) {
            const loneBatterInnings: Innings = {
              ...freshInnings,
              currentBatsmanIds: [survivorId, ''],
              strikerIndex: 0,
            };
            await saveInnings(loneBatterInnings);
            await loadInnings(match, loneBatterInnings);
          }
          await handlePostDelivery(result);
          return;
        }

        // No batsman selected (or none available yet) — force manual selection.
        const emptySlot = freshInnings.currentBatsmanIds[0] === '' || freshInnings.currentBatsmanIds[0] == null
          ? 0
          : 1;
        setChangeBatsmanContext('post_wicket');
        setChangeBatsmanPosition(emptySlot as 0 | 1);
      }
    }

    await handlePostDelivery(result);
  };

  const handlePostDelivery = async (result: Awaited<ReturnType<typeof score>>) => {
    if (!match || !innings) return;

    // Bug 3 fix: target reached mid-over in 2nd innings — the match is over even
    // though isInningsOver (all-out / last ball) has not fired. Ask before closing.
    if (innings.inningsNumber === 2 && inn1Stats && result.newStats.totalRuns > inn1Stats.totalRuns) {
      setPendingResult({ reason: 'target_achieved', stats: result.newStats });
      return;
    }

    if (result.isInningsOver) {
      const reason = result.newStats.wickets >= getMaxWickets(match, innings.battingTeamId) ? 'all_out' : 'overs_complete';
      if (innings.inningsNumber === 1) {
        await finaliseInnings(reason);
        setInn1Stats(result.newStats);
        setShowInningsBreak(true);
      } else {
        // Match-ending ball: confirm the result before it is saved
        setPendingResult({ reason, stats: result.newStats });
      }
      return;
    }

    if (result.isOverComplete) {
      // Bug 5 fix: use overSummaries from newStats — avoids stale React deliveries state
      const overSummary = result.newStats.overSummaries.find((ov) => ov.overIndex === result.delivery.overIndex);
      setCompletedOverRuns(overSummary?.runs ?? 0);
      setCompletedOverWickets(overSummary?.wickets ?? 0);
      setShowNewOver(true);
    }
  };

  const handleNewOverBowler = async (bowlerId: string) => {
    if (!innings) return;
    const updated = { ...innings, currentBowlerId: bowlerId };
    await saveInnings(updated);
    await loadInnings(match!, updated);
    setShowNewOver(false);
  };

  const handleChangeBatsman = async (playerId: string) => {
    if (changeBatsmanPosition === null) return;
    await changeBatsman(changeBatsmanPosition, playerId);
    setChangeBatsmanPosition(null);
    const name = match?.teams.flatMap((t) => t.players).find((p) => p.id === playerId)?.name;
    if (name) addToast(`${name} is in`, 'success');
  };


  const handleAddBowlerToTeam = async (name: string) => {
    if (!match || !innings) return;
    const teamIndex = match.teams.findIndex((t) => t.id === innings.bowlingTeamId);
    if (teamIndex < 0) return;
    const exists = match.teams[teamIndex].players.some((p) => p.name.toLowerCase() === name.toLowerCase());
    if (exists) {
      addToast(`${name} already in bowling team`, 'info');
      return;
    }
    const updatedMatch = addPlayersToTeam(match, innings.bowlingTeamId, [name], roster.idForName);
    await upsertMatch(updatedMatch);
    await loadInnings(updatedMatch, innings);
    addToast(`${name} added to bowling team`, 'success');
  };

  const handleChangeBowler = async (bowlerId: string) => {
    await changeBowler(bowlerId);
    setShowChangeBowler(false);
    const name = match?.teams.flatMap((t) => t.players).find((p) => p.id === bowlerId)?.name;
    if (name) addToast(`${name} to bowl`, 'info');
  };

  const handleRetireHurt = async (batsmanId: string, nextBatsmanId: string | null) => {
    // Close the sheet first, same as handleWicketConfirm
    setShowWicket(false);
    await retireHurt(batsmanId, nextBatsmanId);
  };

  const handleRecallRetired = async (playerId: string) => {
    if (changeBatsmanPosition === null) return;
    await recallRetiredBatsman(playerId, changeBatsmanPosition);
    setChangeBatsmanPosition(null);
  };

  const handleCloseInnings = async (reason: 'declared' | 'abandoned') => {
    if (!match || !innings || !stats) return;
    setShowCloseInnings(false);
    addToast(reason === 'abandoned' ? 'Innings abandoned' : 'Innings declared', 'info');

    if (reason === 'abandoned') {
      // Abandon: mark innings completed, then end match with no result
      await finaliseInnings('abandoned');
      const updatedMatch: Match = {
        ...match,
        status: 'completed',
        result: { winnerId: null, margin: 0, marginType: 'tie', resultText: 'Match Abandoned' },
      };
      await upsertMatch(updatedMatch);
      navigate(`/match/${match.id}/summary`);
      return;
    }

    // Declared
    await finaliseInnings('declared');
    if (innings.inningsNumber === 1) {
      setInn1Stats(stats);
      setShowInningsBreak(true);
    } else {
      await completeMatch(stats);
    }
  };

  const handleCloseMatch = async (winnerId: string | null) => {
    if (!match) return;
    setShowCloseMatch(false);

    const winningTeam = match.teams.find((t) => t.id === winnerId);
    const resultText = winnerId ? `${winningTeam?.name ?? 'Team'} won` : 'Match Abandoned';
    const updatedMatch: Match = {
      ...match,
      status: 'completed',
      result: { winnerId, margin: 0, marginType: winnerId ? 'runs' : 'tie', resultText },
    };
    await upsertMatch(updatedMatch);
    navigate(`/match/${match.id}/summary`);
  };

  const handleInningsBreakStart = async ({ striker, nonStriker, bowler }: { striker: string; nonStriker: string; bowler: string }) => {
    const baseMatch = match ?? pendingInningsBreak?.match;
    if (!baseMatch) return;
    const allInnings = await getMatchInnings(baseMatch.id);
    const inn1 = allInnings.find((i) => i.inningsNumber === 1);
    const battingTeamId = inn1!.bowlingTeamId;
    const bowlingTeamId = inn1!.battingTeamId;

    const newInnings: Innings = {
      id: uuid(),
      matchId: baseMatch.id,
      inningsNumber: 2,
      battingTeamId,
      bowlingTeamId,
      status: 'active',
      currentBatsmanIds: [striker, nonStriker],
      strikerIndex: 0,
      currentBowlerId: bowler,
      battingOrder: [striker, nonStriker],
    };

    const updatedMatch: Match = { ...baseMatch, status: 'innings_2', inningsIds: [...baseMatch.inningsIds, newInnings.id] };
    await saveInnings(newInnings);
    await upsertMatch(updatedMatch);
    await loadInnings(updatedMatch, newInnings);
    setShowInningsBreak(false);
    setPendingInningsBreak(null);
  };

  const completeMatch = async (inn2Stats: typeof stats) => {
    if (!match || !inn1Stats || !inn2Stats) return;
    const allInnings = await getMatchInnings(match.id);
    const inn2 = allInnings.find((i) => i.inningsNumber === 2);
    if (!inn2) return;
    const updatedMatch: Match = {
      ...match,
      status: 'completed',
      result: computeMatchResult(match, inn2, inn1Stats.totalRuns, inn2Stats),
    };
    await upsertMatch(updatedMatch);
    navigate(`/match/${match.id}/summary`);
  };

  // ── Confirm-result sheet (match-ending ball) ──
  const handleConfirmResult = async () => {
    if (!pendingResult) return;
    setResolvingResult(true);
    await finaliseInnings(pendingResult.reason);
    await completeMatch(pendingResult.stats);
    setResolvingResult(false);
    setPendingResult(null);
  };

  const handleUndoResult = async () => {
    setResolvingResult(true);
    setPendingResult(null);
    setChangeBatsmanPosition(null); // a wicket on the undone ball no longer needs a new batter
    await handleUndo();
    setResolvingResult(false);
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-pitch flex items-center justify-center">
        <Spinner />
      </div>
    );
  }

  if (!match || !innings || !stats) {
    if (pendingInningsBreak && inn1Stats) {
      return (
        <div className="min-h-screen bg-pitch">
          <InningsBreakModal
            isOpen={showInningsBreak}
            match={pendingInningsBreak.match}
            completedInnings={pendingInningsBreak.completedInnings}
            inn1Stats={inn1Stats}
            onStart={handleInningsBreakStart}
            onUndo={handleUndoFromInningsBreak}
          />
        </div>
      );
    }
    return null;
  }

  return (
    <div className="h-screen bg-pitch flex flex-col overflow-hidden">
      {/* Top bar */}
      <div className="shrink-0 sticky top-0 z-30 flex items-center justify-between px-4 py-2 glass border-b border-white/[0.06] shadow-[0_1px_0_0_rgb(255_255_255/0.04),0_2px_8px_0_rgb(0_0_0/0.3)] min-h-[48px]">
        <div className="flex items-center gap-2 min-w-0">
          {/* Live indicator dot */}
          <span className="shrink-0 w-2 h-2 rounded-full bg-safe animate-pulse" aria-hidden />
          <div className="min-w-0">
            <p className="text-white text-sm font-bold truncate max-w-[150px] leading-tight">{match.name}</p>
            <p className="text-muted text-[10px] font-semibold leading-tight">
              {innings.inningsNumber === 1 ? '1st Innings' : '2nd Innings'}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1">
          <button onClick={() => navigate(`/match/${match.id}/scorecard`)} className="flex items-center justify-center w-9 h-9 rounded-xl text-muted hover:text-white hover:bg-pitch-light/60 transition-all" aria-label="Scorecard">
            <ClipboardList size={19} />
          </button>
          {/* ⋮ overflow menu */}
          <div className="relative">
            <button
              onClick={() => setShowMenu((v) => !v)}
              className="flex items-center gap-1.5 px-3 h-9 rounded-xl bg-pitch-light border border-white/10 text-white text-[12px] font-bold hover:border-white/30 transition-all"
              aria-label="Match options"
            >
              Options <MoreVertical size={14} />
            </button>
            {showMenu && (
              <>
                {/* Backdrop to close menu on outside tap */}
                <div className="fixed inset-0 z-40" onClick={() => setShowMenu(false)} />
                <div className="absolute right-0 top-10 z-50 w-52 bg-pitch-light border border-white/10 rounded-2xl shadow-xl overflow-hidden">
                  <MenuAction
                    label={isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
                    sub="Change app appearance"
                    onClick={() => { setShowMenu(false); toggleTheme(); }}
                  />
                  <MenuAction
                    label="Innings Settings"
                    sub="Overs, players & last-man-stands"
                    onClick={() => { setShowMenu(false); setShowInningsSettings(true); }}
                  />
                  <MenuAction
                    label={innings.inningsNumber === 1 ? 'Close 1st Innings' : 'Close 2nd Innings'}
                    sub={innings.inningsNumber === 1 ? 'Declare or abandon 1st inn' : 'Declare or end match'}
                    onClick={() => { setShowMenu(false); setShowCloseInnings(true); }}
                  />
                  <MenuAction
                    label="End Match"
                    sub="Select winner or no result"
                    danger
                    onClick={() => { setShowMenu(false); setShowCloseMatch(true); }}
                  />
                  <div className="border-t border-white/10" />
                  <MenuAction
                    label="Leave Scoring"
                    sub="Match stays saved"
                    onClick={() => { setShowMenu(false); setShowPauseConfirm(true); }}
                  />
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      {/* ── SCROLLABLE: All info panels + batting order ──
           Keeping everything above ball buttons in one scrollable region
           ensures the fixed bottom (ball buttons) always fits on screen,
           including on small phones like iPhone SE (375×667). ── */}
      <div className="flex-1 overflow-y-auto min-h-0">
        {/* Scoreboard */}
        <Scoreboard match={match} innings={innings} stats={stats} inn1Stats={inn1Stats ?? undefined} lastDelivery={lastDelivery} />

        {/* Batsman panel */}
        <div className="px-3 pb-2">
          <BatsmanPanel
            match={match}
            innings={innings}
            stats={stats}
            onRotateStrike={rotateStrike}
            onChangeBatsman={(pos) => { setChangeBatsmanContext('voluntary'); setChangeBatsmanPosition(pos); }}
          />
        </div>

        {/* Bowler panel — hidden in single-player mode; overs already show in the
            Scoreboard and the current over in the OverTracker below */}
        {!match.config.isSinglePlayerMode && (
          <div className="px-3 pb-2">
            <BowlerPanel
              match={match}
              innings={innings}
              stats={stats}
              onChangeBowler={() => setShowChangeBowler(true)}
            />
          </div>
        )}

        {/* Over tracker */}
        <OverTracker deliveries={deliveries} currentOverIndex={stats.overs} />

        {/* Batting order — now scrollable alongside panels, not hidden behind them */}
        <BattingOrderPanel match={match} innings={innings} stats={stats} />
      </div>

      {/* Sticky bottom: undo + ball buttons + pending prompts */}
      <div className="shrink-0 bg-pitch border-t border-white/[0.06]">
        <UndoBar
          lastDelivery={lastDelivery}
          onUndo={handleUndo}
          fallbackLabel={innings.inningsNumber === 2 && deliveries.length === 0 ? 'Undo — back to 1st innings' : undefined}
        />

        {needsBowlerSelection && (
          <div className="px-4 pb-4 pt-1 space-y-1">
            <Button variant="gold" size="lg" fullWidth onClick={() => setShowNewOver(true)}>
              {stats.legalBalls === 0 ? 'Select Opening Bowler' : `Select Bowler for Over ${stats.overs + 1}`}
            </Button>
            <p className="text-muted text-xs text-center">
              {stats.legalBalls === 0
                ? 'Choose who bowls the first over to start scoring'
                : `Over ${stats.overs} complete — pick the next bowler to continue`}
            </p>
          </div>
        )}
        {needsBatsmanSelection && !needsBowlerSelection && (
          <div className="px-4 pb-4 pt-1">
            <Button
              variant="gold"
              size="lg"
              fullWidth
              onClick={() => {
                const slot = innings.currentBatsmanIds[0] === '' || innings.currentBatsmanIds[0] == null ? 0 : 1;
                setChangeBatsmanContext('post_wicket');
                setChangeBatsmanPosition(slot as 0 | 1);
              }}
            >
              Select Next Batsman
            </Button>
          </div>
        )}

        {/* Only show ball buttons when no selection is pending */}
        {!ballsDisabled && (
          <BallButtons
            onRun={handleRun}
            onWicket={() => setShowWicket(true)}
            onWide={() => setExtrasType('wide')}
            onNoBall={() => setExtrasType('no_ball')}
            onBye={() => setExtrasType('bye')}
            onLegBye={() => setExtrasType('leg_bye')}
            onToggleFreeHit={toggleFreeHit}
            freeHitActive={!!(innings.freeHitPending)}
            disabled={false}
          />
        )}
      </div>

      {/* Modals */}
      <WicketModal
        isOpen={showWicket}
        match={match}
        innings={innings}
        stats={stats}
        isFreeHit={!!(innings.freeHitPending)}
        onConfirm={handleWicketConfirm}
        onRetireHurt={handleRetireHurt}
        onCancel={() => setShowWicket(false)}
      />

      {extrasType && (
        <ExtrasModal
          isOpen
          type={extrasType}
          onConfirm={handleExtrasConfirm}
          onCancel={() => setExtrasType(null)}
        />
      )}

      <NewOverModal
        isOpen={showNewOver && !pendingResult}
        match={match}
        innings={innings}
        stats={stats}
        completedOverRuns={completedOverRuns}
        completedOverWickets={completedOverWickets}
        target={innings.inningsNumber === 2 && inn1Stats ? inn1Stats.totalRuns + 1 : null}
        onSelect={handleNewOverBowler}
        onAddBowler={handleAddBowlerToTeam}
        onClose={() => setShowNewOver(false)}
      />

      {inn1Stats && (
        <InningsBreakModal
          isOpen={showInningsBreak}
          match={match}
          completedInnings={innings}
          inn1Stats={inn1Stats}
          onStart={handleInningsBreakStart}
          onUndo={handleUndoFromInningsBreak}
        />
      )}

      <Modal isOpen={showPauseConfirm} onClose={() => setShowPauseConfirm(false)} title="Leave Scoring?">
        <p className="text-muted text-sm text-center mb-4">Your match is saved. You can resume it from the Home screen.</p>
        <div className="flex gap-3">
          <Button variant="secondary" fullWidth onClick={() => setShowPauseConfirm(false)}>Stay</Button>
          <Button variant="gold" fullWidth onClick={() => navigate('/')}>Go to Home</Button>
        </div>
      </Modal>

      <Modal isOpen={showInningsSettings} onClose={closeInningsSettings} title="Innings Settings">
        <div className="space-y-4">
          <div>
            <label className="text-xs text-muted font-semibold">Total Overs (match)</label>
            <input
              type="number"
              min={Math.max(1, stats.overs + 1)}
              value={settingsOvers}
              onChange={(e) => setSettingsOvers(e.target.value)}
              className="mt-1 w-full bg-pitch border border-pitch-light rounded-xl px-4 py-3 text-white focus:outline-none focus:ring-2 focus:ring-gold/50"
            />
            <p className="text-[11px] text-muted mt-1">Current over: {stats.overs + 1}. You can only increase total overs.</p>
          </div>
          <label className="flex items-center justify-between bg-pitch border border-pitch-light rounded-xl px-4 py-3">
            <span className="text-sm text-white font-semibold">Last Man Stands</span>
            <input type="checkbox" checked={settingsLastManStands} onChange={(e) => setSettingsLastManStands(e.target.checked)} />
          </label>
          <div>
            <label className="text-xs text-muted font-semibold">Players per side</label>
            <p className="text-[11px] text-muted mt-0.5">Someone joined late? Add them to their team. Leave the name blank to auto-name.</p>
            <div className="mt-2 space-y-3">
              {match.teams.map((team) => {
                const staged = settingsNewPlayers[team.id] ?? [];
                const size = Math.max(getTeamSize(match, team.id), team.players.length) + staged.length;
                return (
                  <div key={team.id} className="bg-pitch border border-pitch-light rounded-xl px-4 py-3">
                    <div className="flex items-center justify-between">
                      <span className="text-sm text-white font-semibold truncate">
                        {team.name}
                        <span className="text-muted font-normal ml-1">
                          · {team.id === innings.battingTeamId ? 'batting' : 'bowling'}
                        </span>
                      </span>
                      <span className="text-sm text-gold font-bold shrink-0">{size} players</span>
                    </div>
                    {staged.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 mt-2">
                        {staged.map((name, i) => (
                          <button
                            key={`${name}-${i}`}
                            onClick={() => unstageNewPlayer(team.id, i)}
                            className="px-2.5 py-1 rounded-full bg-gold/15 border border-gold/40 text-gold text-xs font-semibold"
                            aria-label={`Remove ${name}`}
                          >
                            + {name} ✕
                          </button>
                        ))}
                      </div>
                    )}
                    <div className="flex gap-2 mt-2">
                      <input
                        type="text"
                        value={settingsPlayerDrafts[team.id] ?? ''}
                        onChange={(e) => setSettingsPlayerDrafts({ ...settingsPlayerDrafts, [team.id]: e.target.value })}
                        onKeyDown={(e) => { if (e.key === 'Enter') stageNewPlayer(team.id); }}
                        placeholder="New player name"
                        className="flex-1 min-w-0 bg-pitch-light/40 border border-pitch-light rounded-xl px-3 py-2 text-white text-sm focus:outline-none focus:ring-2 focus:ring-gold/50"
                      />
                      <Button variant="secondary" onClick={() => stageNewPlayer(team.id)}>Add</Button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
          <div className="flex gap-3">
            <Button variant="secondary" fullWidth onClick={closeInningsSettings}>Cancel</Button>
            <Button
              variant="gold"
              fullWidth
              onClick={async () => {
                const parsedOvers = Number(settingsOvers);
                if (!match || !Number.isFinite(parsedOvers)) return;
                const minOvers = Math.max(1, stats.overs + (stats.balls > 0 ? 1 : 0));
                if (parsedOvers < minOvers) {
                  addToast(`Overs must be at least ${minOvers}`, 'error');
                  return;
                }
                let updatedMatch: Match = {
                  ...match,
                  config: { ...match.config, overs: parsedOvers },
                  rules: { ...match.rules, lastManStands: settingsLastManStands },
                };
                let addedCount = 0;
                for (const [teamId, names] of Object.entries(settingsNewPlayers)) {
                  updatedMatch = addPlayersToTeam(updatedMatch, teamId, names, roster.idForName);
                  addedCount += names.length;
                }
                await upsertMatch(updatedMatch);
                await loadInnings(updatedMatch, innings);
                closeInningsSettings();
                addToast(addedCount > 0 ? `Settings updated · ${addedCount} player${addedCount > 1 ? 's' : ''} added` : 'Innings settings updated', 'success');
              }}
            >
              Save
            </Button>
          </div>
        </div>
      </Modal>

      {changeBatsmanPosition !== null && !pendingResult && (
        <ChangeBatsmanModal
          isOpen
          position={changeBatsmanPosition}
          context={changeBatsmanContext}
          match={match}
          innings={innings}
          stats={stats}
          onConfirm={handleChangeBatsman}
          onRecall={handleRecallRetired}
          onClose={() => setChangeBatsmanPosition(null)}
        />
      )}

      <ChangeBowlerModal
        isOpen={showChangeBowler}
        match={match}
        innings={innings}
        stats={stats}
        onConfirm={handleChangeBowler}
        onAddBowler={handleAddBowlerToTeam}
        onClose={() => setShowChangeBowler(false)}
      />

      <CloseInningsModal
        isOpen={showCloseInnings}
        inningsNumber={innings.inningsNumber}
        currentScore={formatScore(stats.totalRuns, stats.wickets)}
        onConfirm={handleCloseInnings}
        onClose={() => setShowCloseInnings(false)}
      />

      <CloseMatchModal
        isOpen={showCloseMatch}
        teams={match.teams}
        onConfirm={handleCloseMatch}
        onClose={() => setShowCloseMatch(false)}
      />

      {/* Full-screen event flash — sits above everything, pointer-events none */}
      <EventFlash />

      {pendingResult && inn1Stats && (() => {
        const players = match.teams.flatMap((t) => t.players);
        const nameOf = (id: string) => players.find((p) => p.id === id)?.name ?? 'Batter';
        const s = pendingResult.stats;
        const target = inn1Stats.totalRuns;
        return (
          <ConfirmResultModal
            isOpen
            resultText={computeMatchResult(match, innings, target, s).resultText}
            lastBall={lastDelivery ? describeDelivery(lastDelivery, nameOf) : '—'}
            scoreLine={`${formatScore(s.totalRuns, s.wickets)} chasing ${target}`}
            busy={resolvingResult}
            onUndo={handleUndoResult}
            onConfirm={handleConfirmResult}
          />
        );
      })()}
    </div>
  );
}

function MenuAction({
  label,
  sub,
  danger = false,
  onClick,
}: {
  label: string;
  sub: string;
  danger?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      className={`w-full flex flex-col items-start px-4 py-3 hover:bg-pitch/60 transition-colors text-left ${danger ? 'hover:bg-wicket/10' : ''}`}
    >
      <span className={`text-sm font-semibold ${danger ? 'text-wicket' : 'text-white'}`}>{label}</span>
      <span className="text-xs text-muted mt-0.5">{sub}</span>
    </button>
  );
}
