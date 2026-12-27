import type { ReactNode } from 'react';

export const pluginArtwork: Partial<Record<string, ReactNode>> = {
  tv: <>
    <path d="m22 11 10 10 10-10M17 51l-4 5m34-5 4 5" fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round" />
    <path fillRule="evenodd" d="M13 21h38a6 6 0 0 1 6 6v20a6 6 0 0 1-6 6H13a6 6 0 0 1-6-6V27a6 6 0 0 1 6-6Zm4 7a3 3 0 0 0-3 3v12a3 3 0 0 0 3 3h22a3 3 0 0 0 3-3V31a3 3 0 0 0-3-3H17Zm33 5a2 2 0 1 0 0 .01Zm0 8a2 2 0 1 0 0 .01Z" />
  </>,
};

export function PluginArtwork({ kind }: { kind: string }) {
  return <span className="plugin-symbol" aria-hidden="true"><span className="plugin-symbol-emoji plugin-symbol-tinted">
    <svg data-plugin-artwork={kind} viewBox="0 0 64 64" width="1em" height="1em" fill="currentColor" style={{ display:'block' }}>{pluginArtwork[kind]}</svg>
  </span></span>;
}
