import { Badge } from '../components/index.ts';

export type DependencyState = 'ready' | 'missing' | 'blocked' | 'installing' | 'restart-required';
export type DependencyInstall = 'toolchain' | 'native-deps';

const LABELS: Record<DependencyState, string> = { ready: 'Ready', missing: 'Missing', blocked: 'Blocked', installing: 'Installing', 'restart-required': 'Restart required' };

export interface DependencyStep { id: string; label: string; state: DependencyState; detail?: string; install?: DependencyInstall }
/** Several steps one installer covers, drawn as one group with a single Install or Repair button. */
export interface DependencyGroup { group: DependencyInstall; id: string; title: string; installLabel?: string; diagnostics: string[]; steps: DependencyStep[] }
export type DependencyRow = DependencyStep | DependencyGroup;

export interface DependenciesProps {
  rows: DependencyRow[];
  /** Installer buttons are unavailable while a setup runs or the status is being read. */
  disabled?: boolean;
  onInstall?: (action: DependencyInstall) => void;
}

const known = (state: string): DependencyState => (Object.hasOwn(LABELS, state) ? state : 'blocked') as DependencyState;
const tone = (state: DependencyState) => (state === 'ready' ? 'ok' : state === 'blocked' ? 'err' : 'neutral');

function StateBadge({ state }: { state: DependencyState }) {
  return <Badge tone={tone(state)}>{LABELS[state]}</Badge>;
}

function InstallButton({ action, label = 'Install', disabled, onInstall }: { action: DependencyInstall; label?: string; disabled?: boolean; onInstall?: DependenciesProps['onInstall'] }) {
  return <button type="button" className="xrb-setup-install" data-desktop-install={action} data-desktop-size-label={LABELS.missing} disabled={disabled} onClick={() => onInstall?.(action)}><span>{label}</span></button>;
}

/** The setup checklist: each prerequisite with its state, an Install button where one installer fixes it, and the reason where it cannot be fixed here. */
export function Dependencies({ rows, disabled, onInstall }: DependenciesProps) {
  return (
    <ol className="xrb-setup-list">
      {rows.map(row => {
        if ('group' in row) {
          return (
            <li key={row.id} className="xrb-setup-group" data-desktop-group={row.group}>
              <section aria-labelledby="desktop-build-tools-title">
                <header className="xrb-setup-group-header">
                  <div className="xrb-setup-heading"><h4 id="desktop-build-tools-title">{row.title}</h4>{row.installLabel ? <InstallButton action={row.group} label={row.installLabel} disabled={disabled} onInstall={onInstall} /> : null}</div>
                  {row.diagnostics.map(detail => <p key={detail} className="xrb-help">{detail}</p>)}
                </header>
                <ul className="xrb-setup-checks">
                  {row.steps.map(step => (
                    <li key={step.id} className="xrb-setup-step" data-desktop-step={step.id}>
                      <div className="xrb-setup-main"><span className="xrb-setup-label">{step.label}</span></div>
                      <div className="xrb-setup-state"><StateBadge state={known(step.state)} /></div>
                    </li>
                  ))}
                </ul>
              </section>
            </li>
          );
        }
        const state = known(row.state);
        return (
          <li key={row.id} className="xrb-setup-step xrb-setup-card" data-desktop-step={row.id}>
            <header className="xrb-setup-group-header">
              <div className="xrb-setup-heading">
                <strong className="xrb-setup-label">{row.label}</strong>
                <div className="xrb-setup-state">{row.install ? <InstallButton action={row.install} disabled={disabled} onInstall={onInstall} /> : <StateBadge state={state} />}</div>
              </div>
              {state === 'blocked' || state === 'restart-required' ? <p className="xrb-help">{row.detail}</p> : null}
            </header>
          </li>
        );
      })}
    </ol>
  );
}
