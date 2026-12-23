/** Tranh minh hoạ từng trò (vẽ bằng SVG) cho màn hình chọn trò và sảnh. */
import { SUIT_SYMBOL, isRed, rankLabel } from '../cards/cards';
import type { AnyGame } from './nav';

const HAN = "'Noto Serif CJK SC', 'Songti SC', 'SimSun', serif";

function Disc({ x, y, r, ch, red, tilt = 0 }: { x: number; y: number; r: number; ch: string; red?: boolean; tilt?: number }) {
  const ink = red ? '#b3261e' : '#231a14';
  return (
    <g transform={`translate(${x} ${y})`}>
      <ellipse cx={r * 0.12} cy={r * 0.2} rx={r * 1.02} ry={r} fill="#2d0907" opacity=".45" />
      <circle r={r} cy={r * 0.1} fill="#b98a4c" />
      <circle r={r} fill="#f3dcae" />
      <path d={`M${-r * 0.82} ${-r * 0.57} A${r} ${r} 0 0 1 ${r * 0.57} ${-r * 0.82}`} fill="none" stroke="#fff4d8" strokeWidth={r * 0.05} />
      <circle r={r * 0.82} fill="none" stroke={ink} strokeWidth={r * 0.045} />
      <text transform={`rotate(${tilt})`} dy=".36em" textAnchor="middle" fontFamily={HAN} fontWeight="700" fontSize={r * 1.08} fill={ink}>
        {ch}
      </text>
    </g>
  );
}

function XiangqiArt() {
  const xs = [-20, 60, 140, 220, 300, 380, 460];
  return (
    <>
      <g transform="rotate(-14 200 150) translate(0 -10)">
        <rect x="-80" y="-60" width="620" height="420" fill="#d9a75d" />
        <g stroke="#7a4a22" strokeWidth="2.5">
          {xs.map((x) => (
            <path key={x} d={`M${x} -60V110M${x} 190V360`} />
          ))}
          {[-50, 30, 110, 190, 270, 350].map((y) => (
            <path key={y} d={`M-80 ${y}H540`} />
          ))}
          <path d="M140 270L300 430M300 270L140 430" />
        </g>
        <text x="150" y="161" fontFamily={HAN} fontSize="34" fill="#7a4a22" textAnchor="middle" opacity=".8">
          楚河
        </text>
      </g>
      <Disc x={322} y={66} r={44} ch="馬" tilt={-14} />
      <Disc x={226} y={158} r={86} ch="帥" red tilt={-14} />
      <Disc x={364} y={214} r={44} ch="炮" red tilt={-14} />
    </>
  );
}

type Profile = [number, number][];
const FOOT: Profile = [[0, 0], [0.37, 0], [0.37, 0.05], [0.33, 0.09], [0.27, 0.12]];
const KING: Profile = [...FOOT, [0.21, 0.2], [0.14, 0.55], [0.23, 0.6], [0.23, 0.63], [0.14, 0.65], [0.16, 0.74], [0.22, 0.88], [0.17, 0.92], [0.05, 0.94], [0.03, 0.98], [0.09, 0.99], [0.09, 1.03], [0.03, 1.04], [0.03, 1.1], [0, 1.1]];
const ROOK: Profile = [...FOOT, [0.21, 0.24], [0.19, 0.5], [0.26, 0.56], [0.27, 0.68], [0.16, 0.68], [0.16, 0.63], [0.07, 0.63], [0.07, 0.68], [0, 0.68]];
const PAWN: Profile = [...FOOT, [0.17, 0.2], [0.11, 0.34], [0.2, 0.37], [0.2, 0.4], [0.1, 0.42], [0.15, 0.48], [0.16, 0.54], [0.13, 0.6], [0.06, 0.64], [0, 0.645]];

/** Quân cờ vua nhìn ngang: nửa trái sáng, nửa phải tối (đèn từ bên trái). */
function Turned({ p, x, y, s, light }: { p: Profile; x: number; y: number; s: number; light?: boolean }) {
  const side = (k: number) => `M0 0L${p.map(([a, b]) => `${(a * k * s).toFixed(1)} ${(-b * s).toFixed(1)}`).join('L')}Z`;
  return (
    <g transform={`translate(${x} ${y})`}>
      <ellipse cx={s * 0.2} cy="0" rx={s * 0.55} ry={s * 0.09} fill="#06201f" opacity=".5" />
      <g strokeLinejoin="round" strokeWidth={s * 0.02}>
        <path d={side(-1)} fill={light ? '#fbf6ea' : '#33403f'} stroke={light ? '#fbf6ea' : '#33403f'} />
        <path d={side(1)} fill={light ? '#d9cdb4' : '#1c2524'} stroke={light ? '#d9cdb4' : '#1c2524'} />
      </g>
    </g>
  );
}

