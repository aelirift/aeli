const BaseTTSProvider = require('./baseProvider');

/**
 * Google Gemini TTS Provider
 * Uses Google's Cloud Text-to-Speech API for high-quality voice synthesis
 */
class GeminiTTSProvider extends BaseTTSProvider {
    constructor(config) {
        super(config);
        this.name = 'gemini';
        this.baseUrl = config.url || 'https://texttospeech.googleapis.com/v1';
        this.apiKey = config.api_key;
        this.model = config.model || 'gemini-2.0-flash-exp';
        
        // Google Cloud TTS voices (Standard, WaveNet, and Neural2)
        // These are commonly available voices
        this.defaultVoices = [
            // English (US) voices
            { id: 'en-US-Standard-A', name: 'Standard A (US)', description: 'Standard female voice', gender: 'female' },
            { id: 'en-US-Standard-B', name: 'Standard B (US)', description: 'Standard male voice', gender: 'male' },
            { id: 'en-US-Standard-C', name: 'Standard C (US)', description: 'Standard male voice', gender: 'male' },
            { id: 'en-US-Standard-D', name: 'Standard D (US)', description: 'Standard male voice', gender: 'male' },
            { id: 'en-US-Standard-E', name: 'Standard E (US)', description: 'Standard female voice', gender: 'female' },
            { id: 'en-US-Standard-F', name: 'Standard F (US)', description: 'Standard female voice', gender: 'female' },
            { id: 'en-US-Standard-G', name: 'Standard G (US)', description: 'Standard female voice', gender: 'female' },
            { id: 'en-US-Standard-H', name: 'Standard H (US)', description: 'Standard female voice', gender: 'female' },
            { id: 'en-US-Standard-I', name: 'Standard I (US)', description: 'Standard male voice', gender: 'male' },
            { id: 'en-US-Standard-J', name: 'Standard J (US)', description: 'Standard male voice', gender: 'male' },
            // WaveNet voices (premium quality)
            { id: 'en-US-Wavenet-A', name: 'WaveNet A (US)', description: 'WaveNet female voice', gender: 'female' },
            { id: 'en-US-Wavenet-B', name: 'WaveNet B (US)', description: 'WaveNet male voice', gender: 'male' },
            { id: 'en-US-Wavenet-C', name: 'WaveNet C (US)', description: 'WaveNet female voice', gender: 'female' },
            { id: 'en-US-Wavenet-D', name: 'WaveNet D (US)', description: 'WaveNet male voice', gender: 'male' },
            { id: 'en-US-Wavenet-E', name: 'WaveNet E (US)', description: 'WaveNet female voice', gender: 'female' },
            { id: 'en-US-Wavenet-F', name: 'WaveNet F (US)', description: 'WaveNet female voice', gender: 'female' },
            { id: 'en-US-Wavenet-G', name: 'WaveNet G (US)', description: 'WaveNet female voice', gender: 'female' },
            { id: 'en-US-Wavenet-H', name: 'WaveNet H (US)', description: 'WaveNet female voice', gender: 'female' },
            { id: 'en-US-Wavenet-I', name: 'WaveNet I (US)', description: 'WaveNet male voice', gender: 'male' },
            { id: 'en-US-Wavenet-J', name: 'WaveNet J (US)', description: 'WaveNet male voice', gender: 'male' },
            // Neural2 voices (highest quality)
            { id: 'en-US-Neural2-A', name: 'Neural2 A (US)', description: 'Neural2 female voice', gender: 'female' },
            { id: 'en-US-Neural2-B', name: 'Neural2 B (US)', description: 'Neural2 male voice', gender: 'male' },
            { id: 'en-US-Neural2-C', name: 'Neural2 C (US)', description: 'Neural2 female voice', gender: 'female' },
            { id: 'en-US-Neural2-D', name: 'Neural2 D (US)', description: 'Neural2 male voice', gender: 'male' },
            { id: 'en-US-Neural2-E', name: 'Neural2 E (US)', description: 'Neural2 female voice', gender: 'female' },
            { id: 'en-US-Neural2-F', name: 'Neural2 F (US)', description: 'Neural2 female voice', gender: 'female' },
            { id: 'en-US-Neural2-G', name: 'Neural2 G (US)', description: 'Neural2 female voice', gender: 'female' },
            { id: 'en-US-Neural2-H', name: 'Neural2 H (US)', description: 'Neural2 female voice', gender: 'female' },
            { id: 'en-US-Neural2-I', name: 'Neural2 I (US)', description: 'Neural2 male voice', gender: 'male' },
            { id: 'en-US-Neural2-J', name: 'Neural2 J (US)', description: 'Neural2 male voice', gender: 'male' }
        ];
    }

