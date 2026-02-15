const BaseTTSProvider = require('./baseProvider');

/**
 * Browser TTS Provider
 * This provider is used for configuration on the server side.
 * Actual synthesis happens on the client using Web Speech API.
 */
class BrowserTTSProvider extends BaseTTSProvider {
    constructor(config) {
        super(config);
        this.name = 'browser';
    }

    validateConfig() {
        // Browser TTS doesn't require server-side configuration
        return true;
    }

    /**
     * Browser TTS is handled client-side, so this method returns metadata
     * rather than actual audio data
     */
    async synthesize(text, options = {}) {
        // Return metadata that the client can use to synthesize
        return {
            provider: 'browser',
            text: this.sanitizeText(text),
            voice: options.voice || 'default',
            speed: options.speed || 1.0,
            pitch: options.pitch || 1.0
        };
    }

    async getVoices() {
        // Return a list of commonly available browser voices
        // The actual available voices depend on the user's system
        return [
            { id: 'default', name: 'Default Voice', description: 'System default voice' },
            { id: 'en-US', name: 'English (US)', description: 'English (United States)' },
            { id: 'en-GB', name: 'English (UK)', description: 'English (United Kingdom)' },
            { id: 'en-AU', name: 'English (Australia)', description: 'English (Australia)' },
            { id: 'en-CA', name: 'English (Canada)', description: 'English (Canada)' },
            { id: 'female', name: 'Female Voice', description: 'Female voice if available' },
            { id: 'male', name: 'Male Voice', description: 'Male voice if available' }
        ];
    }

    /**
     * Browser TTS is always available (handled client-side)
     */
    async testConnection() {
        return true;
    }
}

module.exports = BrowserTTSProvider;