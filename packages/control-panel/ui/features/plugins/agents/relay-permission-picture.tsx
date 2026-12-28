export const RELAY_PRICE_NOTE = 'Free for light use; heavier use is about $5 a month.';
export const RELAY_PERMISSION_MESSAGE = `This adds a small Worker to your Cloudflare account, so packaged apps can use AI without a key inside them. ${RELAY_PRICE_NOTE}\n\nOn the Cloudflare page, turn on this permission, then click Authorize.`;

// An illustration of the switch on Cloudflare’s page, not another panel control.
export function RelayPermissionPicture() {
  return <div className="agents-permission-picture" role="img" aria-label="On the Cloudflare page the switch Account API Tokens Write is on">
    <span className="agents-permission-copy" aria-hidden="true"><strong>Account API Tokens Write</strong><span>Grants write access to account API Tokens</span></span>
    <span className="agents-permission-switch" aria-hidden="true" />
  </div>;
}
