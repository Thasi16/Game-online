import { Fragment, useEffect, useRef } from 'react';
import type { LogEntry } from '../../cards/log';

/** Tô đỏ các lá cơ, rô trong câu. */
export function LogText({ e }: { e: LogEntry }) {
  return (
    <>
      {e.who && <b>{e.who} </b>}
      {e.text.split(/((?:10|[2-9JQKA])[♥♦])/).map((t, i) => (i % 2 ? <span key={i} className="red-suit">{t}</span> : <Fragment key={i}>{t}</Fragment>))}
    </>
  );
}

/** Nhật ký ván: ai vừa xem, theo, tố, đánh gì; mới nhất ở dưới cùng. */
export function LogPanel({ log }: { log: LogEntry[] | undefined }) {
  const ref = useRef<HTMLOListElement>(null);
  const list = log ?? [];
  const last = list[list.length - 1];
  useEffect(() => {
    const el = ref.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [last, list.length]);
  return (
    <section className="log">
      <h3>Nhật ký ván</h3>
      <ol ref={ref} tabIndex={0} aria-label="Nhật ký ván">
        {list.length === 0 && <li className="muted">Chưa có gì. Ai xem, theo, đánh bài nào sẽ hiện ở đây.</li>}
        {list.map((e, i) => (
          <Fragment key={i}>
            {e.h !== list[i - 1]?.h && <li className="log-hand">Ván {e.h}</li>}
            <li className={e.end ? 'end' : e.who ? '' : 'table-line'}>
              <LogText e={e} />
            </li>
          </Fragment>
        ))}
      </ol>
    </section>
  );
}
