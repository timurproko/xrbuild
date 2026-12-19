export interface AppSettingSection { label: string; settings: string[] }
export const MAX_APP_SETTING_SECTIONS: number;
export function appSettingSectionErrors(value: unknown, settingIds: readonly string[]): Array<{ field: string; message: string }>;
export function appSettingTabs<S extends { id: string }>(settings: readonly S[], sections: unknown): Array<{ key: string; title: string; settings: S[] }>;
