// Types of the platform catalog (platform-declarations.js).
import type { CheckedRunDeclarationV1, RunDeclarationAdmission } from './run-declaration.js';
import type { PlatformSlotMapping } from './platform-order.js';
import type { RunRegistryEntry } from './run-model.js';

export const PLATFORM_SLOT_MAPPING: PlatformSlotMapping;
export const TARGET_CAPABILITIES: Readonly<{ host: Readonly<{ debugOverlay?: boolean }>; webxr: Readonly<{ debugOverlay?: boolean }> }>;
export function platformCapabilities(manifest: { target?: string; platform?: string } | null | undefined, plugins?: { platformCapabilities?: Record<string, { debugOverlay?: boolean }> } | null): { debugOverlay?: boolean };
export const BUILTIN_RUN_ADMISSION: Readonly<RunDeclarationAdmission>;
export const BUILTIN_RUN_DECLARATIONS: Readonly<{ desktop: Readonly<CheckedRunDeclarationV1>; browser: Readonly<CheckedRunDeclarationV1> }>;
export const BUILTIN_RUN_ENTRIES: readonly Readonly<RunRegistryEntry>[];
export const RESERVED_RUN_MARKERS: readonly string[];
