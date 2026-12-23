import { FormEvent, useState } from 'react';
import { onlineAvailable } from '../../online/config';
import type { CardKind } from '../../cards/types';
import { CARD_GAMES, newCardTable, sitDown } from '../../cards/table';
import { Choice, LobbyShell, useLobby } from '../Lobby';
import { navigate, saveName } from '../nav';
import { CardGuideButton } from './CardGuide';

const TURN_OPTIONS = [20, 30, 45, 60]; // giây
const LOCAL_BOTS: Record<CardKind, number> = { poker: 3, blackjack: 2, sam: 3 };

/** Sảnh của poker / blackjack / sâm lốc. */
export default function CardHome({ kind }: { kind: CardKind }) {
  const def = CARD_GAMES[kind];
  const lobby = useLobby();
  const [turn, setTurn] = useState(30);
  const [bots, setBots] = useState(LOCAL_BOTS[kind]);

  function onCreate(e: FormEvent) {
    e.preventDefault();
    lobby.create(async (name) => {
      const [{ createRoom }, { cardTableRaw }, { ensureUser }] = await Promise.all([
        import('../../online/room'),
        import('../../cards/online'),
        import('../../online/firebase'),
      ]);
      // Người tạo phòng được xếp ngồi luôn ghế đầu tiên.
      const uid = await ensureUser();
      const table = sitDown(newCardTable(kind, turn * 1000), 0, { uid, name });
      return createRoom({ game: kind, totalMs: 0, perMoveMs: turn * 1000, incMs: 0 }, cardTableRaw(table));
    });
  }

  function playLocal() {
    saveName(lobby.name.trim() || 'Bạn');
    try {
      localStorage.setItem(`bai:${kind}:so-may`, String(bots));
      localStorage.removeItem(`bai:${kind}:ban`);
    } catch {
      // bỏ qua
    }
    navigate({ page: 'local', game: kind });
  }

  const botChoices = Array.from({ length: def.maxPlayers - 1 }, (_, i) => i + 1);
  if (kind === 'blackjack') botChoices.unshift(0);

  return (
    <LobbyShell
      game={kind}
      lobby={lobby}
      guide={<CardGuideButton kind={kind} className="btn ghost" />}
      note="Mỗi người có 1000 chip ảo, hết chip thì ván sau được nạp lại."
    >
      <section className="block">
        <h2>Chơi với máy</h2>
        <Choice label="Số máy cùng bàn" value={bots} options={botChoices} text={(b) => (b ? `${b} máy` : 'Chỉ mình tôi')} onChange={setBots} />
        <div className="actions">
          <button className="btn primary big" onClick={playLocal}>
            Chơi ngay
          </button>
          {hasSaved(kind) && (
            <button className="btn big" onClick={() => navigate({ page: 'local', game: kind })}>
              Chơi tiếp bàn cũ
            </button>
          )}
        </div>
      </section>
      <form className="block" onSubmit={onCreate}>
        <h2>Tạo phòng, gửi mã cho bạn bè</h2>
        <Choice label="Thời gian mỗi lượt" value={turn} options={TURN_OPTIONS} text={(s) => `${s} giây`} onChange={setTurn} />
        <p className="hint">
          Tối đa {def.maxPlayers} người ngồi{kind === 'blackjack' ? ', nhà cái là máy' : ''}. Người đến sau được xem, ghế trống thêm máy được.
        </p>
        {lobby.errorFor('create')}
        <button className="btn" disabled={lobby.busy || !onlineAvailable}>
          Tạo phòng
        </button>
      </form>
    </LobbyShell>
  );
}

function hasSaved(kind: CardKind): boolean {
  try {
    return !!localStorage.getItem(`bai:${kind}:ban`);
  } catch {
    return false;
  }
}
