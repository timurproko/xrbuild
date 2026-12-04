// A no-target request to the serving gallery. Case CSP continues to forbid direct API connections.
export const DESIGN_SETUP_HELP = 'xrb-design-setup-help';
export function requestDesignSetupHelp() {
  return new Promise((resolve, reject) => {
    const channel = new MessageChannel();
    const close = () => { clearTimeout(timer); channel.port1.close(); };
    const timer = setTimeout(() => { close(); reject(new Error('The serving Design page did not open help.')); }, 5000);
    channel.port1.onmessage = event => {
      close();
      if (event.data?.opened === true) resolve(); else reject(new Error('The serving Design page could not open help.'));
    };
    parent.postMessage({ type: DESIGN_SETUP_HELP }, location.origin, [channel.port2]);
  });
}
