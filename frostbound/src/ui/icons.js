// Απλά SVG εικονίδια (χωρίς γραμματοσειρές emoji, για να αποδίδονται παντού).
const svg = (body) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;
export const ICON = {
  fists: svg('<rect x="6" y="8" width="12" height="9" rx="3"/><path d="M9 8V6M12 8V5.5M15 8V6M8 17v3h8v-3"/>'),
  sword: svg('<path d="M19 3l-9 9M14 3h5v5M7 13l4 4M5 19l3-3M9 15l-4 4"/>'),
  torch: svg('<path d="M10 22l3-11M13 11c-3-1-4-4-1-8 0 2 3 3 3 6 0 1-1 2-2 2z" /><path d="M9 11h6"/>'),
  attack: svg('<path d="M19 3l-9 9M14 3h5v5M7 13l4 4M5 19l3-3M9 15l-4 4"/>'),
  heavy: svg('<path d="M13 2L4 14h7l-2 8 9-12h-7z"/>'),
  jump: svg('<path d="M12 19V5M5 12l7-7 7 7"/>'),
  roll: svg('<path d="M20 12a8 8 0 1 1-3-6.2"/><path d="M20 3v5h-5"/>'),
  weapon: svg('<path d="M4 7h13l-3-3M20 17H7l3 3"/>'),
  sprint: svg('<path d="M5 6l6 6-6 6M12 6l6 6-6 6"/>'),
  horn: svg('<path d="M3 10v4h4l6 5V5L7 10z"/><path d="M16 9a4 4 0 0 1 0 6M19 6a8 8 0 0 1 0 12"/>'),
};
