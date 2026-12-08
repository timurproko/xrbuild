// The signed-in Azure account, through the Azure command-line tool. This module is the only place that knows how a
// token is obtained, so a built-in sign-in could replace the tool later without touching the publisher or the panel.
import { SignInNeeded, ToolMissing } from './cli.mjs';

export const MANAGEMENT_RESOURCE = 'https://management.azure.com/';
export const STORAGE_RESOURCE = 'https://storage.azure.com/';
const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const line = (value, max) => typeof value === 'string' ? value.replace(/[\x00-\x1f\x7f]/g, ' ').trim().slice(0, max) : '';

/** `az account show` as the panel's account row: name and directory, never a token. */
export function accountFromShow(show) {
  const name = line(show?.user?.name, 120);
  if (!name) return { state: 'signedOut' };
  const subscription = line(show?.name, 80);
  return { state: 'signedIn', name, ...(subscription ? { detail: `Azure · ${subscription}` } : {}) };
}

export function createAccount(cli) {
  return {
    /** Read-only: the tool's current sign-in on this computer. */
    async status() {
      if (!cli.installed()) return { state: 'unavailable', problem: 'The Azure command-line tool is not installed. Install it above.' };
      try {
        const account = accountFromShow(await cli.json(['account', 'show'], { timeoutMs: 15000 }));
        if (account.state !== 'signedIn') return account;
        // `account show` reads the cached profile and still succeeds after the refresh token expired: ask for a token,
        // so an expired sign-in shows Sign in rather than a name with only Sign out.
        try { await cli.json(['account', 'get-access-token', '--resource', MANAGEMENT_RESOURCE], { timeoutMs: 30000 }); }
        catch (error) { if (error instanceof SignInNeeded) return { state: 'signedOut', problem: 'Your Azure sign-in expired. Sign in again.' }; }
        return account;
      }
      catch (error) {
        if (error instanceof SignInNeeded) return { state: 'signedOut' };
        if (error instanceof ToolMissing) return { state: 'unavailable', problem: 'The Azure command-line tool is not installed. Install it above.' };
        return { state: 'unavailable', problem: line(error.message, 300) || 'The sign-in could not be read.' };
      }
    },
    /** The tool's browser login; Cancel stops the tool. */
    async signIn({ log, signal }) {
      log('Opening the Microsoft sign-in page in your browser. Finish signing in there.');
      await cli.stream(['login'], { log: (text) => { if (!/^\s*[[{]/.test(text)) log(line(text, 300)); }, signal });
      log('Signed in.');
    },
    async signOut({ log }) {
      await cli.stream(['logout'], { log: () => {}, timeoutMs: 30000 });
      log('Signed out of Azure on this computer.');
    },
    /**
     * A short-lived access token for one operation, for the management or the storage endpoint. It is returned to the
     * caller only, never logged; an expired sign-in fails here, before anything changes.
     */
    async token(resource, subscription) {
      if (![MANAGEMENT_RESOURCE, STORAGE_RESOURCE].includes(resource)) throw Error('Unknown Azure resource');
      const args = ['account', 'get-access-token', '--resource', resource];
      if (subscription !== undefined) {
        if (!GUID.test(subscription)) throw Error('The subscription ID is invalid.');
        args.push('--subscription', subscription);
      }
      const answer = await cli.json(args, { timeoutMs: 30000 });
      if (typeof answer?.accessToken !== 'string' || !answer.accessToken) throw Error('The Azure command-line tool returned no access token.');
      return answer.accessToken;
    },
  };
}
