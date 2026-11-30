import { CheckCircle2, Undo2 } from 'lucide-react';
import { Modal } from '@/components/common/Modal';
import { Button } from '@/components/common/Button';

interface Props {
  isOpen: boolean;
  /** "Team A won by 3 wickets" */
  resultText: string;
  /** "6 runs by Arun" */
  lastBall: string;
  /** "52/4 chasing 48" */
  scoreLine: string;
  busy: boolean;
  onUndo: () => void;
  onConfirm: () => void;
}

/**
 * Shown when a ball ends the 2nd innings. The match is only marked complete on
 * Confirm, so a wrong last ball (e.g. 6 tapped instead of 4) can be undone before
 * the result is published. It cannot be dismissed — the scorer must choose.
 */
export function ConfirmResultModal({ isOpen, resultText, lastBall, scoreLine, busy, onUndo, onConfirm }: Props) {
  // "Team A won by 3 wickets" → "Team A win by 3 wickets?"
  const question = resultText === 'Match Tied' ? 'Match tied?' : `${resultText.replace(' won by ', ' win by ')}?`;
  return (
    <Modal isOpen={isOpen} persistent>
      <div className="text-center pb-1">
        <p className="text-[10px] font-black uppercase tracking-[2px] text-gold/80">Confirm result</p>
        <p className="text-white font-black text-2xl leading-tight mt-2">{question}</p>
        <div className="mt-3 inline-flex flex-col items-center gap-0.5 px-4 py-2 rounded-2xl bg-pitch-dark border border-white/[0.06]">
          <p className="text-sm">
            <span className="text-muted">Last ball: </span>
            <span className="text-white font-bold">{lastBall}</span>
          </p>
          <p className="text-muted text-xs">{scoreLine}</p>
        </div>
        <p className="text-muted/80 text-xs mt-3 leading-relaxed">
          Check the last ball before finishing. Once confirmed, the result goes to the season stats.
        </p>
        <div className="flex gap-3 mt-4">
          <Button variant="secondary" size="lg" fullWidth disabled={busy} onClick={onUndo}>
            <Undo2 size={16} className="mr-1.5" /> Undo this ball
          </Button>
          <Button variant="gold" size="lg" fullWidth disabled={busy} onClick={onConfirm}>
            <CheckCircle2 size={16} className="mr-1.5" /> Confirm result
          </Button>
        </div>
      </div>
    </Modal>
  );
}
