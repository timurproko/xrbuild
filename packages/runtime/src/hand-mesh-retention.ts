/** Shared fit admission/diagnostics. Retained visual lifetime follows the sampled skeleton, not these limits. */
export const MESH_RETENTION_POLICY = Object.freeze({
  maxAgeMs: 500,
  /** Historical recovery/grace fields retained for compatibility; no longer visibility gates. */
  recoverAgeMs: 400,
  maxResidualM: .020,
  recoverResidualM: .015,
  graceMs: 75,
});
