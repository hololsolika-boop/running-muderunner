import Svg, { Circle, Path, Rect } from 'react-native-svg';

/** 선으로 그린 아이콘. 이모지는 폰마다 다르게 보여서 화면 부품에는 이걸 쓴다 (24 x 24 칸) */
const LINES = {
  bolt: ['M13 2 5 14h6l-1 8 9-13h-6z'],
  bars: ['M5 20v-6M12 20V4M19 20v-10'],
  people: ['M5 8a4 4 0 1 0 8 0a4 4 0 1 0-8 0', 'M2 21c0-4 3-7 7-7s7 3 7 7M16 4.5a4 4 0 0 1 0 7M19 15c2 1 3 3 3 6'],
  me: ['M7.5 8a4.5 4.5 0 1 0 9 0a4.5 4.5 0 1 0-9 0', 'M4 21c0-4.5 3.5-7 8-7s8 2.5 8 7'],
  next: ['m9 5 7 7-7 7'],
  share: ['M12 15V3M7.5 7 12 3l4.5 4M5 13v7h14v-7'],
  pin: ['M12 22s7-6.5 7-12a7 7 0 1 0-14 0c0 5.5 7 12 7 12z', 'M9.5 10a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0-5 0'],
  sound: ['M4 9v6h4l5 4V5L8 9zM16.5 9a4 4 0 0 1 0 6M19 6.5a8 8 0 0 1 0 11'],
  mute: ['M4 9v6h4l5 4V5L8 9zM17 9.5l5 5M22 9.5l-5 5'],
  music: ['M9 18V5l11-2v13', 'M3.5 18a2.75 2.75 0 1 0 5.5 0a2.75 2.75 0 1 0-5.5 0', 'M14.5 16a2.75 2.75 0 1 0 5.5 0a2.75 2.75 0 1 0-5.5 0'],
  minus: ['M5 12h14'],
  plus: ['M5 12h14M12 5v14'],
  play: ['M7 4v16l13-8z'],
  // 테마 런
  today: ['M12 3l2.6 5.6 6 .7-4.5 4.1 1.3 6L12 16.3 6.6 19.4l1.3-6L3.4 9.3l6-.7z'],
  rain: ['M7 15a4.5 4.5 0 1 1 1-8.9A5.5 5.5 0 0 1 18.5 8 3.5 3.5 0 0 1 18 15zM8 18l-1 3M13 18l-1 3M18 18l-1 3'],
  travel: ['M9 8V4h6v4M9 12v4M15 12v4'],
  dumped: ['M12 21C5 16 2.5 12.5 2.5 8.5A5 5 0 0 1 12 6a5 5 0 0 1 9.5 2.5C21.5 12.5 19 16 12 21zM12 6l-2 5 4 2-2 4'],
  hangover: ['M5 8h11v12H5zM16 11h3v6h-3M8.5 12v5M12.5 12v5M5 8a3 3 0 0 1 4-4 3.5 3.5 0 0 1 6 1 2.5 2.5 0 0 1 1 3'],
  offwork: ['M5 21V4h9v17M14 9h5v12M3 21h18M8 8h3M8 12h3M8 16h3'],
  morning: ['M2 18h20M6 18a6 6 0 0 1 12 0M12 4v4M4 9l2 2M20 9l-2 2'],
  date: ['M8.5 13C4 10 2.5 8.3 2.5 6.2A2.8 2.8 0 0 1 8.5 5a2.8 2.8 0 0 1 6 1.2c0 2.1-1.5 3.8-6 6.8zM16 21c-3.5-2.3-4.7-3.6-4.7-5.3A2.2 2.2 0 0 1 16 14.8a2.2 2.2 0 0 1 4.7.9c0 1.7-1.2 3-4.7 5.3z'],
  interval: ['M12 9v4l3 2M9 2h6'],
  record: ['M8 10 5 2M16 10l3-8M9 2l3 7 3-7'],
  far: ['M8 3 3 21M16 3l5 18M12 4v3M12 11v3M12 18v3'],
} as const;
export type IconName = keyof typeof LINES;
export const hasIcon = (id: string): id is IconName => id in LINES;

const FILLED: readonly IconName[] = ['bolt', 'play'];

export function Icon({ name, size = 24, color = '#ffffff', width = 2.3 }: { name: IconName; size?: number; color?: string; width?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={width} strokeLinecap="round" strokeLinejoin="round">
      {LINES[name].map((d) => <Path key={d} d={d} fill={FILLED.includes(name) ? color : 'none'} />)}
      {name === 'travel' && <Rect x={5} y={8} width={14} height={12} rx={2} />}
      {name === 'interval' && <Circle cx={12} cy={13} r={8} />}
      {name === 'record' && <Circle cx={12} cy={15} r={6} />}
    </Svg>
  );
}
