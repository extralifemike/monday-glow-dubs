// Simple line icons for the tab bar, drawn here so the app needs no icon package.
const P: Record<string, string> = {
  players: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20c.6-3.6 3.3-6 6.5-6s5.9 2.4 6.5 6M16 4.3a3.5 3.5 0 0 1 0 6.4M18 14.4c1.9.8 3.2 2.9 3.5 5.6',
  teams: 'M8 7a3 3 0 1 0 0 .01M16 7a3 3 0 1 0 0 .01M3 20c.5-3.4 2.4-5.5 5-5.5 1.6 0 2.9.8 4 2.2 1.1-1.4 2.4-2.2 4-2.2 2.6 0 4.5 2.1 5 5.5',
  cards: 'M4 6.5h11a1.5 1.5 0 0 1 1.5 1.5v10A1.5 1.5 0 0 1 15 19.5H4A1.5 1.5 0 0 1 2.5 18V8A1.5 1.5 0 0 1 4 6.5zM6.5 4.5H19A1.5 1.5 0 0 1 20.5 6v10M6 11h7M6 15h5',
  score: 'M12 3v4M6 7h12l-1.5 5h-9zM7.5 12 12 21l4.5-9M9 15h6',
  board: 'M7 4h10v4a5 5 0 0 1-10 0zM7 6H4c0 3 1.5 4.5 3.5 4.5M17 6h3c0 3-1.5 4.5-3.5 4.5M12 13v4M8 21h8M9.5 17h5v4h-5z',
  leaders: 'M3 21h18M4 21v-6h5v6M9 21v-9h6v9M15 21v-7h5v7M12 2.5l1.1 2.2 2.4.4-1.75 1.7.4 2.4L12 8.1l-2.15 1.1.4-2.4L8.5 5.1l2.4-.4z',
  money: 'M12 2.5v19M16.5 6.5c-.8-1.3-2.5-2-4.5-2-2.6 0-4.5 1.3-4.5 3.3 0 4.6 9.5 2.5 9.5 7.6 0 2-2 3.6-5 3.6-2.2 0-4.1-.9-5-2.4',
};

export function Icon({ name, size = 24 }: { name: keyof typeof P | string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={P[name] ?? ''} />
    </svg>
  );
}

/** A glowing disc for the app's title. */
export function Disc({ size = 26 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" className="disc">
      <circle cx="12" cy="12" r="9.5" fill="none" stroke="currentColor" strokeWidth="2" />
      <circle cx="12" cy="12" r="5" fill="none" stroke="currentColor" strokeWidth="1.2" opacity=".6" />
    </svg>
  );
}
