import { useLayoutEffect, useRef } from 'react';
import { registerSection, type SectionProps } from '../registry.ts';

/**
 * The Controllers tab of the Display group: both controllers' bindings, which controller-mapping.js draws into the island.
 * They are a Headset Run value, so the group's Run presets menu is their only preset menu. The tab's own title is the
 * section heading.
 */
function Controllers({ model }: SectionProps) {
  const island = useRef<HTMLDivElement>(null);
  const { mountControllers } = model.actions;
  useLayoutEffect(() => (island.current ? mountControllers(island.current) : undefined), [mountControllers]);
  return <div ref={island} className="controller-settings" data-controller-group="" data-react-island=""></div>;
}

registerSection({ key: 'controllers', title: 'Controllers', when: (_features, model) => !!model.app.controllers, Component: Controllers });
