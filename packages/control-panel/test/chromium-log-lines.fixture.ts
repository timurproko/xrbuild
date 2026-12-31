/**
 * Chromium's own lines from a desktop run's embedded browser, as the panel receives them on the host's standard error.
 * The harmless ones were read from desktop runs on a Windows PC, which wrote them at every start.
 */
export const HARMLESS_BROWSER_LINES = [
  '[69016:130648:1231/193947.714:ERROR:chrome\\browser\\extensions\\external_registry_loader_win.cc:147] Missing value path for key Software\\Google\\Chrome\\Extensions\\dngcpimnedloihjnnfngkgjoidhnaolf.',
  '[69016:130648:1231/193947.715:ERROR:chrome\\browser\\extensions\\external_registry_loader_win.cc:147] Missing value path for key Software\\Google\\Chrome\\Extensions\\fcoeoabgfenejglbffodgkkbkcdhcgfn.',
  '[116540:120340:1231/174008.579:ERROR:net\\disk_cache\\simple\\simple_index_file.cc:311] Could not create a directory to hold the index file',
];

/** How Chromium reports its GPU process ending: a real browser error. */
export const BROWSER_GPU_EXIT = '[69016:130648:1231/193951.020:ERROR:content\\browser\\gpu\\gpu_process_host.cc:1001] GPU process exited unexpectedly: exit_code=-1073741819';
