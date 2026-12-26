// Secrets Store forbids spaces; Wrangler documents ASCII letters, digits, underscores and dashes.
// https://developers.cloudflare.com/secrets-store/manage-secrets/how-to/#create-a-secret
// The API schema gives no maxLength for name. Keep the panel's existing 100-character limit.
// The panel reads this policy from the service, so validation in the form and here uses the same rule.
export const keyNameRule = Object.freeze({
  pattern: '^[A-Za-z0-9_-]+(?![\\s\\S])', maxLength: 100,
  characters: 'Use letters A–Z, numbers, - and _.', length: 'Enter a key name of up to 100 characters.',
});
const allowed = new RegExp(keyNameRule.pattern);
export function keyNameProblem(name) {
  if (typeof name !== 'string' || !name || name.length > keyNameRule.maxLength) return keyNameRule.length;
  if (!allowed.test(name)) return keyNameRule.characters;
  return null;
}
