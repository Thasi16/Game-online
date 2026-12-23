import { ReactNode } from 'react';
import { Icon } from './icons';
import { SoundButton } from './shared';
import { ViewSwitch } from './view3d';

/** Thanh trên cùng của mọi trang chơi: quay lại, tên trò / phòng, chuyển 2D-3D, âm thanh, luật chơi. */
export function TopBar({ back, onBack, title, sub, children, guide }: { back: string; onBack: () => void; title: ReactNode; sub?: ReactNode; children?: ReactNode; guide?: ReactNode }) {
  return (
    <header className="topbar">
      <button className="back" onClick={onBack} aria-label={back} title={back}>
        <Icon name="back" />
        <span className="back-text">{back}</span>
      </button>
      <h1>{title}</h1>
      {sub && <span className="subtitle">{sub}</span>}
      <div className="tools">
        {children}
        <ViewSwitch />
        <SoundButton />
        {guide}
      </div>
    </header>
  );
}
