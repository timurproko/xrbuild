// Model-list APIs do not consistently expose capabilities. The built-in adapters positively identify their chat
// families. A custom/local Chat Completions server may use arbitrary IDs, so keep its order and omit known non-chat IDs.
const otherTask = /(?:^|[-_.:/ ])(?:image|imagen|audio|speech|tts|stt|whisper|realtime|live|transcribe|transcription|embedding|embed|moderation|rerank|reward|sora|veo|lyria|aqa|robotics|deep-research|computer-use|search|instruct|base|similarity|babbage|davinci|dall-e)(?:$|[-_.:/ ])/i;
const preview = /(?:^|-)(?:preview|experimental|exp|beta|alpha|dev|nightly|early-access)(?:-|$)/i;
const snapshot = /-(?:20\d{2}-\d{2}-\d{2}|20\d{6}|\d{4}|\d{2}-\d{2}|\d{3})$/;
const premium = /(?:^|-)(?:pro|opus|ultra|sol|astra|carbon|max)(?:-|$)/i;
const alias = id => id.replace(snapshot, '');
// Use a numeric version from the family, not a trailing release date. Legacy Claude places it before the tier name.
const version = id => alias(id).match(/\d+(?:[.-]\d+)*/)?.[0].replaceAll('-', '.') ?? '';
const order = (a, b) => a.localeCompare(b, 'en', { numeric: true });

export function chatModels(ids, policy = {}) {
  return [...new Set(ids)].filter(id => typeof id === 'string' && id.trim() && !otherTask.test(id) && (!policy.chat || policy.chat.test(id)));
}

export function basicChatModel(ids, policy) {
  const models = chatModels(ids, policy);
  if (!policy) return models[0] ?? '';
  const newest = (a, b) => order(version(b), version(a)) || Number(snapshot.test(a)) - Number(snapshot.test(b)) || order(b, a);
  // Stable choices first. Inside each cost tier, use the newest family version and prefer its undated alias.
  for (const unstable of [false, true]) {
    const candidates = models.filter(id => preview.test(id) === unstable && (alias(id) === id || !models.includes(alias(id))));
    for (const tier of policy.prefer ?? []) {
      const preferred = candidates.filter(id => tier.test(id)).sort(newest);
      if (preferred.length) return preferred[0];
    }
    if (candidates.length) {
      // Without a documented tier match: non-premium first, then prefer established versions and rolling aliases.
      return candidates.sort((a, b) => Number(premium.test(a)) - Number(premium.test(b)) ||
        Number(snapshot.test(a)) - Number(snapshot.test(b)) || order(version(a), version(b)) || order(a, b))[0];
    }
  }
  return '';
}
