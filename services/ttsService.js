const OpenAITTSProvider = require('./providers/openaiTTS');
const BrowserTTSProvider = require('./providers/browserTTS');
const ElevenLabsTTSProvider = require('./providers/elevenlabsTTS');
const GeminiTTSProvider = require('./providers/geminiTTS');
const AzureTTSProvider = require('./providers/azureTTS');
const KokoroTTSProvider = require('./providers/kokoroTTS');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

/**
 * TTS Service
 * Coordinates between different TTS providers and manages audio files
 */
class TTSService {
    constructor(db) {
        this.db = db;
        this.providers = new Map();
        this.audioDir = path.join(__dirname, '..', 'tts-audio');
        
        // Ensure audio directory exists
        if (!fs.existsSync(this.audioDir)) {
            fs.mkdirSync(this.audioDir, { recursive: true });
        }
    }

    /**
     * Get or create a TTS provider instance
     * @param {Object} connection - TTS connection configuration
     * @returns {BaseTTSProvider} - Provider instance
     */
    getProvider(connection) {
        const cacheKey = `${connection.provider}_${connection.id}`;
        
        if (!this.providers.has(cacheKey)) {
            let provider;
            switch (connection.provider) {
                case 'openai':
                    provider = new OpenAITTSProvider(connection);
                    break;
                case 'browser':
                    provider = new BrowserTTSProvider(connection);
                    break;
                case 'elevenlabs':
                    provider = new ElevenLabsTTSProvider(connection);
                    break;
                case 'gemini':
                    provider = new GeminiTTSProvider(connection);
                    break;
                case 'azure':
                    provider = new AzureTTSProvider(connection);
                    break;
                case 'kokoro':
                    provider = new KokoroTTSProvider(connection);
                    break;
                default:
                    throw new Error(`Unknown TTS provider: ${connection.provider}`);
            }
            this.providers.set(cacheKey, provider);
        }
        
        return this.providers.get(cacheKey);
    }

    /**
     * Synthesize text to speech
     * @param {string} text - Text to synthesize
     * @param {number} friendId - Friend ID for TTS configuration
     * @param {number} connectionId - TTS connection ID (optional)
     * @returns {Promise<Object>} - Audio metadata including URL
     */
    async synthesize(text, friendId, connectionId = null) {
        // Get friend's TTS configuration
        const friendConfig = await this.getFriendTTSConfig(friendId);
        
        if (!friendConfig.tts_enabled) {
            throw new Error('TTS is not enabled for this friend');
        }

        // Get TTS connection
        let connection;
        if (connectionId) {
            connection = await this.getTTSConnection(connectionId);
        } else if (friendConfig.tts_connection_id) {
            // Use friend's preferred TTS connection
            connection = await this.getTTSConnection(friendConfig.tts_connection_id);
        } else {
            connection = await this.getDefaultTTSConnection();
        }

        if (!connection) {
            throw new Error('No TTS connection available');
        }

        // Check cache first
        const cacheKey = this.generateCacheKey(text, friendConfig);
        const cachedAudio = await this.getCachedAudio(friendId, cacheKey);
        
        if (cachedAudio) {
            return {
                audioUrl: cachedAudio.audio_url,
                cached: true,
                provider: connection.provider,
                metadata: {
                    voice: friendConfig.tts_voice,
                    speed: friendConfig.tts_speed,
                    pitch: friendConfig.tts_pitch
                }
            };
        }

        // Get provider and synthesize
        const provider = this.getProvider(connection);
        
        // Define synthesis options outside try block for access in catch
        const synthesisOptions = {
            voice: friendConfig.tts_voice,
            speed: friendConfig.tts_speed,
            pitch: friendConfig.tts_pitch
        };
        
        try {
            // Handle browser TTS differently
            if (connection.provider === 'browser') {
                // Text is cleaned by provider.sanitizeText() inside synthesize()
                const metadata = await provider.synthesize(text, synthesisOptions);
                return {
                    provider: 'browser',
                    text: metadata.text, // Return cleaned text for client to speak
                    metadata: metadata,
                    cached: false
                };
            }

            // Synthesize audio with server-side provider
            const audioBuffer = await provider.synthesize(text, synthesisOptions);
            
            // Generate unique filename
            const timestamp = Date.now();
            const hash = crypto.randomBytes(8).toString('hex');
            const filename = `tts_${friendId}_${timestamp}_${hash}.mp3`;
            
            // Save audio file
            const audioPath = path.join(this.audioDir, filename);
            fs.writeFileSync(audioPath, audioBuffer);
            
            // Store in database cache
            const audioUrl = `/api/tts/audio/${filename}`;
            await this.cacheAudio(friendId, cacheKey, audioUrl);
            
            // Clean up old audio files (async)
            this.cleanupOldAudioFiles();
            
            return {
                audioUrl: audioUrl,
                cached: false,
                provider: connection.provider,
                filename: filename,
                metadata: {
                    voice: friendConfig.tts_voice,
                    speed: friendConfig.tts_speed,
                    pitch: friendConfig.tts_pitch
                }
            };

        } catch (error) {
            console.error('TTS synthesis error:', error);
            
            // Try fallback to browser TTS if primary fails
            if (connection.provider !== 'browser') {
                console.log('Falling back to browser TTS');
                const browserConnection = await this.getBrowserTTSConnection();
                if (browserConnection) {
                    const browserProvider = this.getProvider(browserConnection);
                    // Text is cleaned by provider.sanitizeText() inside synthesize()
                    const metadata = await browserProvider.synthesize(text, synthesisOptions);
                    return {
                        provider: 'browser',
                        text: metadata.text, // Return cleaned text for client to speak
                        metadata: metadata,
                        fallback: true
                    };
                }
            }
            
            throw error;
        }
    }

