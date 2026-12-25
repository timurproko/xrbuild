// A fixture document in a tile. Its own document keeps the strict CSP and request mock, and the frame grows to the
// height of what the fixture drew, so a tile never scrolls inside itself.
import { useEffect, useRef } from 'react';
import type { FrameSpec } from './library.ts';

export function Frame({ src, height = 160, title }: FrameSpec & { title: string }) {
  const frame = useRef<HTMLIFrameElement>(null);
  useEffect(() => {
    const element = frame.current!;
    let observer: ResizeObserver | undefined;
    const fit = () => {
      const doc = element.contentDocument;
      if (!doc?.body) return;
      element.style.height = `${Math.max(height, Math.ceil(doc.documentElement.scrollHeight))}px`;
    };
    const loaded = () => {
      observer?.disconnect();
      const doc = element.contentDocument;
      if (!doc?.body) return;
      observer = new ResizeObserver(fit);
      observer.observe(doc.body);
      fit();
    };
    element.addEventListener('load', loaded);
    if (element.contentDocument?.readyState === 'complete' && element.contentDocument.location.href !== 'about:blank') loaded();
    return () => { element.removeEventListener('load', loaded); observer?.disconnect(); };
  }, [src, height]);
  return <iframe ref={frame} className="design-frame" src={src} title={title} sandbox="allow-scripts allow-same-origin" style={{ height }} data-fixture={src.split('?')[0]!.split('/').pop()!.replace('.html', '')} />;
}
