// Public entry of the library. Side-effect free: importing it loads no model and starts nothing. The commands model lives
// behind `./model/client.ts` and the UI Kit adapters behind `@app/voice-assistant/ui-kit`, so an app takes only what it uses.
export * from './types.ts';
export { VoiceRegistry } from './registry.ts';
export { buildContext, contextText } from './context.ts';
export { buildTools, BUILT_IN_FUNCTIONS, POINTER_WORD, RECENT_WORD } from './vocabulary.ts';
export { parseCalls } from './parser.ts';
export { checkCalls, describe, normalize } from './validator.ts';
export { Executor } from './executor.ts';
export { matchFixedPhrase } from './fixed-phrases.ts';
export { VoiceAssistant, SYSTEM_PROMPT, type Outcome } from './assistant.ts';
export { componentLibrary, readVoiceSettings } from './settings.ts';
export { VoiceAssistantProvider, useVoiceAssistant, useVoiceControl, useVoiceAction, useVoiceScene, type VoiceControlDeclaration } from './react.tsx';
export { createWorkerModel, type ModelStatus, type WorkerModelOptions } from './model/client.ts';
