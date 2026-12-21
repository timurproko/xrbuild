// Only the hosted shard step sets this flag; the same cases still run in focused Chrome verification.
export const stagedChromeSkip = process.env.XRB_TEST_CONTROL_PANEL_STAGED_CHROME === '1'
  ? 'Temporarily deferred in hosted control-panel shards'
  : !process.env.XRB_TEST_BROWSER;
