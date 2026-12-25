// The page cannot load values from src/: these mirror APP_AI_DEFAULTS and APP_AI_LIMITS, and agents-section-browser.test.ts holds them equal.
export const APP_AI_DEFAULTS = { maxTokens: 2048, callsPerMinute: 10 };
export const APP_AI_LIMITS = { maxTokens: { min: 16, max: 32768 }, callsPerMinute: { min: 1, max: 600 } };
