export type HandPlatform = 'native' | 'webxr';
export interface HandAvailabilityProvider { owner: string; id: string; label: string; transport: string; purpose: string; available: boolean; reason: string }
export interface HandAvailability<P extends HandAvailabilityProvider = HandAvailabilityProvider> { available: boolean; provider: P | null; reason: string; mismatch: boolean }
export const HAND_PLATFORM_LABELS: Readonly<Record<HandPlatform, string>>;
export function handAvailability<P extends HandAvailabilityProvider>(selection: { exists: boolean; provider: { owner: string; id: string } | null }, providers: P[], platform: HandPlatform): HandAvailability<P>;
export function handAvailabilityByPlatform<P extends HandAvailabilityProvider>(selection: { exists: boolean; provider: { owner: string; id: string } | null }, providers: P[]): Record<HandPlatform, HandAvailability<P>>;
