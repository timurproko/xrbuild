// Test-only cleanup: a failed command/proof must not bypass disposal of later resources.
export async function finishRecordedInputFixture(actions: readonly (() => void | Promise<void>)[]): Promise<void> {
  const errors: unknown[] = [];
  for (const action of actions) {
    try { await action(); } catch (error) { errors.push(error); }
  }
  // Preserve every failure AFTER all resources have had their cleanup opportunity.
  if (errors.length) throw new AggregateError(errors, 'Recorded-input fixture cleanup failed');
}
