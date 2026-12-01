/** One standard-consumer policy. Source age is never refreshed by render, receipt or omission. */
export const MESH_RETENTION_POLICY = Object.freeze({
  maxAgeMs: 500,
  recoverAgeMs: 400,
  maxResidualM: .020,
  recoverResidualM: .015,
  graceMs: 75,
});
