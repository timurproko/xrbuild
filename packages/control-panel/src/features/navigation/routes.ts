import type { PanelFeature } from '../../platform/routes.ts';
import { defineRoute as route } from '../../platform/define-route.ts';

interface NavigationPorts {
  managedTools: { navigation(): Promise<{ tools: unknown[]; error?: string }> };
  debugTools: { available(): Promise<boolean> };
  developerMode: boolean;
}

export const navigation: PanelFeature = { id: 'navigation', routes: [
  route<NavigationPorts>('GET', 'navigation', 'navigation', 'wait', false, async ({ url }, navigation) => {
    if (!navigation || !url) return undefined;
    const result = await navigation.managedTools.navigation();
    return { status: 200, body: { ...result, tools: [...result.tools,
      ...(await navigation.debugTools.available() ? [{ id: 'debug', label: 'Debug', url: new URL('/debug/', url).href }] : []),
      ...(navigation.developerMode ? [{ id: 'design-system', label: 'Design', url: new URL('/design', url).href }] : []),
    ] } };
  }),
] };
