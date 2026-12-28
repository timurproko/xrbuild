/** Added to results that could not check a plugin-provided capability. Absent fields mean service availability did not prevent the check. */
export interface PluginServicesAvailability {
  servicesAbsent?: true;
  servicesRecovery?: 'restart' | 'rebuild' | null;
}