    /**
     * Get friend's TTS configuration
     * @param {number} friendId - Friend ID
     * @returns {Promise<Object>} - TTS configuration
     */
    async getFriendTTSConfig(friendId) {
        return new Promise((resolve, reject) => {
            this.db.get(
                `SELECT tts_enabled, tts_voice, tts_speed, tts_pitch, tts_connection_id
                 FROM friends WHERE id = ?`,
                [friendId],
                (err, row) => {
                    if (err) reject(err);
                    else resolve(row || {
                        tts_enabled: false,
                        tts_voice: 'alloy',
                        tts_speed: 1.0,
                        tts_pitch: 1.0,
                        tts_connection_id: null
                    });
                }
            );
        });
    }

    /**
     * Update friend's TTS configuration
     * @param {number} friendId - Friend ID
     * @param {Object} config - New TTS configuration
     * @returns {Promise<boolean>}
     */
    async updateFriendTTSConfig(friendId, config) {
        return new Promise((resolve, reject) => {
            const fields = [];
            const values = [];
            
            if (config.tts_enabled !== undefined) {
                fields.push('tts_enabled = ?');
                values.push(config.tts_enabled ? 1 : 0);
            }
            if (config.tts_voice !== undefined) {
                fields.push('tts_voice = ?');
                values.push(config.tts_voice);
            }
            if (config.tts_speed !== undefined) {
                fields.push('tts_speed = ?');
                values.push(Math.min(Math.max(config.tts_speed, 0.5), 2.0));
            }
            if (config.tts_pitch !== undefined) {
                fields.push('tts_pitch = ?');
                values.push(Math.min(Math.max(config.tts_pitch, 0.5), 2.0));
            }
            if (config.tts_connection_id !== undefined) {
                fields.push('tts_connection_id = ?');
                values.push(config.tts_connection_id);
            }
            
            if (fields.length === 0) {
                resolve(true);
                return;
            }
            
            values.push(friendId);
            
            this.db.run(
                `UPDATE friends SET ${fields.join(', ')}, updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
                values,
                function(err) {
                    if (err) reject(err);
                    else resolve(this.changes > 0);
                }
            );
        });
    }

    /**
     * Get TTS connection by ID
     * @param {number} connectionId - Connection ID
     * @returns {Promise<Object>}
     */
    async getTTSConnection(connectionId) {
        return new Promise((resolve, reject) => {
            this.db.get(
                'SELECT * FROM tts_connections WHERE id = ?',
                [connectionId],
                (err, row) => {
                    if (err) reject(err);
                    else resolve(row);
                }
            );
        });
    }

    /**
     * Get default TTS connection (first available)
     * @returns {Promise<Object>}
     */
    async getDefaultTTSConnection() {
        return new Promise((resolve, reject) => {
            this.db.get(
                'SELECT * FROM tts_connections ORDER BY id LIMIT 1',
                [],
                (err, row) => {
                    if (err) reject(err);
                    else resolve(row);
                }
            );
        });
    }

    /**
     * Get browser TTS connection
     * @returns {Promise<Object>}
     */
    async getBrowserTTSConnection() {
        return new Promise((resolve, reject) => {
            this.db.get(
                "SELECT * FROM tts_connections WHERE provider = 'browser' LIMIT 1",
                [],
                (err, row) => {
                    if (err) reject(err);
                    else resolve(row);
                }
            );
        });
    }

    /**
     * Get available voices for a provider
     * @param {number} connectionId - TTS connection ID
     * @returns {Promise<Array>}
     */
    async getAvailableVoices(connectionId) {
        const connection = await this.getTTSConnection(connectionId);
        if (!connection) {
            throw new Error('TTS connection not found');
        }
        
        const provider = this.getProvider(connection);
        return await provider.getVoices();
    }

    /**
     * Generate cache key for TTS audio
     * @param {string} text - Text to synthesize
     * @param {Object} config - TTS configuration
     * @returns {string} - Cache key hash
     */
    generateCacheKey(text, config) {
        const data = `${text}_${config.tts_voice}_${config.tts_speed}_${config.tts_pitch}`;
        return crypto.createHash('sha256').update(data).digest('hex');
    }

    /**
     * Get cached audio
     * @param {number} friendId - Friend ID
     * @param {string} cacheKey - Cache key
     * @returns {Promise<Object|null>}
     */
    async getCachedAudio(friendId, cacheKey) {
        return new Promise((resolve, reject) => {
            this.db.get(
                `SELECT * FROM tts_audio_cache 
                 WHERE friend_id = ? AND text_hash = ? 
                 AND (expires_at IS NULL OR expires_at > datetime('now'))`,
                [friendId, cacheKey],
                (err, row) => {
                    if (err) reject(err);
                    else {
                        // Check if file still exists
                        if (row && row.audio_url) {
                            const filename = path.basename(row.audio_url);
                            const filepath = path.join(this.audioDir, filename);
                            if (!fs.existsSync(filepath)) {
                                // File was deleted, remove from cache
                                this.db.run(
                                    'DELETE FROM tts_audio_cache WHERE id = ?',
                                    [row.id]
                                );
                                resolve(null);
                                return;
                            }
                        }
                        resolve(row);
                    }
                }
            );
        });
    }

    /**
     * Cache audio metadata
     * @param {number} friendId - Friend ID
     * @param {string} cacheKey - Cache key
     * @param {string} audioUrl - Audio URL
     * @returns {Promise<void>}
     */
    async cacheAudio(friendId, cacheKey, audioUrl) {
        // Set expiration to 24 hours from now
        const expiresAt = new Date();
        expiresAt.setHours(expiresAt.getHours() + 24);
        
        return new Promise((resolve, reject) => {
            this.db.run(
                `INSERT INTO tts_audio_cache (friend_id, text_hash, audio_url, expires_at) 
                 VALUES (?, ?, ?, ?)
                 ON CONFLICT(friend_id, text_hash) DO UPDATE SET
                 audio_url = excluded.audio_url,
                 created_at = CURRENT_TIMESTAMP,
                 expires_at = excluded.expires_at`,
                [friendId, cacheKey, audioUrl, expiresAt.toISOString()],
                (err) => {
                    if (err) reject(err);
                    else resolve();
                }
            );
        });
    }

    /**
     * Clean up old audio files
     */
    async cleanupOldAudioFiles() {
        try {
            // Get expired cache entries
            const expiredEntries = await new Promise((resolve, reject) => {
                this.db.all(
                    `SELECT audio_url FROM tts_audio_cache 
                     WHERE expires_at < datetime('now')`,
                    [],
                    (err, rows) => {
                        if (err) reject(err);
                        else resolve(rows);
                    }
                );
            });
            
            // Delete expired audio files
            for (const entry of expiredEntries) {
                if (entry.audio_url) {
                    const filename = path.basename(entry.audio_url);
                    const filepath = path.join(this.audioDir, filename);
                    if (fs.existsSync(filepath)) {
                        fs.unlinkSync(filepath);
                    }
                }
            }
            
            // Remove expired cache entries
            await new Promise((resolve, reject) => {
                this.db.run(
                    `DELETE FROM tts_audio_cache WHERE expires_at < datetime('now')`,
                    [],
                    (err) => {
                        if (err) reject(err);
                        else resolve();
                    }
                );
            });
            
        } catch (error) {
            console.error('Error cleaning up old audio files:', error);
        }
    }

    /**
     * Get audio file path from URL
     * @param {string} filename - Audio filename
     * @returns {string} - Full file path
     */
    getAudioFilePath(filename) {
        return path.join(this.audioDir, filename);
    }
}

module.exports = TTSService;