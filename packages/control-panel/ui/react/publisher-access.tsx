// A publisher's sign-in and prerequisite on its plugin's Settings. The same markup publisherAccessHtml writes for the
// design gallery (test/publisher-access-parity.test.ts keeps the two equal); the panel binds the actions by their data
// attributes (data-publisher-action, data-publisher).
import type { ReactNode } from 'react';
import { Help } from './blocks.tsx';

type Status = Record<string, any>;
type Access = { disabled?: boolean; busy?: string | null };

function AccountRow({ name, account, busy, lock }: { name: string; account: Status | undefined; busy: string | null; lock: boolean }) {
  // null: the sign-in could not be read at discovery (for example, the prerequisite was just installed).
  const state: string = account?.state ?? 'unavailable';
  const who: ReactNode = state === 'signedIn'
    ? <><span className="xrb-status-dot ok" aria-hidden="true" /><span className="settings-account-text"><strong>{account!.name}</strong>{account!.detail ? <Help>{account!.detail}</Help> : null}</span></>
    : state === 'signedOut'
      ? <><span className="xrb-status-dot warn" aria-hidden="true" /><span className="settings-account-text"><strong>Not signed in</strong>{account?.problem ? <Help>{account.problem}</Help> : null}</span></>
      : <><span className="xrb-status-dot warn" aria-hidden="true" /><span className="settings-account-text"><strong>Sign-in unavailable</strong><Help>{account?.problem ?? 'The sign-in could not be read. Try again later.'}</Help></span></>;
  const action = state === 'signedIn' ? 'sign-out' : state === 'signedOut' ? 'sign-in' : null;
  return (
    <div className="settings-publisher-access settings-account" data-publisher-access={name} data-access-state={state}>
      <span className="settings-account-label">Account</span>
      <div className="settings-account-row"><div className="settings-account-who" role="status">{who}</div>
        {action ? <button type="button" className="action-button" data-publisher-action={action} data-publisher={name} aria-busy={busy === action ? true : undefined} disabled={lock}>{action === 'sign-in' ? 'Sign in' : 'Sign out'}</button> : null}
      </div>
    </div>
  );
}

/**
 * What stands between a publisher and publishing: Install with the Prerequisite chip while its prerequisite is missing, the
 * reason alone when it cannot be installed, otherwise the account row (name and Sign out, Sign in, or the reported problem).
 * `status` is one `destinationStatus` entry of the plugin inventory; `busy` names the action whose job is running.
 */
export function PublisherAccess({ status, disabled = false, busy = null }: { status: Status | null | undefined } & Access) {
  if (!status?.publisher) return null;
  const name: string = status.publisher, setup = status.setup, lock = disabled || !!busy, account = status.account;
  if (setup && setup.state !== 'ready') {
    const installable = setup.state === 'setup-required';
    return (
      <>
        {['signedIn', 'signedOut'].includes(account?.state) ? <AccountRow name={name} account={account} busy={busy} lock={lock} /> : null}
        <div className="settings-publisher-access settings-prerequisite" data-publisher-access={name} data-access-state={installable ? 'setup-required' : 'blocked'}>
          <div className="settings-prerequisite-head">
            {installable ? <button type="button" className="xrb-setup-install" data-publisher-action="setup" data-publisher={name} aria-busy={busy === 'setup' ? true : undefined} disabled={lock}><span>{setup.action ?? 'Install'}</span></button> : null}
            <span className="state busy">Prerequisite</span>
          </div>
          {setup.reason ? <Help as="p">{setup.reason}</Help> : null}
        </div>
      </>
    );
  }
  if (!Object.hasOwn(status, 'account')) return null;
  return (
    <>
      <AccountRow name={name} account={account} busy={busy} lock={lock} />
      {status.configured && status.origin && account?.state === 'signedIn'
        ? <div className="settings-publisher-access settings-site"><span className="settings-account-label">Site address</span><div className="settings-account-who"><span className="settings-account-text">{status.origin}</span></div></div> : null}
    </>
  );
}