function ChessArt() {
  const rows = [150, 172, 202, 243, 300];
  const at = (c: number, y: number) => 210 + (c - 4) * (30 + (y - 150) * 0.42);
  return (
    <>
      <rect y="150" width="400" height="150" fill="#123f3d" />
      {rows.slice(0, 4).flatMap((y, r) =>
        Array.from({ length: 10 }, (_, i) => i - 1).map((c) => (
          <path
            key={`${r}${c}`}
            d={`M${at(c, y)} ${y}L${at(c + 1, y)} ${y}L${at(c + 1, rows[r + 1])} ${rows[r + 1]}L${at(c, rows[r + 1])} ${rows[r + 1]}Z`}
            fill={(r + c) % 2 ? '#e9dfc8' : '#3f8580'}
          />
        )),
      )}
      <Turned p={ROOK} x={96} y={184} s={120} />
      <Turned p={PAWN} x={352} y={196} s={120} />
      <Turned p={KING} x={226} y={232} s={158} light />
      <Turned p={PAWN} x={128} y={256} s={138} light />
    </>
  );
}

function ArtCard({ card, x, y, r = 0, s = 1 }: { card: string | null; x: number; y: number; r?: number; s?: number }) {
  const ink = card && isRed(card) ? '#c62828' : '#1b1b1b';
  return (
    <g transform={`translate(${x} ${y}) rotate(${r}) scale(${s})`}>
      <rect x="-41" y="-57" width="88" height="124" rx="9" fill="#000" opacity=".28" />
      <rect x="-44" y="-62" width="88" height="124" rx="9" fill="#fffdf8" />
      {card ? (
        <g fill={ink} textAnchor="middle">
          <text x="-29" y="-36" fontSize="25" fontWeight="800">
            {rankLabel(card)}
          </text>
          <text x="-29" y="-14" fontSize="22">
            {SUIT_SYMBOL[card[1]]}
          </text>
          <text x="8" y="42" fontSize="62">
            {SUIT_SYMBOL[card[1]]}
          </text>
        </g>
      ) : (
        <rect x="-37" y="-55" width="74" height="110" rx="5" fill="#8e1f2a" />
      )}
    </g>
  );
}

function Chips({ x, y, n, c }: { x: number; y: number; n: number; c: string }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <ellipse cx="8" cy="8" rx="34" ry="13" fill="#000" opacity=".3" />
      {Array.from({ length: n }, (_, i) => (
        <g key={i} transform={`translate(${(i % 2) * 2} ${-i * 9})`}>
          <path d="M-30 0v8a30 12 0 0060 0V0z" fill={c} />
          <path d="M-8 11.500v8M8 11.500v8M-24 7v7M24 7v7" stroke="#fff" strokeWidth="6" />
          <ellipse rx="30" ry="12" fill={c} stroke="#fff" strokeOpacity=".5" />
          <ellipse rx="18" ry="7" fill="none" stroke="#fff" strokeWidth="2" />
        </g>
      ))}
    </g>
  );
}

function PokerArt() {
  return (
    <>
      <ellipse cx="210" cy="250" rx="290" ry="170" fill="#2f63bd" />
      <ellipse cx="210" cy="250" rx="262" ry="148" fill="none" stroke="#8fb4f2" strokeWidth="2" opacity=".6" />
      <ArtCard card="KS" x={176} y={138} r={-13} s={1.35} />
      <ArtCard card="AH" x={262} y={142} r={9} s={1.35} />
      <Chips x={78} y={238} n={5} c="#c0392b" />
      <Chips x={350} y={246} n={3} c="#222" />
    </>
  );
}

function BlackjackArt() {
  return (
    <>
      <path d="M-40 60H460A250 250 0 01210 300 250 250 0 01-40 60z" fill="#25915b" />
      <path id="vong-bj" d="M20 92A192 172 0 00400 92" fill="none" />
      <text fontSize="19" fontWeight="800" fill="#c8f0d6">
        <textPath href="#vong-bj" startOffset="50%" textAnchor="middle">
          BLACKJACK ĂN 3 : 2
        </textPath>
      </text>
      <ArtCard card="AS" x={180} y={118} r={-8} s={1.25} />
      <ArtCard card="JD" x={244} y={122} r={7} s={1.25} />
      <Chips x={332} y={206} n={4} c="#e0a800" />
    </>
  );
}

function SamArt() {
  const hand = ['3S', '4H', '5C', '6D', '7S', '9H', '9C', 'KD', 'AS', '2H'];
  return (
    <>
      <ellipse cx="200" cy="270" rx="270" ry="130" fill="#a83a78" />
      {hand.map((c, i) => {
        const a = (i - 4.5) * 8.5;
        const t = (a * Math.PI) / 180;
        return <ArtCard key={c} card={c} x={200 + Math.sin(t) * 250} y={360 - Math.cos(t) * 235} r={a} s={1.1} />;
      })}
    </>
  );
}

const ART: Record<AnyGame, () => React.JSX.Element> = { xiangqi: XiangqiArt, chess: ChessArt, poker: PokerArt, blackjack: BlackjackArt, sam: SamArt };

export function GameArt({ game }: { game: AnyGame }) {
  const A = ART[game];
  return (
    <svg className="art" viewBox="0 0 400 260" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <A />
    </svg>
  );
}
