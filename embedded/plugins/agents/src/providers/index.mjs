import { openAiCompatible } from './openai-compatible.mjs';
import { anthropic } from './anthropic.mjs';

const adapters = [
  openAiCompatible({ id: 'openai', label: 'OpenAI', keyUrl: 'https://platform.openai.com/api-keys', keyPrefix: 'sk-', baseUrl: 'https://api.openai.com/v1', gatewaySlug: 'openai', gatewayPath: 'openai',
    tokenParam: 'max_completion_tokens', canImage: true, imageModel: 'gpt-image-1', imageModelPattern: /^(gpt-image|dall-e|chatgpt-image)/ }),
  anthropic,
  openAiCompatible({ id: 'gemini', label: 'Google Gemini', keyUrl: 'https://aistudio.google.com/apikey', keyPrefix: 'AIza', baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
    gatewaySlug: 'google-ai-studio', gatewayPath: 'google-ai-studio/v1beta/openai', canImage: true, imageModel: 'imagen-4.0-generate-001', imageResponseFormat: true, imageModelPattern: /^imagen/ }),
];

export const providerAdapters = new Map(adapters.map(adapter => [adapter.id, adapter]));
/** The catalog the Add provider picker lists, in adapter order. */
export const providerCatalog = () => adapters.map(({ id, label, group, keyUrl, keyPrefix, canImage }) => ({ id, label, group, ...(keyUrl ? { keyUrl } : {}), ...(keyPrefix ? { keyPrefix } : {}), canImage }));
