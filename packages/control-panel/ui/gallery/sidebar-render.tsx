// The gallery's sidebar lists (the case navigation and the component catalog's example), drawn by the panel's own sidebar
// components so they cannot drift from the Apps list. One React root per container keeps the buttons across a redraw, so
// focus and listeners survive.
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import type { ButtonHTMLAttributes } from 'react';
import { SidebarAdd, SidebarEmpty, SidebarItem, SidebarList, SidebarSection } from '/design-system/composites/sidebar-list.tsx';

export type SidebarItemModel = { label: string; onClick?: () => void } & ButtonHTMLAttributes<HTMLButtonElement>;
export type SidebarSectionModel = { heading?: string | null; items: SidebarItemModel[]; empty?: string };
export type SidebarModel = { heading: string; sections: SidebarSectionModel[]; add?: { label: string; onClick?: () => void } & ButtonHTMLAttributes<HTMLButtonElement> };

const roots = new WeakMap<Element, Root>();

export function renderSidebar(container: Element, model: SidebarModel) {
  const root = roots.get(container) ?? createRoot(container);
  roots.set(container, root);
  flushSync(() => root.render(
    <>
      <h2 className="xrb-workspace-sidebar-heading xrb-section-label">{model.heading}</h2>
      <SidebarList>
        {model.sections.map((section, index) => (
          <SidebarSection key={section.heading ?? index} heading={section.heading ?? undefined}>
            {section.items.length ? section.items.map(({ label, ...rest }) => <SidebarItem key={label} {...rest}>{label}</SidebarItem>) : <SidebarEmpty>{section.empty}</SidebarEmpty>}
          </SidebarSection>
        ))}
        {model.add ? <SidebarAdd {...model.add}>{model.add.label}</SidebarAdd> : null}
      </SidebarList>
    </>,
  ));
}
