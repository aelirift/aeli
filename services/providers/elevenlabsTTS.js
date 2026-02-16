const BaseTTSProvider = require('./baseProvider');

/**
 * ElevenLabs TTS Provider
 * Uses ElevenLabs' Text-to-Speech API for high-quality voice synthesis
 */
class ElevenLabsTTSProvider extends BaseTTSProvider {
    constructor(config) {
        super(config);
        this.name = 'elevenlabs';
        this.baseUrl = config.url || 'https://api.elevenlabs.io/v1';
        this.apiKey = config.api_key;
        this.model = config.model || 'eleven_multilingual_v2';
    }

    validateConfig() {
        return !!(this.apiKey && this.baseUrl);
    }

    async synthesize(text, options = {}) {
        if (!this.validateConfig()) {
            throw new Error('ElevenLabs TTS configuration is invalid');
        }

        const sanitizedText = this.sanitizeText(text);
        if (!sanitizedText) {
            throw new Error('No text to synthesize after sanitization');
        }

        // ElevenLabs has a limit of 5000 characters per request
        const maxLength = 5000;
        const truncatedText = sanitizedText.length > maxLength
            ? sanitizedText.substring(0, maxLength)
            : sanitizedText;

        const voiceId = options.voice || '21m00Tcm4TlvDq8ikWAM';
        const speed = Math.min(Math.max(options.speed || 1.0, 0.5), 2.0);

        try {
            const response = await fetch(`${this.baseUrl}/text-to-speech/${voiceId}`, {
                method: 'POST',
                headers: {
                    'Accept': 'audio/mpeg',
                    'Content-Type': 'application/json',
                    'xi-api-key': this.apiKey
                },
                body: JSON.stringify({
                    text: truncatedText,
                    model_id: this.model,
                    voice_settings: {
                        stability: 0.5,
                        similarity_boost: 0.75,
                        speed: speed
                    }
                })
            });

            if (!response.ok) {
                const errorText = await response.text();
                throw new Error(`ElevenLabs TTS API error: ${response.status} - ${errorText}`);
            }

            // Get audio data as buffer
            const audioBuffer = Buffer.from(await response.arrayBuffer());
            return audioBuffer;

        } catch (error) {
            console.error('ElevenLabs TTS synthesis error:', error);
            throw error;
        }
    }

    async getVoices() {
        try {
            const response = await fetch(`${this.baseUrl}/voices`, {
                method: 'GET',
                headers: {
                    'Accept': 'application/json',
                    'xi-api-key': this.apiKey
                }
            });

            if (!response.ok) {
                const errorText = await response.text();
                throw new Error(`ElevenLabs API error: ${response.status} - ${errorText}`);
            }

            const data = await response.json();

            // Map ElevenLabs voices to standard format
            return data.voices.map(voice => ({
                id: voice.voice_id,
                name: voice.name,
                description: voice.description || voice.labels?.description || '',
                gender: voice.labels?.gender || 'neutral',
                accent: voice.labels?.accent || '',
                age: voice.labels?.age || '',
                preview_url: voice.preview_url
            }));

        } catch (error) {
            console.error('ElevenLabs getVoices error:', error);
            // Return default voices if API call fails
            return [
                { id: '21m00Tcm4TlvDq8ikWAM', name: 'Rachel', description: 'Calm and pleasant', gender: 'female' },
                { id: 'AZnzlk1XvdvUeBnXmlld', name: 'Domi', description: 'Strong and energetic', gender: 'female' },
                { id: 'EXAVITQu4vr4xnSDxMaL', name: 'Bella', description: 'Soft and gentle', gender: 'female' },
                { id: 'ErXwobaYiN019PkySvjV', name: 'Antoni', description: 'Well-rounded', gender: 'male' },
                { id: 'MF3mGyEYCl7XYWbV9V6O', name: 'Elli', description: 'Warm and engaging', gender: 'female' },
                { id: 'TxGEqnHWrfWFTfGW9XjX', name: 'Josh', description: 'Deep and narratory', gender: 'male' },
                { id: 'VR6AewLTigWG4xSOukaG', name: 'Arnold', description: 'Clear and strong', gender: 'male' },
                { id: 'pNInz6obpgDQGcFmaJgB', name: 'Adam', description: 'Professional', gender: 'male' },
                { id: 'yoZ06aMxZJJ28mfd3POQ', name: 'Sam', description: 'Young and versatile', gender: 'male' }
            ];
        }
    }

    /**
     * Get available models from ElevenLabs
     * @returns {Promise<Array>} - Array of model objects
     */
    async getModels() {
        try {
            const response = await fetch(`${this.baseUrl}/models`, {
                method: 'GET',
                headers: {
                    'Accept': 'application/json',
                    'xi-api-key': this.apiKey
                }
            });

            if (!response.ok) {
                const errorText = await response.text();
                throw new Error(`ElevenLabs API error: ${response.status} - ${errorText}`);
            }

            const data = await response.json();
            return data.models || [];

        } catch (error) {
            console.error('ElevenLabs getModels error:', error);
            // Return default models if API call fails
            return [
                { model_id: 'eleven_multilingual_v2', name: 'Eleven Multilingual v2' },
                { model_id: 'eleven_turbo_v2_5', name: 'Eleven Turbo v2.5' },
                { model_id: 'eleven_turbo_v2', name: 'Eleven Turbo v2' },
                { model_id: 'eleven_monolingual_v1', name: 'Eleven Monolingual v1' }
            ];
        }
    }
}

module.exports = ElevenLabsTTSProvider;
