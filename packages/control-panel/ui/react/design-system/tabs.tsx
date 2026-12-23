import type { KeyboardEvent, ReactNode } from 'react';
import { navigateTab } from '../../tab-reorder.js';

export interface TabModel { key: string; label: string; panelId: string; dot?: 'warning' | 'neutral' | null; dotLabel?: string }

/**
 * An ARIA tab strip. Arrow keys, Home and End select; Alt+Left and Alt+Right move a tab (tab-reorder.js keeps the saved
 * order and announces it). The strip asks the shared
 * tab enhancement (data-react-enhance) for its sliding underline and card-height animation.
 */
export function Tabs({ label, stripId, className = '', hidden, tabs, selected, onSelect, idPrefix }:
  { label: string; stripId: string; className?: string; hidden?: boolean; tabs: TabModel[]; selected: string | null; onSelect(key: string): void; idPrefix: string }) {
  const keydown = (event: KeyboardEvent<HTMLDivElement>) => {
    const tab = (event.target as HTMLElement).closest<HTMLElement>('[role="tab"]');
    const next = tab && navigateTab(event.nativeEvent, tab);
    if (next) { onSelect(next.dataset.tab!); next.focus(); }
  };
  return (
    <div className={`xrb-tabs ${className}`.trim()} role="tablist" aria-label={label} data-xrb-tabs-id={stripId} data-react-enhance="" data-xrb-keep-hidden-order="" hidden={hidden} onKeyDown={keydown}>
      {tabs.map(tab => {
        const text = tab.dot ? <span className="xrb-tab-label">{tab.label}</span> : tab.label;
        return (
          <button key={tab.key} type="button" className="xrb-tab" id={`${idPrefix}${tab.key}`} data-tab={tab.key} role="tab" aria-controls={tab.panelId}
            aria-selected={selected === tab.key} tabIndex={selected === tab.key ? 0 : -1}
            data-dot={tab.dot ?? undefined} aria-description={tab.dot ? tab.dotLabel : undefined} onClick={() => onSelect(tab.key)}>{text}</button>
        );
      })}
    </div>
  );
}

/** The chevron that folds a card; only it toggles, and the owner keeps the choice. */
export function CollapseButton({ name, controls, collapsed, onToggle, label }: { name: string; controls: string; collapsed: boolean; onToggle(): void; label: string }) {
  return (
    <button type="button" className="xrb-icon-button card-collapse" data-collapse={name} aria-controls={controls} aria-expanded={!collapsed}
      aria-label={`${collapsed ? 'Expand' : 'Collapse'} ${label}`} data-tooltip={collapsed ? 'Expand' : 'Collapse'}
      onClick={onToggle}><span className="card-chevron" aria-hidden="true" /></button>
  );
}

type FoldingTabControlsProps = Omit<Parameters<typeof Tabs>[0], 'hidden'> & {
  collapseName: string;
  collapseLabel: string;
  collapsed: boolean;
  onToggle(): void;
  children?: ReactNode;
};

export function FoldingTabControls({ collapseName, collapseLabel, collapsed, onToggle, children, ...tabProps }: FoldingTabControlsProps) {
  return (
    <>
      {tabProps.tabs.length ? <Tabs {...tabProps} hidden={!collapsed} /> : null}
      {children}
      {tabProps.tabs.length ? (
        <CollapseButton name={collapseName} controls={tabProps.stripId} collapsed={collapsed} onToggle={onToggle} label={collapseLabel} />
      ) : null}
    </>
  );
}

