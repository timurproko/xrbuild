// A skipped selected gate is not a successful required aggregate. Drafts emit no aggregate.
export function requiredProblems(needs, event) {
  const problems = [];
  const expect = (name, result) => { if (needs[name]?.result !== result) problems.push(`${name}: expected ${result}, got ${needs[name]?.result ?? 'missing'}`); };
  expect('readiness', 'success');
  if (needs.readiness?.outputs?.ready !== 'true') problems.push('candidate is not ready');
  for (const name of ['changes', 'names', 'openspec', 'public-build']) expect(name, 'success');
  // control-panel is the four-shard matrix. It runs for a Node or an Embedded selection: a native-host-only change selects Embedded alone.
  for (const [name, outputs] of [['node', ['node']], ['control-panel', ['node', 'embedded']], ['embedded', ['embedded']]]) {
    const selections = outputs.map(output => needs.changes?.outputs?.[output]);
    if (!selections.every(selected => ['true', 'false'].includes(selected))) problems.push(`${name} selection is missing`);
    expect(name, selections.includes('true') ? 'success' : 'skipped');
  }
  expect('native', ['schedule', 'workflow_dispatch'].includes(event) ? 'success' : 'skipped');
  return problems;
}
if (process.env.NEEDS) {
  const problems = requiredProblems(JSON.parse(process.env.NEEDS), process.env.EVENT);
  if (problems.length) { console.error(problems.join('\n')); process.exitCode = 1; }
}
