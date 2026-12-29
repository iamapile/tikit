// icons.js: every icon and the TIKIT mark, drawn as line art on a 24 x 24 grid.
const P = {
  food: 'M6.5 3v6.2a2.8 2.8 0 0 0 5.6 0V3M9.3 3v18M17.5 21v-6.5M17.5 14.5c-2 0-3-2.3-3-5.7S15.8 3 17.5 3z',
  petrol: 'M4.5 20.5V5.5A1.5 1.5 0 0 1 6 4h6a1.5 1.5 0 0 1 1.5 1.5v15M3 20.5h12M7.2 8h3.6M13.5 12.5h1.3a1.7 1.7 0 0 1 1.7 1.7v2.3a1.75 1.75 0 0 0 3.5 0V9.2L16.8 6',
  cash: 'M3 7h18v10H3zM12 14.4a2.4 2.4 0 1 0 0-4.8 2.4 2.4 0 0 0 0 4.8M6.2 12h.01M17.8 12h.01',
  shopping: 'M5.3 8.2h13.4l.8 12.3h-15zM8.6 8.2V7.1a3.4 3.4 0 0 1 6.8 0v1.1',
  misc: 'M12 3.5v17M4.64 7.75l14.72 8.5M4.64 16.25l14.72-8.5',
  tag: 'M3.7 11.7V4.7a1 1 0 0 1 1-1h7l8.7 8.7-8 8zM8.2 8.2h.01',
  plus: 'M12 5v14M5 12h14',
  back: 'M14.8 4.5 7.3 12l7.5 7.5',
  next: 'M9.2 5l7 7-7 7',
  down: 'M6 9.5l6 6 6-6',
  more: 'M5.5 12h.01M12 12h.01M18.5 12h.01',
  camera: 'M4.2 8H7l1.8-2.5h6.4L17 8h2.8A1.2 1.2 0 0 1 21 9.2v8.6a1.2 1.2 0 0 1-1.2 1.2H4.2A1.2 1.2 0 0 1 3 17.8V9.2A1.2 1.2 0 0 1 4.2 8zM12 16.5a3.3 3.3 0 1 0 0-6.6 3.3 3.3 0 0 0 0 6.6',
  tick: 'M5 12.7l4.7 4.8L19.2 7',
  share: 'M12 14.5V3.8M8 7.3l4-3.8 4 3.8M7 10.5H5.5v10h13v-10H17',
  bell: 'M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 1.5h-15zM10 20.5h4',
  invite: 'M10 11.5a3.7 3.7 0 1 0 0-7.4 3.7 3.7 0 0 0 0 7.4M3.5 20c.6-3.7 3.2-5.3 6.5-5.3 1.5 0 2.8.3 3.9 1M18 14v6M15 17h6',
  person: 'M12 11.7a3.9 3.9 0 1 0 0-7.8 3.9 3.9 0 0 0 0 7.8M4.7 20.5c.8-4 3.7-5.7 7.3-5.7s6.5 1.7 7.3 5.7',
  ticket: 'M3.5 7h17v3.2a1.8 1.8 0 0 0 0 3.6V17h-17v-3.2a1.8 1.8 0 0 0 0-3.6zM14.5 9.2v.1M14.5 12v.1M14.5 14.8v.1',
  bin: 'M4.5 6.5h15M9 6.5V4h6v2.5M6.5 6.5l.8 14h9.4l.8-14M10.2 10.5v6M13.8 10.5v6',
  pen: 'M4 20l1-4.5L16.5 4l3.5 3.5L8.5 19z',
  clock: 'M12 20.5a8.5 8.5 0 1 0 0-17 8.5 8.5 0 0 0 0 17M12 7.5V12l3 2',
  swap: 'M4 8.5h14M14.5 5l3.5 3.5-3.5 3.5M20 15.5H6M9.5 12 6 15.5 9.5 19',
  close: 'M6 6l12 12M18 6 6 18',
  day: 'M4 6h16v14H4zM4 10.5h16M8.5 3.5V8M15.5 3.5V8',
  erase: 'M8.5 5.5H20a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H8.5L3 12zM11.5 9.3l5 5.4M16.5 9.3l-5 5.4',
  wait: 'M7 3.5h10M7 20.5h10M8 3.5c0 5 8 5 8 8.5s-8 3.5-8 8.5M16 3.5c0 5-8 5-8 8.5s8 3.5 8 8.5',
  rate: 'M18.5 5.5l-13 13M7.5 9.5a2 2 0 1 0 0-4 2 2 0 0 0 0 4M16.5 18.5a2 2 0 1 0 0-4 2 2 0 0 0 0 4',
  flag: 'M5.5 21V3.5M5.5 4.5h13l-3.2 4.2 3.2 4.3h-13',
  podium: 'M9 20.5v-15h6v15M3.5 20.5v-8.5H9M15 9.5h5.5v11M2.5 20.5h19',
  scan: 'M4 8.5V5a1 1 0 0 1 1-1h3.5M15.5 4H19a1 1 0 0 1 1 1v3.5M20 15.5V19a1 1 0 0 1-1 1h-3.5M8.5 20H5a1 1 0 0 1-1-1v-3.5M4 12h16',
  code: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2.5M20 14v2.5M14 20v-2.5M17.5 17.5H20V20',
  bump: 'M5.4 8.3L11.2 9.7L8.4 20.9L2.6 19.5zM12.8 9.7L18.6 8.3L21.4 19.5L15.6 20.9zM12 2.5v2.5M8.6 3.4l1 2M15.4 3.4l-1 2',
  bank: 'M4 9.5 12 4l8 5.5zM5.5 19.5h13M7 12.5v4M12 12.5v4M17 12.5v4',
  split: 'M12 20.5V13L5.5 6.5M12 13l6.5-6.5M5.5 11V6.5H10M14 6.5h4.5V11',
  copy: 'M8.5 8.5h11v11h-11zM15.5 8.5v-4h-11v11h4',
  help: 'M8.6 9.1a3.4 3.4 0 1 1 5.2 2.9c-1.2.75-1.8 1.4-1.8 2.7M12 18.4h.01',
  people: 'M9 11.4a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7M2.7 19.7c.6-3.6 3.1-5.2 6.3-5.2s5.7 1.6 6.3 5.2M15.4 4.7a3.5 3.5 0 0 1 0 6.4M17.7 14.9c2 .6 3.3 2.2 3.6 4.8',
  phone: 'M8 3h8a1.6 1.6 0 0 1 1.6 1.6v14.8A1.6 1.6 0 0 1 16 21H8a1.6 1.6 0 0 1-1.6-1.6V4.6A1.6 1.6 0 0 1 8 3zM10.8 17.8h2.4',
  exit: 'M13.5 4H6a1.2 1.2 0 0 0-1.2 1.2v13.6A1.2 1.2 0 0 0 6 20h7.5M10 12h10M16.4 8.2 20.2 12l-3.8 3.8',
  sums: 'M4 7.5h6.4M7.2 4.3v6.4M13.6 7.5H20M5 14.4l4.5 4.5M9.5 14.4 5 18.9M13.6 16.7H20M16.8 13.8v.01M16.8 19.6v.01',
  chat: 'M6.2 4.5h11.6a2.7 2.7 0 0 1 2.7 2.7v6.6a2.7 2.7 0 0 1-2.7 2.7h-5.6l-4.7 3.9v-3.9H6.2a2.7 2.7 0 0 1-2.7-2.7V7.2a2.7 2.7 0 0 1 2.7-2.7z',
  up: 'M12 19.5V5M5.6 11.2 12 4.8l6.4 6.4',
  hush: 'M6 16.5V11a6 6 0 0 1 9.6-4.8M18 11v5.5l1.5 1.5H8M10 20.5h4M4 4l16 16',
  offline: 'M7.5 18.5h9.7a3.8 3.8 0 0 0 1.7-7.2A6.5 6.5 0 0 0 8 7.5M6 9.2a4.7 4.7 0 0 0 1.5 9.3M4 4l16 16'
};
export const icon = (name, cls = '') => `<svg class="i ${cls}" data-i="${name}" viewBox="0 0 24 24" aria-hidden="true"><path d="${P[name] || P.misc}"/></svg>`;
export const catIcon = c => icon(c?.startsWith('x:') ? 'tag' : c);

