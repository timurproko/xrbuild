import { defineFeature } from '../../platform/routes.ts';

export interface NavigationRoutePorts {
  managedTools: { navigation(): Promise<{ tools: unknown[]; error?: string }> };
  debugTools: { available(): Promise<boolean> };
  developerMode: boolean;
}

export const navigation = defineFeature<NavigationRoutePorts>('navigation', (navigation, route) => [
  route('GET', 'navigation', 'wait', false, async ({ url }) => {
    const result = await navigation.managedTools.navigation();
    return { status: 200, body: { ...result, tools: [...result.tools,
      ...(await navigation.debugTools.available() ? [{ id: 'debug', label: 'Debug', url: new URL('/debug/', url).href }] : []),
      ...(navigation.developerMode ? [{ id: 'design-system', label: 'Design', url: new URL('/design', url).href }] : []),
    ] } };
  }),
]);
