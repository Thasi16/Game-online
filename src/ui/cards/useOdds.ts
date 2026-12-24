import { useEffect, useState } from 'react';
import { EquityInput, Odds, equity } from '../../cards/equity';

type Done = (odds: Odds[]) => void;

let worker: Worker | null | undefined;
let nextId = 0;
const pending = new Map<number, { input: EquityInput; done: Done }>();

/** Không có worker thì tính ngay tại chỗ, ít lần thử hơn cho nhanh. */
const inline = (input: EquityInput) => equity(input, 4000);

function getWorker(): Worker | null {
  if (worker !== undefined) return worker;
  try {
    worker = new Worker(new URL('../../cards/equity.worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (e: MessageEvent<{ id: number; odds: Odds[] }>) => {
      pending.get(e.data.id)?.done(e.data.odds);
      pending.delete(e.data.id);
    };
    worker.onerror = () => {
      worker = null;
      for (const p of pending.values()) p.done(inline(p.input));
      pending.clear();
    };
  } catch {
    worker = null;
  }
  return worker;
}

/** % thắng tính trong nền. null khi không có gì để tính hoặc đang tính (không trả số của vòng trước). */
export function useOdds(input: EquityInput | null): Odds[] | null {
  const key = input ? JSON.stringify(input) : '';
  const [res, setRes] = useState<{ key: string; odds: Odds[] } | null>(null);
  useEffect(() => {
    if (!key) return;
    const id = nextId++;
    const job = { input: JSON.parse(key) as EquityInput, done: (odds: Odds[]) => setRes({ key, odds }) };
    const w = getWorker();
    if (!w) return job.done(inline(job.input));
    pending.set(id, job);
    w.postMessage({ id, input: job.input });
    return () => {
      pending.delete(id);
    };
  }, [key]);
  return res && res.key === key ? res.odds : null;
}
