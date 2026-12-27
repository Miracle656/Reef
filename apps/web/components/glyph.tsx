/** ReeF's signs, each one stroke drawn on a 24 by 24 square. In a file of their own so that a page made on the server can draw them too. */
export const Glyph = ({ d, className = "h-5 w-5", width = 2.4 }: { d: string; className?: string; width?: number }) => (
  <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={width} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d={d} />
  </svg>
);
export const GLYPH = {
  back: "M19 12H5M11 18l-6-6 6-6",
  go: "M5 12h14M13 6l6 6-6 6",
  out: "M8 16 16 8M9 8h7v7",
  check: "M20 6 9 17l-5-5",
  link: "M10 13.5a4 4 0 0 0 6 .4l3-3a4 4 0 0 0-5.7-5.7l-1.2 1.2M14 10.5a4 4 0 0 0-6-.4l-3 3a4 4 0 0 0 5.7 5.7l1.2-1.2",
  scan: "M4 8V5.5A1.5 1.5 0 0 1 5.5 4H8M16 4h2.5A1.5 1.5 0 0 1 20 5.5V8M20 16v2.5a1.5 1.5 0 0 1-1.5 1.5H16M8 20H5.5A1.5 1.5 0 0 1 4 18.5V16M4 12h16",
  shop: "M4 9.5 5.5 4h13L20 9.5M4 9.5a2.7 2.7 0 0 0 5.3 0 2.7 2.7 0 0 0 5.4 0 2.7 2.7 0 0 0 5.3 0M5.5 12.5V20h13v-7.5M10 20v-4.5h4V20",
  note: "M12 8v5M12 16.5v.01M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0z",
  up: "M12 19V5M6 11l6-6 6 6",
  down: "M12 5v14M6 13l6 6 6-6",
  send: "M21 3 10.5 13.5M21 3l-6.5 18-4-7.5L3 9.5 21 3z",
  swap: "M7 4 3 8l4 4M3 8h14M17 12l4 4-4 4M21 16H7",
  bank: "M3 10 12 4l9 6M5 10v8M9.5 10v8M14.5 10v8M19 10v8M3 20h18",
  about: "M12 11v5.5M12 7.5v.01M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0z",
  feed: "M7 4h10a3 3 0 0 1 3 3v10a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3V7a3 3 0 0 1 3-3zM8 9h8M8 12.5h8M8 16h5",
  globe: "M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0zM3.5 12h17M12 3c2.6 2.5 3.9 5.5 3.9 9s-1.3 6.5-3.9 9c-2.6-2.5-3.9-5.5-3.9-9S9.4 5.5 12 3z",
  search: "M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20.5 20.5 16 16",
  bell: "M18 8.5a6 6 0 0 0-12 0c0 6.5-2.5 8-2.5 8h17s-2.5-1.5-2.5-8M13.7 20a2 2 0 0 1-3.4 0",
  reply: "M20.5 11.5a8 8 0 0 1-11.6 7.2L3.5 20.5l1.8-5.4a8 8 0 1 1 15.2-3.6z",
  repost: "M17 2l4 4-4 4M3 11V9.5A3.5 3.5 0 0 1 6.5 6H21M7 22l-4-4 4-4M21 13v1.5a3.5 3.5 0 0 1-3.5 3.5H3",
  drop: "M12 3c3.2 3.7 6.5 7.2 6.5 11.2a6.5 6.5 0 0 1-13 0C5.5 10.2 8.8 6.7 12 3z",
  save: "M18 21l-6-4-6 4V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2z",
  share: "M12 3v12M7.5 7.5 12 3l4.5 4.5M5 12.5V18a2.5 2.5 0 0 0 2.5 2.5h9A2.5 2.5 0 0 0 19 18v-5.5",
  picture: "M6 4.5h12A2.5 2.5 0 0 1 20.5 7v10a2.5 2.5 0 0 1-2.5 2.5H6A2.5 2.5 0 0 1 3.5 17V7A2.5 2.5 0 0 1 6 4.5zM4 17l4.5-5 4 4 2.5-2.5 5 4.5M9 9v.01",
  pen: "M12.5 20h8M16.2 4.2a2.1 2.1 0 0 1 3 3L7.5 19l-4 1 1-4z",
  follow: "M9.5 11.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM3 20c0-3.6 2.9-5.5 6.5-5.5S16 16.4 16 20M19 8v6M22 11h-6",
  at: "M12 15.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM15.5 8.5V13a2.5 2.5 0 0 0 5 0v-1a8.5 8.5 0 1 0-3.5 6.9",
  close: "M6 6l12 12M18 6 6 18",
} as const;
