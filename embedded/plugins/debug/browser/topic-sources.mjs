// Manifest metadata is available before a run; live declarations identify selected providers.
export function pluginTopic(topic, plugins = []) {
  for (const plugin of plugins) {
    const declaration = plugin.topics.find(item => item.topic === topic);
    if (declaration) return { plugin, declaration };
  }
  return null;
}
export function pluginReason(topic, { plugins = [], running = false, declared = false, values = null } = {}) {
  const source = pluginTopic(topic, plugins);
  if (!source) return null;
  if (!source.plugin.enabled) return 'This plugin is disabled.';
  if (!running) return 'No app is running.';
  if (!declared) return 'This plugin is not selected for the running app.';
  if (!values) return 'This plugin has not published yet.';
  return null;
}
