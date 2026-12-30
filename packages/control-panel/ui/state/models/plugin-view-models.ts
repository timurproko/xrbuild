import type { FormEvent } from 'react';
import type { Plugin, PluginSetting } from '../../shared/models/plugin-model.ts';

/** Options a plugin lists for a `choice` field, as the controller has them loaded (or loading) for the current dependencies. */
export type ChoiceEntry = { loading: boolean; options: Array<{ value: string; label: string; detail?: string }>; problem: string };

/** What the components need beyond the plugin itself, read while drawing and never changed by it. */
export interface PluginContext {
  choice(plugin: Plugin, setting: PluginSetting): ChoiceEntry | undefined;
  /** The Install, Sign in or Sign out whose job is running for this publisher, if any. */
  busy(publisher: string | undefined): string | null;
}

export type PluginListModel = { plugins: Plugin[]; selected: string | null; sort: 'name' | 'type'; onSelect(id: string): void; onSortMenu(button: HTMLButtonElement): void };

export type PluginSortMenuModel = { sort: 'name' | 'type' };

export type PluginDetailModel = {
  plugin: Plugin; ctx: PluginContext; hasSettings: boolean;
  actions: {
    openFolder(button: HTMLButtonElement): void;
    setEnabled(next: boolean): Promise<unknown>;
    reportError(error: unknown): void;
    changeSource(event: FormEvent<HTMLFormElement>): void;
    importSample(sample: { id: string; name: string; description?: string }): void;
    submitConfig(event: FormEvent<HTMLFormElement>, form: HTMLFormElement): void;
  };
};
