import { useEffect, useRef, useState } from 'react';
import type { CardKind } from '../../cards/types';
import { CardTable, addBot, due, newCardTable, sitDown } from '../../cards/table';
import { CardError, cryptoRng } from '../../cards/cards';
import { navigate, savedName } from '../nav';
import { GAME_INFO } from '../Lobby';
import { TopBar } from '../TopBar';
import { LogPanel } from './LogPanel';
import { CardTableView, Change } from './CardTableView';
import { CardGuideButton } from './CardGuide';

const ME = 'toi';

function load(kind: CardKind): CardTable {
  try {
    const raw = localStorage.getItem(`bai:${kind}:ban`);
    if (raw) {
      const t = JSON.parse(raw) as CardTable;
      if (t.kind === kind) return t;
    }
  } catch {
    // bỏ qua
  }
  let bots = 2;
  try {
    bots = Number(localStorage.getItem(`bai:${kind}:so-may`) ?? 2);
  } catch {
    // bỏ qua
  }
  let t = newCardTable(kind, 0);
  t = sitDown(t, 0, { uid: ME, name: savedName() || 'Bạn' });
  for (let i = 0; i < bots; i++) t = addBot(t);
  return t;
}

/** Chơi một mình với máy trên trình duyệt. */
export default function CardLocal({ kind }: { kind: CardKind }) {
  const [table, setTable] = useState<CardTable>(() => load(kind));
  const [now, setNow] = useState(Date.now);
  const [error, setError] = useState('');
  const { name } = GAME_INFO[kind];
  const tableRef = useRef(table);
  tableRef.current = table;

  useEffect(() => {
    try {
      localStorage.setItem(`bai:${kind}:ban`, JSON.stringify(table));
    } catch {
      // bỏ qua
    }
  }, [kind, table]);

  // Đồng hồ: máy đánh, tự chia ván mới.
  useEffect(() => {
    const id = setInterval(() => {
      const n = Date.now();
      setNow(n);
      const next = due(tableRef.current, null, n, cryptoRng);
      if (next) setTable(next);
    }, 200);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    if (!error) return;
    const t = setTimeout(() => setError(''), 3500);
    return () => clearTimeout(t);
  }, [error]);

  const send = (fn: Change) => {
    try {
      const next = fn(tableRef.current, Date.now());
      if (next) setTable(next);
    } catch (e) {
      setError(e instanceof CardError ? e.message : String(e));
    }
  };

  return (
    <div className="app cards-app" data-game={kind}>
      <TopBar back={`Sảnh ${name}`} onBack={() => navigate({ page: 'lobby', game: kind })} title={name} sub="Chơi với máy, chip ảo" guide={<CardGuideButton kind={kind} className="tool wide" />} />
      <main>
        <section className="felt-area">
          {error && <p className="error toast">{error}</p>}
          <CardTableView table={table} me={ME} myName={savedName() || 'Bạn'} now={now} send={send} local />
        </section>
        <aside className="panel">
          <LogPanel log={table.log} />
        </aside>
      </main>
    </div>
  );
}
