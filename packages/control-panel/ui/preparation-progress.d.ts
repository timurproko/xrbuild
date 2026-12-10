export const PREPARING_TITLE: string;
export const PREPARATION_STEPS: readonly string[];
export const CHECKING_STEP: string;
export interface PreparationState { at?: number; step?: string; failed?: string; log?: string }
export function preparationProgress(state?: PreparationState): { at: number; total: number };
export function preparationMessage(state?: PreparationState): string;
export function renderPreparationTitle(title: HTMLElement, state?: PreparationState): string;
export function preparationCard(doc?: Document): { element: HTMLDivElement; render(state?: PreparationState): string };
