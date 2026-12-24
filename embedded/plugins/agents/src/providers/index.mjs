import { openAiCompatible } from './openai-compatible.mjs';
import { anthropic } from './anthropic.mjs';

const adapters = [
  openAiCompatible({ id: 'openai', label: 'OpenAI', keyUrl: 'https://platform.openai.com/api-keys', keyPrefix: 'sk-', baseUrl: 'https://api.openai.com/v1', gatewaySlug: 'openai', gatewayPath: 'openai',
    tokenParam: 'max_completion_tokens', canImage: true, imageModel: 'gpt-image-1' }),
  anthropic,
  openAiCompatible({ id: 'gemini', label: 'Google Gemini', keyUrl: 'https://aistudio.google.com/apikey', keyPrefix: 'AIza', baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
    gatewaySlug: 'google-ai-studio', gatewayPath: 'google-ai-studio/v1beta/openai', canImage: true, imageModel: 'imagen-4.0-generate-001', imageResponseFormat: true }),
  openAiCompatible({ id: 'openrouter', label: 'OpenRouter', keyUrl: 'https://openrouter.ai/settings/keys', keyPrefix: 'sk-or-', baseUrl: 'https://openrouter.ai/api/v1', gatewaySlug: 'openrouter', gatewayPath: 'openrouter/api/v1' }),
  openAiCompatible({ id: 'custom', label: 'Custom server', canImage: false,
    fields: [{ key: 'baseUrl', label: 'Server address', type: 'text', placeholder: 'http://localhost:11434/v1', hint: 'Any server that speaks the OpenAI chat format, such as a local model.', required: true }] }),
];

export const providerAdapters = new Map(adapters.map(adapter => [adapter.id, adapter]));
/** The catalog the Add provider picker lists, in adapter order. */
export const providerCatalog = () => adapters.map(({ id, label, group, keyUrl, keyPrefix, canImage, fields }) => ({ id, label, group, ...(keyUrl ? { keyUrl } : {}), ...(keyPrefix ? { keyPrefix } : {}), canImage, ...(fields ? { fields } : {}) }));
