import { useLayoutEffect, useRef } from 'react';
import { Grid, SecondaryTabs, SelectField } from '../../../design-system/components/index.ts';
import { useStoredValue } from '../../../shared/storage.ts';
import { registerSection, type SectionProps } from '../registry.ts';

const HAND_LABELS = { left: 'Left', right: 'Right' } as const;

/**
 * The Controllers tab of the Display group: the bindings of one controller at a time, which controller-mapping.js draws into
 * the island beside that controller's drawing. Left and Right are secondary tabs, and the chosen one is kept in this browser;
 * a platform that declares one side shows that side with its title and no tabs. The bindings are a Headset Run value, so
 * the group's Run presets menu is their only preset menu. The tab's own title is the section heading.
 */
function Controllers({ model }: SectionProps) {
  const island = useRef<HTMLDivElement>(null);
  const { mountControllers } = model.actions;
  const hands = model.app.controllers?.hands ?? [];
  const [stored, store] = useStoredValue('panel.controllersHand');
  const tabbed = hands.length > 1;
  const hand = tabbed ? hands.find(side => side === stored) ?? hands[0] : undefined;
  useLayoutEffect(() => {
    const host = island.current;
    if (!host) return undefined;
    let undo: (() => void) | undefined, cancelled = false;
    // The map is its own React root: drawn with flushSync and taken away by unmounting that root, then emptying its host.
    // Inside this card's commit React refuses the first and puts the unmount off until the commit ends, by when the host is
    // already empty, so the late unmount threw removeChild's NotFoundError. Both happen right after the commit instead.
    queueMicrotask(() => { if (!cancelled) undo = mountControllers(host, hand) ?? undefined; });
    return () => { cancelled = true; if (undo) queueMicrotask(undo); };
  }, [mountControllers, hand]);
  const modes = model.pointer?.controllerModels;
  return (<>
    {modes ? <Grid className="settings-grid"><SelectField {...modes} /></Grid> : null}
    {!tabbed ? <div ref={island} className="controller-settings" data-controller-group="" data-react-island="" /> : (
      <div className="ds-stack controller-settings-tabs">
        <SecondaryTabs label="Controller" idPrefix="controller-hand-tab-" selected={hand!} onSelect={store}
          tabs={hands.map(side => ({ key: side, label: HAND_LABELS[side], panelId: 'controller-hand-panel' }))} />
        <div ref={island} id="controller-hand-panel" role="tabpanel" aria-labelledby={`controller-hand-tab-${hand}`}
          className="controller-settings" data-controller-group="" data-react-island=""></div>
      </div>
    )}
  </>);
}

registerSection({ key: 'controllers', title: 'Controllers', when: (_features, model) => !!model.app.controllers, Component: Controllers });
