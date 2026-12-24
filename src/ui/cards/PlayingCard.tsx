import type { Mark } from './model';
import { Card, SUIT_SYMBOL, isRed, rankLabel } from '../../cards/cards';

/** Một lá bài ngửa, hoặc úp nếu `card` rỗng. */
export function PlayingCard({
  card,
  small,
  selected,
  dim,
  mark,
  onClick,
}: {
  card?: Card | null;
  small?: boolean;
  selected?: boolean;
  dim?: boolean;
  /** Lá thuộc bộ 5 lá đang làm nổi. */
  mark?: Mark;
  onClick?: () => void;
}) {
  const cls = ['pc', small ? 'small' : '', selected ? 'selected' : '', dim ? 'dim' : '', mark ?? '', onClick ? 'clickable' : ''];
  if (!card) return <span className={[...cls, 'back'].join(' ')} aria-label="Lá bài úp" />;
  const red = isRed(card);
  const label = rankLabel(card);
  const suit = SUIT_SYMBOL[card[1]];
  const Tag = onClick ? 'button' : 'span';
  return (
    <Tag className={[...cls, red ? 'red' : 'black'].join(' ')} onClick={onClick} aria-label={`${label}${suit}`} aria-pressed={onClick ? !!selected : undefined}>
      <span className="pc-corner">
        <span className="pc-rank">{label}</span>
        <span className="pc-suit">{suit}</span>
      </span>
      <span className="pc-center">{suit}</span>
    </Tag>
  );
}

export function CardRow({ cards, hidden = 0, small }: { cards: Card[]; hidden?: number; small?: boolean }) {
  return (
    <span className="pc-row">
      {cards.map((c, i) => (
        <PlayingCard key={c + i} card={c} small={small} />
      ))}
      {Array.from({ length: hidden }, (_, i) => (
        <PlayingCard key={`h${i}`} small={small} />
      ))}
    </span>
  );
}
