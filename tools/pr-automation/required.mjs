// A skipped selected gate is not a successful required aggregate. Drafts emit no aggregate.
// A ready pull request held for OpenSpec finalization fails here until the delivery bot archives its change.
export function requiredProblems(needs, event, native = false) {
  const changes = needs.changes?.outputs ?? {};
  if (changes.hold === 'true') return ['waiting for OpenSpec finalization'];
  const problems = [];
  const expect = (name, result) => { if (needs[name]?.result !== result) problems.push(`${name}: expected ${result}, got ${needs[name]?.result ?? 'missing'}`); };
  expect('changes', 'success');
  if (changes.ready !== 'true') problems.push('candidate is not ready');
  for (const name of ['names', 'public-build']) expect(name, 'success');
  // control-panel is the shard matrix of the Node selection; GitHub reports one result for all its shards.
  for (const [name, output] of [['node', 'node'], ['control-panel', 'node'], ['embedded', 'embedded']]) {
    const selected = changes[output];
    if (!['true', 'false'].includes(selected)) problems.push(`${name} selection is missing`);
    // A push whose tree passed on its merged pull request skips these jobs; the skip itself is the accepted result.
    expect(name, selected === 'true' ? 'success' : 'skipped');
  }
  // A dispatch builds the host only when its native input is set.
  expect('native', event === 'schedule' || (event === 'workflow_dispatch' && native) ? 'success' : 'skipped');
  return problems;
}
if (process.env.NEEDS) {
  const needs = JSON.parse(process.env.NEEDS);
  const problems = requiredProblems(needs, process.env.EVENT, process.env.NATIVE === 'true');
  if (problems.length) { console.error(problems.join('\n')); process.exitCode = 1; }
  else if (needs.changes?.outputs?.tree_run) console.log(`tree passed in run ${needs.changes.outputs.tree_run}`);
}
