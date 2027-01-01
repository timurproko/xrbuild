import { useLayoutEffect, useRef, useState } from 'react';
import { Button } from '../../design-system/components/index.ts';
import type { CheckRun, TestState } from '../../shared/models/debug-tests.ts';
import { drawPackageSetupRows, openPackageSetupChecklist } from '../console/package-setup.js';
import { followStartedJobInPlace, reserveJobProgress, type RebuildJob } from '../console/rebuild-dialog.ts';
import { testApi } from './test-files.tsx';

type Setup = NonNullable<CheckRun['headsetSetup']>;

async function install(run: string, step: string, acceptTerms: boolean) {
  const job = await testApi<RebuildJob>('/headset-setup', { run, step, acceptTerms });
  const progress = reserveJobProgress();
  await followStartedJobInPlace(location.origin, job, { progress, onComplete: result => {
    if (result.state === 'done') progress.close();
  } });
  while (progress.open) await new Promise(resolve => setTimeout(resolve, 200));
}

export function HeadsetSetup({ run, setup }: { run: string; setup: Setup }) {
  const host = useRef<HTMLDivElement>(null), checked = useRef(new Set<string>());
  const [pressed, setPressed] = useState(false), pressing = useRef(false);
  const [inlineRefused, setInlineRefused] = useState(false);
  const checklist = useRef<AbortController | null>(null);
  const statusKey = JSON.stringify(setup.status);
  useLayoutEffect(() => () => checklist.current?.abort(), [run]);
  useLayoutEffect(() => {
    drawPackageSetupRows(host.current!, setup.status, checked.current, setup.working || pressed, async (step, accepted) => {
      if (pressing.current) return;
      pressing.current = true;
      setPressed(true);
      try { await install(run, step.id, accepted); setInlineRefused(false); }
      catch { setInlineRefused(true); }
      finally { pressing.current = false; setPressed(false); }
    });
  }, [run, statusKey, setup.working, pressed]);
  const open = async () => {
    if (checklist.current) return;
    const controller = new AbortController();
    checklist.current = controller;
    const refresh = async () => {
      const { active } = await testApi<TestState>();
      return active?.id === run ? active.headsetSetup?.status ?? null : null;
    };
    try {
      await openPackageSetupChecklist({ label: 'Headset', status: setup.status, refresh, refreshOnOpen: true,
        untilAborted: controller.signal, install: async (step, accepted) => { await install(run, step.id, accepted); return refresh(); } });
    } finally { checklist.current = null; }
  };
  const installable = setup.status.steps?.some(step => step.state === 'missing' && step.installable);
  return <>
    <div ref={host} role="group" aria-label="Headset Setup" />
    {(inlineRefused || !installable) && <Button action disabled={setup.working || pressed} onClick={() => void open()}>Open Headset Setup</Button>}
  </>;
}
