// What a page file under pages/ holds. The list in pages.ts owns a page's id, group and name; the file owns the rest.
import type { ReactNode } from 'react';

/** A document under fixtures/ drawn in a frame, for what needs its own page: mocked requests or a script that draws it. */
export interface FrameSpec { src: string; height?: number }

export interface Variant {
  /** One or two words: the state this tile shows. */
  label: string;
  /** Drawn in the tile by the component itself. */
  node?: ReactNode;
  frame?: FrameSpec;
  /** The tile's markup is not drawn by a component: a script finishes it after it is drawn, so the shared enhancers must reach it. */
  plain?: boolean;
  /** The tile takes the whole row. */
  wide?: boolean;
}

export interface PageContent {
  /** One line: what the component is for. */
  description: string;
  /** Where the app draws it, in a few words. */
  usedIn: string;
  variants: Variant[];
  /** The tables of the tokens the page lists, a tile each; a Tokens page has them, a component page none. */
  tokens?: Variant[];
  usage: {
    /** The import line, as written in the panel's code. */
    import: string;
    /** The smallest use, shown as code. */
    code: string;
    /** The use drawn live under the code; the first variant when left out. */
    live?: ReactNode;
  };
}

export const definePage = (content: PageContent): PageContent => content;
