#!/usr/bin/env node
// Run with current sources after a pull; no plugin module from the old panel is executed.
import { REPO, WORKSPACE, workspaceFromArgs } from './env.ts';
import { rebuildServiceInputs } from './service-artifacts.ts';
import { workerJobContext } from './jobs.ts';

const workspace = workspaceFromArgs(process.argv.slice(2)) ?? WORKSPACE;
const { ctx, dispose } = workerJobContext();
try {
  await rebuildServiceInputs(REPO, workspace, ctx);
} catch (error) {
  console.error((error as Error).message);
  process.exitCode = 1;
} finally { dispose(); }