    validateConfig() {
        return !!(this.apiKey && this.baseUrl);
    }

    async synthesize(text, options = {}) {
        if (!this.validateConfig()) {
            throw new Error('Gemini TTS configuration is invalid');
        }

        const sanitizedText = this.sanitizeText(text);
        if (!sanitizedText) {
            throw new Error('No text to synthesize after sanitization');
        }

        // Google Cloud TTS has a limit of 5000 characters per request
        const maxLength = 5000;
        const truncatedText = sanitizedText.length > maxLength
            ? sanitizedText.substring(0, maxLength)
            : sanitizedText;

        const voiceName = options.voice || 'en-US-Neural2-F';
        const speakingRate = Math.min(Math.max(options.speed || 1.0, 0.25), 4.0);
        const pitch = options.pitch !== undefined 
            ? Math.min(Math.max(options.pitch, -20), 20) 
            : 0;

        // Parse voice name to determine language and voice type
        const voiceParts = voiceName.split('-');
        const languageCode = voiceParts.length >= 2 ? `${voiceParts[0]}-${voiceParts[1]}` : 'en-US';
        const voiceId = voiceParts[voiceParts.length - 1];

        try {
            const response = await fetch(`${this.baseUrl}/text:synthesize?key=${this.apiKey}`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({
                    input: {
                        text: truncatedText
                    },
                    voice: {
                        languageCode: languageCode,
                        name: voiceName
                    },
                    audioConfig: {
                        audioEncoding: 'MP3',
                        speakingRate: speakingRate,
                        pitch: pitch,
                        sampleRateHertz: 24000
                    }
                })
            });

            if (!response.ok) {
                const errorData = await response.json().catch(() => ({}));
                const errorMessage = errorData.error?.message || `HTTP ${response.status}`;
                throw new Error(`Google Cloud TTS API error: ${errorMessage}`);
            }

            const data = await response.json();
            
            // Google TTS returns base64-encoded audio content
            if (!data.audioContent) {
                throw new Error('No audio content received from Google Cloud TTS API');
            }

            // Decode base64 to buffer
            const audioBuffer = Buffer.from(data.audioContent, 'base64');
            return audioBuffer;

        } catch (error) {
            console.error('Gemini TTS synthesis error:', error);
            throw error;
        }
    }

    async getVoices() {
        try {
            // Try to fetch voices from the API
            const response = await fetch(`${this.baseUrl}/voices?key=${this.apiKey}`, {
                method: 'GET',
                headers: {
                    'Accept': 'application/json'
                }
            });

            if (!response.ok) {
                const errorData = await response.json().catch(() => ({}));
                const errorMessage = errorData.error?.message || `HTTP ${response.status}`;
                throw new Error(`Google Cloud TTS API error: ${errorMessage}`);
            }

            const data = await response.json();

            if (!data.voices || !Array.isArray(data.voices)) {
                throw new Error('Invalid response format from Google Cloud TTS API');
            }

            // Map Google voices to standard format
            return data.voices.map(voice => {
                const languageCodes = voice.languageCodes || [];
                const primaryLanguage = languageCodes[0] || 'en-US';
                
                return {
                    id: voice.name,
                    name: voice.name,
                    description: `${voice.ssmlGender || 'Unknown'} voice for ${primaryLanguage}`,
                    gender: (voice.ssmlGender || 'neutral').toLowerCase(),
                    languageCodes: languageCodes,
                    naturalSampleRateHertz: voice.naturalSampleRateHertz
                };
            });

        } catch (error) {
            console.error('Gemini getVoices error:', error);
            // Return default voices if API call fails
            return this.defaultVoices;
        }
    }

    /**
     * Get available audio encodings
     * @returns {Array} - Array of supported audio encoding formats
     */
    getAudioEncodings() {
        return [
            { id: 'MP3', name: 'MP3', description: 'MP3 format (recommended)' },
            { id: 'OGG_OPUS', name: 'Opus', description: 'Ogg Opus format' },
            { id: 'LINEAR16', name: 'LINEAR16', description: 'Uncompressed 16-bit signed little-endian' }
        ];
    }

    /**
     * Get default options for Gemini TTS
     * @returns {Object} - Default options
     */
    getDefaultOptions() {
        return {
            speed: 1.0,
            pitch: 0,
            voice: 'en-US-Neural2-F'
        };
    }
}

module.exports = GeminiTTSProvider;
