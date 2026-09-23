// The only icons (design spec §13): tick, close, play, pause, camera, mic.
// Inline SVG, 2px stroke, currentColor. Decorative: aria-hidden.
type P = { size?: number };

const base = (size: number) => ({
  width: size,
  height: size,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  "stroke-width": 2,
  "stroke-linecap": "square" as const,
  "stroke-linejoin": "miter" as const,
  "aria-hidden": true,
});

export const Tick = ({ size = 16 }: P) => (
  <svg {...base(size)}>
    <path d="M5 12.5l4.5 4.5L19 7.5" />
  </svg>
);
export const Close = ({ size = 16 }: P) => (
  <svg {...base(size)}>
    <path d="M6 6l12 12M18 6L6 18" />
  </svg>
);
export const Play = ({ size = 16 }: P) => (
  <svg {...base(size)}>
    <path d="M7 5l12 7-12 7z" />
  </svg>
);
export const Pause = ({ size = 16 }: P) => (
  <svg {...base(size)}>
    <path d="M8 5v14M16 5v14" />
  </svg>
);
export const Camera = ({ size = 16 }: P) => (
  <svg {...base(size)}>
    <path d="M3 8h4l2-3h6l2 3h4v11H3z" />
    <circle cx="12" cy="13" r="3.5" />
  </svg>
);
export const Mic = ({ size = 16 }: P) => (
  <svg {...base(size)}>
    <path d="M9 4h6v10H9zM5 11a7 7 0 0014 0M12 18v3" />
  </svg>
);
