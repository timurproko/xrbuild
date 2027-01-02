import { createServer, type PanelServer, type ServerOptions } from './server.ts';
import { pluginEnvironment } from './plugin-api-location.ts';
import { issueDevelopmentIdentityStore } from './dev-identity-store.ts';
import { useDevelopmentIdentityStore } from './plugin-service.ts';
import { configureOutputRetention, scheduleOutputRetention } from './cache-maintenance.ts';
import { cleanupLedgerFile, originalXrbuildHome } from './cleanup-pending.ts';
import { log, openLog, panelLogFile, WORKSPACE } from './env.ts';
import { keepServingAfterStrayErrors } from './stray-errors.ts';
import { ServiceRebuildRequired } from './service-artifacts.ts';

keepServingAfterStrayErrors('panel worker');

let panel: PanelServer | null = null;
let state: 'empty' | 'preparing' | 'prepared' | 'activating' | 'active' | 'stopping' = 'empty';
const send = (message: object) => { if (process.connected) process.send?.(message); };

async function stop() {
  if (state === 'stopping') return;
  const active = state === 'active';
  state = 'stopping';
  try {
    if (panel) {
      if (active) await panel.close();
      else { panel.assetWatcher?.close(); await panel.managedTools.close(); await panel.panel.dispose(); }
    }
  } catch (error) {
    // Stray rejections are logged and survived, so nothing else ends a worker whose stop failed and Quit would wait for
    // it forever. The front names this reason when the worker did not release its services.
    const failure = { type: 'failed', message: (error as Error).message };
    if (process.connected) process.send?.(failure, undefined, undefined, () => process.exit(1));
    else process.exit(1);
    return;
  }
  process.exit(0);
}

process.on('SIGINT', () => {});
process.on('disconnect', () => { void stop(); });
process.on('message', message => {
  void (async () => {
    const command = message as { type: string; options?: ServerOptions; message?: string; code?: 'rebuild-required'; recoverInitial?: boolean };
    if (command.type === 'prepare' && state === 'empty' && command.options) {
      state = 'preparing';
      openLog(false, panelLogFile(command.options.workspace ?? WORKSPACE));
      panel = createServer(command.options);
      panel.panel.warmRestartEnabled = true;
      Object.assign(process.env, pluginEnvironment(panel.panel.repo));
      await Promise.all([
        panel.panel.prepareInitialServices().catch(error => {
          if (!command.recoverInitial) throw error;
          log(`[panel] Initial plugin discovery needs recovery: ${(error as Error).message}`);
        }),
        panel.panel.rememberUpdateStartup(),
        panel.panel.prepareActivatedWorkspace().catch(error => log(`[panel] Could not resume Update: ${(error as Error).message}`)),
      ]);
      state = 'prepared';
      if (!command.recoverInitial) log('[panel] Replacement prepared');
      send({ type: 'prepared' });
    } else if (command.type === 'activate' && state === 'prepared' && panel) {
      state = 'activating';
      const identityStore = await issueDevelopmentIdentityStore(process.env);
      if (identityStore && !identityStore.available) log(`[panel] ${identityStore.problem}`);
      useDevelopmentIdentityStore(identityStore);
      const preparedCatalog = await panel.panel.loadInitialServices();
      await panel.managedTools.prepareConfigured(preparedCatalog);
      await panel.panel.resumeActivatedWorkspace().catch(error => log(`[panel] Could not resume Update: ${(error as Error).message}`));
      await new Promise<void>((resolve, reject) => {
        panel!.server.once('error', reject);
        panel!.server.listen(0, '127.0.0.1', () => resolve());
      });
      const address = panel.server.address();
      if (!address || typeof address === 'string') throw new Error('The panel did not open a loopback listener');
      panel.panel.onRestart = () => send({ type: 'restart', update: !!panel!.panel.pendingUpdateActivation });
      panel.panel.onQuit = () => { send({ type: 'quit' }); void stop(); };
      state = 'active';
      configureOutputRetention({ ledger: cleanupLedgerFile(originalXrbuildHome()), core: panel.panel.repo, workspace: panel.panel.workspace, projects: panel.panel.projects, log });
      void scheduleOutputRetention({ kind: 'startup-idle' });
      void panel.panel.refreshEmbeddedWorkingCopies('after start');
      send({ type: 'active', port: address.port, instanceId: panel.panel.instanceId });
    } else if (command.type === 'transfer-check' && state === 'active' && panel) {
      send({ type: panel.panel.canWarmTransfer() ? 'transfer-idle' : 'transfer-busy' });
    } else if (command.type === 'transfer' && state === 'active' && panel) {
      send({ type: panel.panel.tryWarmTransfer() ? 'transfer-ready' : 'transfer-busy' });
    } else if (command.type === 'preparation-failed' && state === 'active' && panel) {
      panel.panel.failWarmPreparation(command.message || 'The replacement panel could not prepare', command.code);
    } else if (command.type === 'shutdown') {
      await stop();
    } else {
      throw new Error(`Unexpected worker command ${command.type} in ${state}`);
    }
  })().catch(error => {
    const failure = { type: 'failed', message: (error as Error).message, ...(error instanceof ServiceRebuildRequired ? { code: error.code } : {}) };
    if (state === 'stopping') {
      if (process.connected) process.send?.(failure, undefined, undefined, () => process.exit(1));
      else process.exit(1);
    } else {
      send(failure);
      void stop().catch(() => process.exit(1));
    }
  });
});
