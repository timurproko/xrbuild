import { openAiCompatible } from './openai-compatible.mjs';
import { anthropic } from './anthropic.mjs';

const adapters = [
  openAiCompatible({ id: 'openai', label: 'OpenAI', keyUrl: 'https://platform.openai.com/api-keys', keyPrefix: 'sk-', baseUrl: 'https://api.openai.com/v1', gatewaySlug: 'openai', gatewayPath: 'openai',
    tokenParam: 'max_completion_tokens', canImage: true, imageModel: 'gpt-image-1', imageModelPattern: /^(gpt-image|dall-e|chatgpt-image)/,
    // https://developers.openai.com/api/docs/models — Luna is the cost-sensitive tier on current families; mini/nano on earlier families.
    chatPolicy: { chat: /^(?!.*-(?:codex|cyber)(?:-|$))(?:(?:chat)?gpt-\d|o[134](?:-|$)|chat-latest$)/, prefer: [/^gpt-.*-(?:mini|luna)(?:-|$)/, /^gpt-.*-nano(?:-|$)/, /^o\d.*-mini(?:-|$)/, /^gpt-3\.5-turbo(?:-|$)/] } }),
  anthropic,
  openAiCompatible({ id: 'gemini', label: 'Google Gemini', keyUrl: 'https://aistudio.google.com/apikey', keyPrefix: 'AIza', baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
    gatewaySlug: 'google-ai-studio', gatewayPath: 'google-ai-studio/v1beta/openai', canImage: true, imageModel: 'imagen-4.0-generate-001', imageResponseFormat: true, imageModelPattern: /^(?:imagen|gemini-.*-image(?:-|$))/,
    // https://ai.google.dev/gemini-api/docs/models — Flash-Lite is the economical tier, then Flash.
    chatPolicy: { chat: /^(?:gemini-(?:\d|helium(?:-|$)|flash-latest$|flash-lite-latest$|pro-latest$)|gemma-\d)/, prefer: [/^gemini-.*flash-lite(?:-|$)/, /^gemini-.*flash(?!-lite)(?:-|$)/, /^gemma-/, /^gemini-(?:\d+-)?helium(?:-|$)/] } }),
];

export const providerAdapters = new Map(adapters.map(adapter => [adapter.id, adapter]));
/** The catalog the Add provider picker lists, in adapter order. */
export const providerCatalog = () => adapters.map(({ id, label, group, keyUrl, keyPrefix, canImage }) => ({ id, label, group, ...(keyUrl ? { keyUrl } : {}), ...(keyPrefix ? { keyPrefix } : {}), canImage }));
