/**
 * Base TTS Provider Class
 * Abstract base class for all TTS providers
 */
class BaseTTSProvider {
    constructor(config) {
        this.config = config;
        this.name = 'base';
    }

    /**
     * Synthesize text to speech
     * @param {string} text - Text to synthesize
     * @param {Object} options - Synthesis options
     * @returns {Promise<Buffer>} - Audio data buffer
     */
    async synthesize(text, options = {}) {
        throw new Error('synthesize() must be implemented by subclass');
    }

    /**
     * Get available voices for this provider
     * @returns {Promise<Array>} - Array of voice objects
     */
    async getVoices() {
        throw new Error('getVoices() must be implemented by subclass');
    }

    /**
     * Validate provider configuration
     * @returns {boolean} - True if configuration is valid
     */
    validateConfig() {
        return true;
    }

    /**
     * Test the connection to the provider
     * @returns {Promise<boolean>} - True if connection is successful
     */
    async testConnection() {
        try {
            await this.getVoices();
            return true;
        } catch (error) {
            console.error(`Connection test failed for ${this.name}:`, error);
            return false;
        }
    }

    /**
     * Get provider-specific default options
     * @returns {Object} - Default options
     */
    getDefaultOptions() {
        return {
            speed: 1.0,
            pitch: 1.0
        };
    }

    /**
     * Sanitize text for TTS synthesis
     * @param {string} text - Raw text
     * @returns {string} - Sanitized text
     */
    sanitizeText(text) {
        if (!text || typeof text !== 'string') {
            return '';
        }
        // Remove markdown, code blocks, URLs, and special characters
        return text
            .replace(/```[\s\S]*?```/g, 'code block omitted')  // Remove code blocks
            .replace(/`([^`]+)`/g, '$1')  // Remove inline code markers
            .replace(/!\[([^\]]*)\]\(([^)]+)\)/g, '')  // Remove images
            .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '$1')  // Keep link text, remove URL
            .replace(/https?:\/\/\S+/g, 'link omitted')  // Remove URLs
            .replace(/[*_~`#]/g, '')  // Remove markdown markers
            .trim();
    }
}

module.exports = BaseTTSProvider;