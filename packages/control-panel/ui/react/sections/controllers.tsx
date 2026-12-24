import { useLayoutEffect, useRef } from 'react';
import { registerSection, type SectionProps } from '../registry.ts';

/**
 * The Controllers tab of the Display group: the app's controller schemas, which controller-mapping.js draws into the island
 * and whose schema menu sits in the heading. The tab's own title is the section heading.
 */
function Controllers({ model }: SectionProps) {
  const island = useRef<HTMLDivElement>(null);
  const { mountControllers } = model.actions;
  useLayoutEffect(() => (island.current ? mountControllers(island.current) : undefined), [mountControllers]);
  return <div ref={island} className="controller-settings" data-controller-group="" data-react-island="">
    <div className="settings-subgroup-heading"><span className="controller-presets" data-controller-presets=""></span></div>
  </div>;
}

registerSection({ key: 'controllers', title: 'Controllers', when: (_features, model) => !!model.app.controllers, Component: Controllers });
