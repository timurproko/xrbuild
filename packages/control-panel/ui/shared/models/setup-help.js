// Data-only help metadata, shared by declaration parsers and the isolated view bundle.
export function setupHelpLink(value) {
  if (value === undefined) return undefined;
  const invalid = () => { throw new Error('Invalid setup help link'); };
  if (!value || typeof value !== 'object' || Array.isArray(value)
    || Object.keys(value).length !== 2 || !Object.hasOwn(value, 'text') || !Object.hasOwn(value, 'url')) invalid();
  const { text, url } = value;
  if (typeof text !== 'string' || !text.trim() || text.length > 40 || /[\x00-\x1f\x7f<>]/.test(text)
    || typeof url !== 'string' || url.length > 2048 || !/^https:\/\/[^/?#]/i.test(url)
    || /[\s\x00-\x1f\x7f\\<>"']/.test(url) || /%(?![\da-f]{2})|%(?:0[\da-f]|1[\da-f]|7f)/i.test(url)) invalid();
  let parsed;
  try { parsed = new URL(url); } catch { invalid(); }
  if (parsed.protocol !== 'https:' || !parsed.hostname || parsed.username || parsed.password
    || url.slice(8).split(/[/?#]/, 1)[0].includes('@')) invalid();
  return { text: text.trim(), url };
}
