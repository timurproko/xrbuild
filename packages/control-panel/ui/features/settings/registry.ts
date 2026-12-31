// The Settings card's section registry. One entry makes a section: its tab, its saved place among the tabs, its status
// dot and its panel all follow from it. Adding a section is one `registerSection` call (see docs/ui-components.md).
import type { ComponentType } from 'react';
import type { SettingsModel } from '../../state/types.ts';

export interface SectionProps { model: SettingsModel; entry: SectionEntry; epoch: number }

export interface SectionEntry {
  /** Stable: names the tab, its saved order and the panel's id (`settings-section-<key>`). */
  key: string;
  /** The tab's label and, expanded, the section's heading. */
  title: string;
  /** The tab's label when it differs from the title; the card heading keeps the title. */
  tabLabel?: string;
  /** Whether the app shows the section, from the active Run platform's features and what the model holds. */
  when(features: string[], model: SettingsModel): boolean;
  Component: ComponentType<SectionProps>;
  /** An action that follows its section title between the card header and the section heading. */
  HeadingAction?: ComponentType<SectionProps>;
  /** Extra classes of the section element beside `component-settings-group`. */
  className?: string;
}

let entries: readonly SectionEntry[] = [];
const listeners = new Set<() => void>();

/** Adds a section, or replaces the one with the same key; the returned function takes it away again. */
export function registerSection(entry: SectionEntry): () => void {
  const index = entries.findIndex(existing => existing.key === entry.key);
  entries = index < 0 ? [...entries, entry] : entries.map((existing, at) => at === index ? entry : existing);
  for (const listener of [...listeners]) listener();
  return () => {
    if (!entries.includes(entry)) return;
    entries = entries.filter(existing => existing !== entry);
    for (const listener of [...listeners]) listener();
  };
}

/** The registered sections, in registration order: the default of the saved tab order. */
export const registeredSections = (): readonly SectionEntry[] => entries;
export const subscribeSections = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };

export const sectionKeys = (): string[] => entries.map(entry => entry.key);
