import type { FormEvent } from 'react';
import type { Plugin } from '../../shared/models/plugin-model.ts';
import type { PluginContext } from './plugin-view-models.ts';

export type SettingsRow = { id: string; name: string; meta: string; icon: { symbol: string; detailed?: boolean } | { plugin: Plugin }; enabled?: boolean; custom?: boolean };

export type SettingsFiltersModel = { rows: SettingsRow[]; selected: string; onSelect(id: string): void };

export type SettingsContentModel = { filter: string; plugins: Plugin[]; theme: string; appDataFolder: string; ctx: PluginContext; onConfigSubmit(event: FormEvent<HTMLFormElement>, form: HTMLFormElement): void };
