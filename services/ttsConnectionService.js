/**
 * TTS Connection Service
 * Manages CRUD operations for TTS connections
 */
class TTSConnectionService {
    constructor(db) {
        this.db = db;
    }

    /**
     * Get all TTS connections
     * @returns {Promise<Array>}
     */
    async getAllConnections() {
        return new Promise((resolve, reject) => {
            this.db.all(
                `SELECT id, name, provider, model, url, api_key, voice_list, region,
                        created_at, updated_at
                 FROM tts_connections
                 ORDER BY created_at DESC`,
                [],
                (err, rows) => {
                    if (err) reject(err);
                    else resolve(rows || []);
                }
            );
        });
    }

    /**
     * Get a single TTS connection by ID
     * @param {number} id - Connection ID
     * @returns {Promise<Object|null>}
     */
    async getConnectionById(id) {
        return new Promise((resolve, reject) => {
            this.db.get(
                `SELECT id, name, provider, model, url, api_key, voice_list, region,
                        created_at, updated_at
                 FROM tts_connections
                 WHERE id = ?`,
                [id],
                (err, row) => {
                    if (err) reject(err);
                    else resolve(row);
                }
            );
        });
    }

    /**
     * Create a new TTS connection
     * @param {Object} connectionData - Connection data
     * @returns {Promise<Object>}
     */
    async createConnection(connectionData) {
        const { name, provider, model, url, apiKey, voiceList, region } = connectionData;

        // Validate required fields
        if (!name || !provider || !model) {
            throw new Error('Name, provider, and model are required');
        }

        // Validate provider
        const validProviders = ['openai', 'browser', 'elevenlabs', 'gemini', 'azure', 'kokoro'];
        if (!validProviders.includes(provider)) {
            throw new Error(`Invalid provider. Must be one of: ${validProviders.join(', ')}`);
        }

        // Browser provider doesn't require URL or API key
        // Kokoro provider only requires URL, API key is optional
        if (provider === 'kokoro') {
            if (!url) {
                throw new Error('URL is required for Kokoro provider');
            }
        } else if (provider !== 'browser' && (!url || !apiKey)) {
            throw new Error('URL and API key are required for non-browser providers');
        }

        return new Promise((resolve, reject) => {
            this.db.run(
                `INSERT INTO tts_connections (name, provider, model, url, api_key, voice_list, region)
                 VALUES (?, ?, ?, ?, ?, ?, ?)`,
                [
                    name,
                    provider,
                    model,
                    url || null,
                    apiKey || null,
                    voiceList ? JSON.stringify(voiceList) : '[]',
                    region || null
                ],
                function(err) {
                    if (err) reject(err);
                    else {
                        resolve({
                            id: this.lastID,
                            name,
                            provider,
                            model,
                            url,
                            apiKey,
                            voiceList: voiceList || []
                        });
                    }
                }
            );
        });
    }

    /**
     * Update a TTS connection
     * @param {number} id - Connection ID
     * @param {Object} updates - Fields to update
     * @returns {Promise<Object>}
     */
    async updateConnection(id, updates) {
        const { name, provider, model, url, apiKey, voiceList, region } = updates;

        // Build update fields dynamically
        const fields = [];
        const values = [];

        if (name !== undefined) {
            fields.push('name = ?');
            values.push(name);
        }
        if (provider !== undefined) {
            fields.push('provider = ?');
            values.push(provider);
        }
        if (model !== undefined) {
            fields.push('model = ?');
            values.push(model);
        }
        if (url !== undefined) {
            fields.push('url = ?');
            values.push(url);
        }
        if (apiKey !== undefined) {
            fields.push('api_key = ?');
            values.push(apiKey);
        }
        if (voiceList !== undefined) {
            fields.push('voice_list = ?');
            values.push(JSON.stringify(voiceList));
        }
        if (region !== undefined) {
            fields.push('region = ?');
            values.push(region);
        }
        
        if (fields.length === 0) {
            throw new Error('No fields to update');
        }
        
        fields.push('updated_at = CURRENT_TIMESTAMP');
        values.push(id);
        
        return new Promise((resolve, reject) => {
            this.db.run(
                `UPDATE tts_connections SET ${fields.join(', ')} WHERE id = ?`,
                values,
                function(err) {
                    if (err) reject(err);
                    else if (this.changes === 0) {
                        reject(new Error('Connection not found'));
                    } else {
                        resolve({ id, ...updates });
                    }
                }
            );
        });
    }

    /**
     * Delete a TTS connection
     * @param {number} id - Connection ID
     * @returns {Promise<boolean>}
     */
    async deleteConnection(id) {
        return new Promise((resolve, reject) => {
            this.db.run(
                'DELETE FROM tts_connections WHERE id = ?',
                [id],
                function(err) {
                    if (err) reject(err);
                    else if (this.changes === 0) {
                        reject(new Error('Connection not found'));
                    } else {
                        resolve(true);
                    }
                }
            );
        });
    }

    /**
     * Get default TTS connection
     * @returns {Promise<Object|null>}
     */
    async getDefaultConnection() {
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
     * Test a TTS connection
     * @param {number} connectionId - Connection ID
     * @returns {Promise<Object>}
     */
    async testConnection(connectionId) {
        const connection = await this.getConnectionById(connectionId);
        if (!connection) {
            throw new Error('Connection not found');
        }

        const TTSService = require('./ttsService');
        const ttsService = new TTSService(this.db);
        
        try {
            const provider = ttsService.getProvider(connection);
            const isValid = await provider.testConnection();
            
            return {
                success: isValid,
                message: isValid ? 'Connection successful' : 'Connection failed',
                provider: connection.provider
            };
        } catch (error) {
            return {
                success: false,
                message: error.message,
                provider: connection.provider
            };
        }
    }

    /**
     * Get available voices for a connection
     * @param {number} connectionId - Connection ID
     * @returns {Promise<Array>}
     */
    async getVoicesForConnection(connectionId) {
        const connection = await this.getConnectionById(connectionId);
        if (!connection) {
            throw new Error('Connection not found');
        }

        const TTSService = require('./ttsService');
        const ttsService = new TTSService(this.db);
        
        try {
            const voices = await ttsService.getAvailableVoices(connectionId);
            return voices;
        } catch (error) {
            console.error('Error getting voices:', error);
            return [];
        }
    }
}

module.exports = TTSConnectionService;