// The dispute sign: a solid triangle, big enough that nobody misses it.
export const WARN = '<svg class="warn" viewBox="0 0 48 44" aria-hidden="true"><path d="M20.5 3.2a4 4 0 0 1 7 0l18 32.9a4 4 0 0 1-3.5 5.9H6a4 4 0 0 1-3.5-5.9z"/><path class="bang" d="M24 15v12.5M24 34.5v.1"/></svg>';

// TIKIT reads the same from both ends, like a tab should. The first T is the scale from the app icon.
export const MARK = '<svg class="mark" viewBox="0 0 118 30" role="img" aria-label="TIKIT"><g fill="none" stroke-width="6"><path d="M12 7v23M36 0v30M50 0v30M53 16.5 67.5 0M55.5 13 68.5 30M82 0v30M106 3v27M94 3h24"/><path class="l" d="M0 1.7 12 3"/><path class="r" d="M12 3l12 1.3"/></g></svg>';

// The small scale beside each name. It tips toward whoever is owed less.
export const scale = tilt => `<svg class="mini" viewBox="0 0 32 32" aria-hidden="true"><path class="post" d="M16 10v18"/><g transform="rotate(${tilt} 16 9)"><path class="l" d="M3 9h13"/><path class="r" d="M16 9h13"/></g></svg>`;
