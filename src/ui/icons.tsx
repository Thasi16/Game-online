/** Bộ biểu tượng nét mảnh dùng chung cho các nút (thay cho emoji, vốn mỗi máy hiện một kiểu). */
const PATHS = {
  back: 'M15 5l-7 7 7 7',
  sound: 'M4 9.5v5h3.5L12 18V6L7.5 9.5zM15.5 9a4 4 0 010 6M18 6.5a7.5 7.5 0 010 11',
  mute: 'M4 9.5v5h3.5L12 18V6L7.5 9.5zM16 9.5l5 5M21 9.5l-5 5',
  book: 'M12 6.5C10 5 7 4.5 4 5v13c3-.5 6 0 8 1.5 2-1.5 5-2 8-1.5V5c-3-.5-6 0-8 1.5zM12 6.5v13',
  link: 'M10 14a4 4 0 005.7 0l3-3a4 4 0 00-5.7-5.7l-1 1M14 10a4 4 0 00-5.7 0l-3 3a4 4 0 005.7 5.7l1-1',
  undo: 'M8 5L4 9l4 4M4 9h10a5.5 5.5 0 010 11h-3',
  plus: 'M12 5v14M5 12h14',
  minus: 'M5 12h14',
  reset: 'M4.5 12a7.5 7.5 0 107.5-7.5c-2.6 0-4.9 1.300-6.200 3.300M5 4v4h4',
  eye: 'M2.500 12S6 5.500 12 5.500 21.500 12 21.500 12 18 18.500 12 18.500 2.500 12 2.500 12zM12 9a3 3 0 110 6 3 3 0 010-6z',
  spark: 'M12 3.500l2 6.500 6.500 2-6.500 2-2 6.500-2-6.500L3.500 12 10 10z',
  expand: 'M9 4H4v5M15 4h5v5M9 20H4v-5M15 20h5v-5',
  shrink: 'M4 9h5V4M20 9h-5V4M4 15h5v5M20 15h-5v5',
  flip: 'M7 4v15M7 4L3.500 7.500M7 4l3.500 3.500M17 20V5M17 20l-3.500-3.500M17 20l3.500-3.500',
  flag: 'M6 21V4M6 5c4-2.500 7 2 12 0v9c-5 2-8-2.500-12 0',
  hands: 'M3 13l4-5 4 1.500L15 8l6 5M7 15l3.500 3 2-1 2 1 3-3',
  close: 'M6 6l12 12M18 6L6 18',
  bot: 'M6 9h12v9H6zM12 9V5M9.500 13v1M14.500 13v1M3.500 12v3M20.500 12v3',
} as const;

export type IconName = keyof typeof PATHS;

export function Icon({ name, size = 20 }: { name: IconName; size?: number }) {
  return (
    <svg className="icon" width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path d={PATHS[name]} />
    </svg>
  );
}
