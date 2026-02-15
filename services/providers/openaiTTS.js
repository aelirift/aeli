const BaseTTSProvider = require('./baseProvider');
const fs = require('fs');
const path = require('path');

/**
 * OpenAI TTS Provider
 * Uses OpenAI's Text-to-Speech API
 */
class OpenAITTSProvider extends BaseTTSProvider {
    constructor(config) {
        super(config);
        this.name = 'openai';
        this.baseUrl = config.url || 'https://api.openai.com/v1/audio/speech';
        this.apiKey = config.api_key;
        this.model = config.model || 'tts-1';
        
        // OpenAI TTS voices
        this.availableVoices = [
            { id: 'alloy', name: 'Alloy', description: 'Neutral, balanced', gender: 'neutral' },
            { id: 'echo', name: 'Echo', description: 'Male voice', gender: 'male' },
            { id: 'fable', name: 'Fable', description: 'Female voice', gender: 'female' },
            { id: 'onyx', name: 'Onyx', description: 'Deep male voice', gender: 'male' },
            { id: 'nova', name: 'Nova', description: 'Friendly female voice', gender: 'female' },
            { id: 'shimmer', name: 'Shimmer', description: 'Young female voice', gender: 'female' }
        ];
    }

    validateConfig() {
        return !!(this.apiKey && this.baseUrl);
    }

    async synthesize(text, options = {}) {
        if (!this.validateConfig()) {
            throw new Error('OpenAI TTS configuration is invalid');
        }

        const sanitizedText = this.sanitizeText(text);
        if (!sanitizedText) {
            throw new Error('No text to synthesize after sanitization');
        }

        // Limit text length (OpenAI has limits)
        const maxLength = 4096;
        const truncatedText = sanitizedText.length > maxLength 
            ? sanitizedText.substring(0, maxLength) + '...' 
            : sanitizedText;

        const voice = options.voice || 'alloy';
        const speed = Math.min(Math.max(options.speed || 1.0, 0.25), 4.0);

        try {
            const response = await fetch(this.baseUrl, {
                method: 'POST',
                headers: {
                    'Authorization': `Bearer ${this.apiKey}`,
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({
                    model: this.model,
                    input: truncatedText,
                    voice: voice,
                    speed: speed
                })
            });

            if (!response.ok) {
                const errorText = await response.text();
                throw new Error(`OpenAI TTS API error: ${response.status} - ${errorText}`);
            }

            // Get audio data as buffer
            const audioBuffer = Buffer.from(await response.arrayBuffer());
            return audioBuffer;

        } catch (error) {
            console.error('OpenAI TTS synthesis error:', error);
            throw error;
        }
    }

    async getVoices() {
        return this.availableVoices;
    }

    /**
     * Save synthesized audio to file
     * @param {Buffer} audioBuffer - Audio data
     * @param {string} filename - Output filename
     * @returns {string} - Full path to saved file
     */
    saveAudioFile(audioBuffer, filename) {
        const audioDir = path.join(__dirname, '..', '..', 'tts-audio');
        
        // Ensure directory exists
        if (!fs.existsSync(audioDir)) {
            fs.mkdirSync(audioDir, { recursive: true });
        }

        const filepath = path.join(audioDir, filename);
        fs.writeFileSync(filepath, audioBuffer);
        
        return filepath;
    }
}

module.exports = OpenAITTSProvider;