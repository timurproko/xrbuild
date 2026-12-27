import type { ReactNode } from 'react';

export const pluginArtwork: Partial<Record<string, ReactNode>> = {
  tv: <>
    <path d="m22 11 10 10 10-10M17 51l-4 5m34-5 4 5" fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round" />
    <path fillRule="evenodd" d="M13 21h38a6 6 0 0 1 6 6v20a6 6 0 0 1-6 6H13a6 6 0 0 1-6-6V27a6 6 0 0 1 6-6Zm4 7a3 3 0 0 0-3 3v12a3 3 0 0 0 3 3h22a3 3 0 0 0 3-3V31a3 3 0 0 0-3-3H17Zm33 5a2 2 0 1 0 0 .01Zm0 8a2 2 0 1 0 0 .01Z" />
  </>,
  monitor: <path fillRule="evenodd" d="M10 10h44a5 5 0 0 1 5 5v27a5 5 0 0 1-5 5H37v5h8a2 2 0 0 1 0 4H19a2 2 0 0 1 0-4h8v-5H10a5 5 0 0 1-5-5V15a5 5 0 0 1 5-5Zm0 6v23h44V16H10Z" />,
  visor: <>
    <path d="M5 31v-6a12 12 0 0 1 12-12h30a12 12 0 0 1 12 12v6" fill="none" stroke="currentColor" strokeWidth="5" strokeLinecap="round" />
    <path fillRule="evenodd" d="M10 24h44a8 8 0 0 1 8 8v9a9 9 0 0 1-9 9H41a7 7 0 0 1-5-2l-4-4-4 4a7 7 0 0 1-5 2H11a9 9 0 0 1-9-9v-9a8 8 0 0 1 8-8Zm4 7a3 3 0 0 0-3 3v6a3 3 0 0 0 3 3h8a3 3 0 0 0 3-3v-6a3 3 0 0 0-3-3h-8Zm28 0a3 3 0 0 0-3 3v6a3 3 0 0 0 3 3h8a3 3 0 0 0 3-3v-6a3 3 0 0 0-3-3h-8Z" />
  </>,
  cloud: <path d="M17 51a12 12 0 0 1-1-24 16 16 0 0 1 30-7 12 12 0 0 1 3 4 13.5 13.5 0 0 1 0 27H17Z" />,
  globe: <g fill="none" stroke="currentColor" strokeWidth="4.5">
    <circle cx="32" cy="32" r="24" /><ellipse cx="32" cy="32" rx="11" ry="24" />
    <path d="M8 32h48M13 18c11 5 27 5 38 0m-38 28c11-5 27-5 38 0" />
  </g>,
  joystick: <>
    <circle cx="32" cy="14" r="9" /><rect x="29" y="20" width="6" height="20" rx="2" />
    <path d="M20 42a12 9 0 0 1 24 0z" />
    <path fillRule="evenodd" d="M13 42h38a5 5 0 0 1 5 5v4a5 5 0 0 1-5 5H13a5 5 0 0 1-5-5v-4a5 5 0 0 1 5-5Zm38 7a3 3 0 1 0-6 0 3 3 0 1 0 6 0Z" />
  </>,
};

export function PluginArtwork({ kind }: { kind: string }) {
  return <span className="plugin-symbol" aria-hidden="true"><span className="plugin-symbol-emoji plugin-symbol-tinted">
    <svg data-plugin-artwork={kind} viewBox="0 0 64 64" width="1em" height="1em" fill="currentColor" style={{ display:'block' }}>{pluginArtwork[kind]}</svg>
  </span></span>;
}
