/**
 * Awards poster — a shareable image (PNG) or printable page (PDF) of the award
 * podiums plus the top batting and bowling tables, drawn on a canvas in the same dark style as the team-split card.
 */
import type { AwardResult, PlayerTotals, Qualification } from '@/types/awards.types';
import {
  battingRankKey, bowlingRankKey, highScoreText, oversText, sortedBatters, sortedBowlers, tableRanks,
} from '@/utils/awards';
import { jpegToPdf } from '@/utils/simplePdf';

export interface PosterInput {
  title: string;        // "Season 1 Awards"
  scopeLabel: string;   // "Week 3 · 15–21 Dec"
  matchCount: number;
  awards: AwardResult[];
  qualification: Qualification;
  totals: PlayerTotals[];
}

const W = 1080;
const PAD = 48;
const GAP = 20;
const COL_W = (W - PAD * 2 - GAP) / 2;
const CARD_H = 214;
const GROUP_H = 58;
const SCALE = 1.5;
const TABLE_ROWS = 10;
const TABLE_HEAD_H = 44;
const TABLE_ROW_H = 40;

const BG = '#0C0F0A';
const CARD = '#141810';
const GOLD = '#FFB800';
const TEXT = '#E8F0E2';
const MUTED = '#8FA883';
const MEDALS = ['🥇', '🥈', '🥉'];
const GROUPS = ['Batting', 'Bowling', 'Fielding & All-round', 'Captaincy'] as const;
const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function text(
  ctx: CanvasRenderingContext2D, value: string, x: number, y: number,
  { size = 16, weight = 600, color = TEXT, align = 'left' as CanvasTextAlign, maxWidth = 0 } = {},
) {
  ctx.font = `${weight} ${size}px ${FONT}`;
  ctx.fillStyle = color;
  ctx.textAlign = align;
  let s = value;
  if (maxWidth > 0 && ctx.measureText(s).width > maxWidth) {
    while (s.length > 1 && ctx.measureText(`${s}…`).width > maxWidth) s = s.slice(0, -1);
    s = `${s}…`;
  }
  ctx.fillText(s, x, y);
}

function drawCard(ctx: CanvasRenderingContext2D, a: AwardResult, x: number, y: number) {
  roundRect(ctx, x, y, COL_W, CARD_H, 18);
  ctx.fillStyle = CARD;
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,184,0,0.18)';
  ctx.lineWidth = 1;
  ctx.stroke();

  text(ctx, a.category.name, x + 20, y + 36, { size: 21, weight: 800, maxWidth: COL_W - 40 });
  text(ctx, a.category.basis, x + 20, y + 60, { size: 13, weight: 500, color: MUTED, maxWidth: COL_W - 40 });

  if (a.places.length === 0) {
    text(ctx, a.note ? `No qualifier yet · ${a.note}` : 'No qualifier yet', x + 20, y + 112, { size: 15, weight: 500, color: MUTED, maxWidth: COL_W - 40 });
    return;
  }
  a.places.forEach((p, i) => {
    const rowY = y + 84 + i * 42;
    if (p.position === 1) {
      roundRect(ctx, x + 10, rowY, COL_W - 20, 38, 10);
      ctx.fillStyle = 'rgba(255,184,0,0.10)';
      ctx.fill();
    }
    const first = p.position === 1;
    const value = p.value;
    ctx.font = `800 18px ${FONT}`;
    const valueW = ctx.measureText(value).width;
    text(ctx, MEDALS[p.position - 1], x + 22, rowY + 27, { size: 20 });
    const names = p.players.map((pl) => pl.name).join(' & ') + (p.players.length > 1 ? ' (shared)' : '');
    text(ctx, names, x + 56, rowY + 26, { size: 18, weight: first ? 800 : 600, color: first ? GOLD : TEXT, maxWidth: COL_W - 96 - valueW });
    text(ctx, value, x + COL_W - 22, rowY + 26, { size: 18, weight: 800, color: first ? GOLD : TEXT, align: 'right' });
  });
}

interface Column {
  label: string;
  width: number;                 // 0 = takes the remaining width (the player name)
  value: (t: PlayerTotals, rank: number) => string;
  bold?: boolean;                // the ranking stat
}

const dash = (v: number | null, ok: boolean, digits: number) => (v === null || !ok ? '—' : v.toFixed(digits));

function battingColumns(q: Qualification): Column[] {
  const ok = (t: PlayerTotals) => t.ballsFaced >= q.minBallsFaced;
  return [
    { label: '#', width: 52, value: (_, r) => String(r) },
    { label: 'Player', width: 0, value: (t) => t.playerName },
    { label: 'Inns', width: 66, value: (t) => String(t.innings) },
    { label: 'Runs', width: 76, value: (t) => String(t.runs), bold: true },
    { label: 'Balls', width: 70, value: (t) => String(t.ballsFaced) },
    { label: 'HS', width: 66, value: highScoreText },
    { label: 'Avg', width: 76, value: (t) => dash(t.battingAvg, ok(t), 1) },
    { label: 'SR', width: 84, value: (t) => dash(t.strikeRate, ok(t), 1) },
    { label: '4s', width: 54, value: (t) => String(t.fours) },
    { label: '6s', width: 54, value: (t) => String(t.sixes) },
  ];
}

