// happy-dom reports `en`, which @nuxtjs/i18n's browser-language detection would
// prefer over the configured `cs` default. Pin the detected language so tests
// that do not set a locale explicitly still render the Czech default.
Object.defineProperty(navigator, 'language', { value: 'cs-CZ', configurable: true })
Object.defineProperty(navigator, 'languages', { value: ['cs-CZ', 'cs'], configurable: true })
