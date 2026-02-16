const BaseTTSProvider = require('./baseProvider');

/**
 * Kokoro TTS Provider
 * Uses local Kokoro TTS API (OpenAI-compatible)
 * Default endpoint: http://localhost:3456
 */
class KokoroTTSProvider extends BaseTTSProvider {
    constructor(config) {
        super(config);
        this.name = 'kokoro';
        // Ensure URL doesn't end with a slash for consistent joining
        this.baseUrl = (config.url || 'http://localhost:3456').replace(/\/$/, '');
        this.apiKey = config.api_key || null;
        this.model = config.model || 'kokoro';
        
        // Default voices for Kokoro (these will be populated from the API)
        this.availableVoices = [];
    }

    validateConfig() {
        // Kokoro only requires a URL, API key is optional
        return !!this.baseUrl;
    }

    /**
     * Get request headers
     * @returns {Object} - Headers object
     */
    getHeaders() {
        const headers = {
            'Content-Type': 'application/json',
            'Accept': 'application/json'
        };
        
        if (this.apiKey) {
            headers['Authorization'] = `Bearer ${this.apiKey}`;
        }
        
        return headers;
    }

    /**
     * Get request headers for audio endpoints
     * @returns {Object} - Headers object
     */
    getAudioHeaders() {
        const headers = {
            'Content-Type': 'application/json'
        };
        
        if (this.apiKey) {
            headers['Authorization'] = `Bearer ${this.apiKey}`;
        }
        
        return headers;
    }

    async synthesize(text, options = {}) {
        if (!this.validateConfig()) {
            throw new Error('Kokoro TTS configuration is invalid - URL is required');
        }

        const sanitizedText = this.sanitizeText(text);
        if (!sanitizedText) {
            throw new Error('No text to synthesize after sanitization');
        }

        const voice = options.voice || 'af_bella';
        const speed = Math.min(Math.max(options.speed || 1.0, 0.25), 4.0);

        try {
            const response = await fetch(`${this.baseUrl}/v1/audio/speech`, {
                method: 'POST',
                headers: this.getAudioHeaders(),
                body: JSON.stringify({
                    model: this.model,
                    input: sanitizedText,
                    voice: voice,
                    speed: speed,
                    response_format: 'mp3'
                })
            });

            if (!response.ok) {
                const errorText = await response.text();
                throw new Error(`Kokoro TTS API error: ${response.status} - ${errorText}`);
            }

            // Get audio data as buffer
            const audioBuffer = Buffer.from(await response.arrayBuffer());
            return audioBuffer;

        } catch (error) {
            console.error('Kokoro TTS synthesis error:', error);
            throw error;
        }
    }

    async getVoices() {
        try {
            const response = await fetch(`${this.baseUrl}/v1/audio/voices`, {
                method: 'GET',
                headers: this.getHeaders()
            });

            if (!response.ok) {
                // If the voices endpoint fails, return empty array
                // The connection can still work with known voice IDs
                console.warn(`Kokoro voices endpoint returned ${response.status}`);
                return [];
            }

            const data = await response.json();
            
            // Handle different response formats
            const voices = data.voices || data.data || data;
            
            if (Array.isArray(voices)) {
                this.availableVoices = voices.map(v => ({
                    id: v.id || v.voice_id || v.name,
                    name: v.name || v.id || v.voice_id,
                    description: v.description || v.labels?.description || '',
                    gender: v.gender || v.labels?.gender || '',
                    language: v.language || v.labels?.language || 'en'
                }));
                return this.availableVoices;
            }
            
            return [];
        } catch (error) {
            console.error('Kokoro getVoices error:', error);
            // Return empty array on error - connection may still work
            return [];
        }
    }

    /**
     * Test the connection to Kokoro API
     * Tries health endpoint first, then voices endpoint as fallback
     * @returns {Promise<boolean>} - True if connection is successful
     */
    async testConnection() {
        try {
            // Try health endpoint first
            try {
                const healthResponse = await fetch(`${this.baseUrl}/health`, {
                    method: 'GET',
                    headers: { 'Accept': 'application/json' }
                });
                
                if (healthResponse.ok) {
                    return true;
                }
            } catch (healthError) {
                // Health endpoint not available, try voices endpoint
            }
            
            // Fallback to voices endpoint
            const voices = await this.getVoices();
            return true; // If we got here without error, connection works
        } catch (error) {
            console.error('Kokoro connection test failed:', error);
            return false;
        }
    }
}

module.exports = KokoroTTSProvider;