function bowlingColumns(q: Qualification): Column[] {
  const ok = (t: PlayerTotals) => t.legalBallsBowled >= q.minBallsBowled;
  return [
    { label: '#', width: 52, value: (_, r) => String(r) },
    { label: 'Player', width: 0, value: (t) => t.playerName },
    { label: 'Ov', width: 66, value: (t) => oversText(t.legalBallsBowled) },
    { label: 'Wkts', width: 76, value: (t) => String(t.wickets), bold: true },
    { label: 'Runs', width: 70, value: (t) => String(t.runsConceded) },
    { label: 'Best', width: 76, value: (t) => (t.bestWickets > 0 ? `${t.bestWickets}/${t.bestRuns}` : '—') },
    { label: 'Econ', width: 76, value: (t) => dash(t.economy, ok(t), 2) },
    { label: 'Avg', width: 76, value: (t) => dash(t.bowlingAvg, true, 1) },
    { label: 'Dots', width: 62, value: (t) => String(t.dotBalls) },
    { label: 'Mdns', width: 62, value: (t) => String(t.maidens) },
  ];
}

const tableHeight = (rows: number) => GROUP_H + TABLE_HEAD_H + Math.max(rows, 1) * TABLE_ROW_H + 16 + GAP;

function drawTable(
  ctx: CanvasRenderingContext2D, y: number, title: string, columns: Column[],
  list: PlayerTotals[], ranks: number[], empty: string,
) {
  text(ctx, title, PAD, y + 36, { size: 16, weight: 900, color: GOLD });
  ctx.fillStyle = 'rgba(255,184,0,0.25)';
  ctx.fillRect(PAD, y + 46, W - PAD * 2, 1);
  y += GROUP_H;

  const tableW = W - PAD * 2;
  const rowsH = Math.max(list.length, 1) * TABLE_ROW_H;
  roundRect(ctx, PAD, y, tableW, TABLE_HEAD_H + rowsH + 16, 18);
  ctx.fillStyle = CARD;
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,184,0,0.18)';
  ctx.lineWidth = 1;
  ctx.stroke();

  // Column x positions: fixed widths, the name column takes what is left
  const inner = tableW - 32;
  const flex = inner - columns.reduce((s, c) => s + c.width, 0);
  const lefts: number[] = [];
  let x = PAD + 16;
  for (const c of columns) { lefts.push(x); x += c.width || flex; }
  const cell = (i: number, value: string, rowY: number, opts: { size: number; weight: number; color: string }) => {
    const c = columns[i];
    const w = c.width || flex;
    if (c.width === 0) text(ctx, value, lefts[i] + 8, rowY, { ...opts, maxWidth: w - 16 });
    else text(ctx, value, lefts[i] + w - 8, rowY, { ...opts, align: 'right' });
  };
  // Rank column centres on its own width
  const rankCell = (value: string, rowY: number, opts: { size: number; weight: number; color: string }) =>
    text(ctx, value, lefts[0] + columns[0].width / 2, rowY, { ...opts, align: 'center' });

  columns.forEach((c, i) => {
    const opts = { size: 13, weight: 800, color: MUTED };
    if (i === 0) rankCell(c.label, y + 29, opts); else cell(i, c.label.toUpperCase(), y + 29, opts);
  });
  y += TABLE_HEAD_H;

  if (list.length === 0) {
    text(ctx, empty, PAD + 24, y + 26, { size: 15, weight: 500, color: MUTED });
    return;
  }
  list.forEach((t, row) => {
    const rowY = y + row * TABLE_ROW_H;
    const top = ranks[row] === 1;
    if (top) {
      roundRect(ctx, PAD + 10, rowY + 2, tableW - 20, TABLE_ROW_H - 4, 10);
      ctx.fillStyle = 'rgba(255,184,0,0.10)';
      ctx.fill();
    } else if (row % 2 === 1) {
      ctx.fillStyle = 'rgba(255,255,255,0.03)';
      ctx.fillRect(PAD + 10, rowY + 2, tableW - 20, TABLE_ROW_H - 4);
    }
    columns.forEach((c, i) => {
      const value = c.value(t, ranks[row]);
      const color = top && (i === 1 || c.bold) ? GOLD : TEXT;
      const opts = { size: 17, weight: c.bold || i === 1 ? 800 : 600, color };
      if (i === 0) rankCell(ranks[row] <= 3 ? MEDALS[ranks[row] - 1] : value, rowY + 27, { ...opts, color: MUTED });
      else cell(i, value, rowY + 27, opts);
    });
  });
}

