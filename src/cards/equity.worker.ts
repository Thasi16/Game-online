/** Web Worker tính % thắng: nhận { id, input }, trả { id, odds }. */
import { EquityInput, equity } from './equity';

onmessage = (e: MessageEvent<{ id: number; input: EquityInput }>) => {
  postMessage({ id: e.data.id, odds: equity(e.data.input) });
};
