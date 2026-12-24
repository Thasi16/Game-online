import { ReactNode, useEffect, useRef } from 'react';
import { CardScene } from '../three/cardScene';
import { useQuality } from '../view3d';
import type { TableModel } from './model';

/**
 * Bàn bài 3D. Bài, chip nằm trong cảnh; bảng tên người chơi là HTML đặt ngay ngoài mép bàn,
 * chỗ ngồi của từng người, nên chữ luôn nét và không đè lên bài.
 */
export default function CardTable3D({ model, plates }: { model: TableModel; plates: { at: string; node: ReactNode }[] }) {
  const [quality] = useQuality();
  const host = useRef<HTMLDivElement>(null);
  const layer = useRef<HTMLDivElement>(null);
  const scene = useRef<CardScene | null>(null);
  const latest = useRef(model);
  latest.current = model;

  useEffect(() => {
    const s = new CardScene(host.current!, quality, model.kind);
    scene.current = s;
    s.onPlace = () => {
      for (const el of layer.current?.children ?? []) {
        const e = el as HTMLElement;
        const p = s.plateAt(e.dataset.at!, e.offsetWidth, e.offsetHeight);
        e.style.transform = `translate(${Math.round(p.x)}px, ${Math.round(p.y)}px)`;
      }
    };
    s.update(latest.current);
    // Bảng tên đổi cỡ khi chữ dài ra (đang nghĩ, báo 1…): đặt lại chỗ.
    const ro = new ResizeObserver(() => s.onPlace?.());
    const mo = new MutationObserver(() => {
      ro.disconnect();
      for (const el of layer.current!.children) ro.observe(el);
      s.onPlace?.();
    });
    mo.observe(layer.current!, { childList: true });
    for (const el of layer.current!.children) ro.observe(el);
    return () => {
      ro.disconnect();
      mo.disconnect();
      s.dispose();
      scene.current = null;
    };
  }, [quality, model.kind]);

  useEffect(() => {
    scene.current?.update(model);
  }, [model]);

  return (
    <>
      <div ref={host} className="board3d cards3d" role="img" aria-label="Bàn bài 3D" />
      <div ref={layer} className="plates">
        {plates.map(({ at, node }) => (
          <div key={at} data-at={at}>
            {node}
          </div>
        ))}
        {model.dealer && (
          <div data-at="dealer">
            <div className="plate house">
              <span className="plate-name">Nhà cái</span>
              <span className="plate-note">{model.dealer.note}</span>
            </div>
          </div>
        )}
        {model.kind !== 'blackjack' && (
          <div data-at="center">
            <p className="center-label">{model.centerLabel || 'Chưa chia bài'}</p>
          </div>
        )}
      </div>
    </>
  );
}
