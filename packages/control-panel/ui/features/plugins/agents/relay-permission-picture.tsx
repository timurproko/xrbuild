// An illustration of the switch on Cloudflare’s page, not another panel control.
export function RelayPermissionPicture() {
  return <div className="agents-permission-picture" role="img" aria-label="On the Cloudflare page the switch Account API Tokens Write is on">
    <span className="agents-permission-copy" aria-hidden="true"><strong>Account API Tokens Write</strong><span>Grants write access to account API Tokens</span></span>
    <span className="agents-permission-switch" aria-hidden="true" />
  </div>;
}