export function drawAwardsPoster(input: PosterInput): HTMLCanvasElement {
  const stat = input.awards.filter((a) => a.category.kind === 'stat');
  const special = input.awards.filter((a) => a.category.kind === 'special');
  const groups = GROUPS.map((g) => stat.filter((a) => a.category.group === g)).filter((g) => g.length);
  const rows = groups.reduce((s, g) => s + Math.ceil(g.length / 2), 0);
  const batters = sortedBatters(input).slice(0, TABLE_ROWS);
  const bowlers = sortedBowlers(input).slice(0, TABLE_ROWS);

  const HEADER_H = 210;
  const SPECIAL_H = 150;
  const FOOTER_H = 70;
  const H = PAD + HEADER_H + groups.length * GROUP_H + rows * (CARD_H + GAP)
    + tableHeight(batters.length) + tableHeight(bowlers.length) + SPECIAL_H + FOOTER_H + PAD;

  const canvas = document.createElement('canvas');
  canvas.width = W * SCALE;
  canvas.height = H * SCALE;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas is not available');
  ctx.scale(SCALE, SCALE);

  // Background + gold glow
  ctx.fillStyle = BG;
  ctx.fillRect(0, 0, W, H);
  const glow = ctx.createRadialGradient(W / 2, 0, 0, W / 2, 0, W * 0.9);
  glow.addColorStop(0, 'rgba(16,100,48,0.55)');
  glow.addColorStop(1, 'rgba(16,100,48,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);
  const bar = ctx.createLinearGradient(0, 0, W, 0);
  bar.addColorStop(0, 'rgba(255,184,0,0)');
  bar.addColorStop(0.5, GOLD);
  bar.addColorStop(1, 'rgba(255,184,0,0)');
  ctx.fillStyle = bar;
  ctx.fillRect(0, 0, W, 5);

  // Header
  let y = PAD;
  text(ctx, '🏆', W / 2, y + 56, { size: 56, align: 'center' });
  text(ctx, input.title.toUpperCase(), W / 2, y + 112, { size: 40, weight: 900, color: GOLD, align: 'center', maxWidth: W - PAD * 2 });
  text(ctx, input.scopeLabel, W / 2, y + 150, { size: 22, weight: 700, align: 'center' });
  const date = new Date().toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
  text(ctx, `${input.matchCount} match${input.matchCount !== 1 ? 'es' : ''} · published ${date}`, W / 2, y + 180, { size: 15, weight: 500, color: MUTED, align: 'center' });
  y += HEADER_H;

  // Award groups, two cards per row
  for (const group of groups) {
    text(ctx, group[0].category.group.toUpperCase(), PAD, y + 36, { size: 16, weight: 900, color: GOLD });
    ctx.fillStyle = 'rgba(255,184,0,0.25)';
    ctx.fillRect(PAD, y + 46, W - PAD * 2, 1);
    y += GROUP_H;
    group.forEach((a, i) => {
      const col = i % 2;
      const row = Math.floor(i / 2);
      drawCard(ctx, a, PAD + col * (COL_W + GAP), y + row * (CARD_H + GAP));
    });
    y += Math.ceil(group.length / 2) * (CARD_H + GAP);
  }

  // Batting and bowling tables, top ten each
  drawTable(ctx, y, `BATTING · TOP ${TABLE_ROWS} BY RUNS`, battingColumns(input.qualification), batters,
    tableRanks(batters, battingRankKey), 'Nobody has batted yet');
  y += tableHeight(batters.length);
  drawTable(ctx, y, `BOWLING · TOP ${TABLE_ROWS} BY WICKETS`, bowlingColumns(input.qualification), bowlers,
    tableRanks(bowlers, bowlingRankKey), 'Nobody has bowled yet');
  y += tableHeight(bowlers.length);

  // Special awards — organizer picks
  roundRect(ctx, PAD, y + 10, W - PAD * 2, SPECIAL_H - 30, 18);
  ctx.setLineDash([6, 6]);
  ctx.strokeStyle = 'rgba(255,255,255,0.18)';
  ctx.stroke();
  ctx.setLineDash([]);
  text(ctx, '✨ Special awards · organizer picks', PAD + 22, y + 46, { size: 18, weight: 800 });
  text(ctx, special.map((a) => a.category.name).join('  ·  '), PAD + 22, y + 80, { size: 15, weight: 500, color: MUTED, maxWidth: W - PAD * 2 - 44 });
  const q = input.qualification;
  text(ctx, `Average & strike rate need ${q.minBallsFaced}+ balls faced · economy needs ${q.minBallsBowled / 6}+ overs · * not out · ties share the place`, PAD + 22, y + 108, { size: 13, weight: 500, color: MUTED, maxWidth: W - PAD * 2 - 44 });
  y += SPECIAL_H;

  text(ctx, '🏏  CricScore', W / 2, y + 36, { size: 15, weight: 700, color: '#4D5E47', align: 'center' });
  return canvas;
}

const toBlob = (canvas: HTMLCanvasElement, type: string, quality?: number) =>
  new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not draw the poster'))), type, quality);
  });

export async function awardsPosterPng(input: PosterInput): Promise<Blob> {
  return toBlob(drawAwardsPoster(input), 'image/png');
}

export async function awardsPosterPdf(input: PosterInput): Promise<Blob> {
  const canvas = drawAwardsPoster(input);
  const jpeg = new Uint8Array(await (await toBlob(canvas, 'image/jpeg', 0.92)).arrayBuffer());
  return jpegToPdf(jpeg, canvas.width, canvas.height, input.title);
}
