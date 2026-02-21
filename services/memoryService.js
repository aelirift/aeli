/**
 * Memory Service Module
 * 
 * Handles all memory storage, retrieval, and management operations
 * for the Aeli.AI friends memory system.
 */

const sqlite3 = require('sqlite3').verbose();
const path = require('path');

class MemoryService {
    constructor(db) {
        this.db = db;
    }

    /**
     * Store a new memory or update existing one
     * @param {number} friendId - The friend ID
     * @param {string} memoryKey - The memory key (e.g., "birthday")
     * @param {string} memoryValue - The memory value
     * @param {string} memoryType - Type: 'factual', 'emotional', 'preference'
     * @param {number} confidenceScore - LLM confidence (0.0-1.0)
     * @param {string} sourceContext - Original conversation context
     * @returns {Promise<object>} - The stored memory
     */
    async storeMemory(friendId, memoryKey, memoryValue, memoryType = 'factual',
                     confidenceScore = 1.0, sourceContext = null, options = {}) {
        const { contradictsPrevious = false, isCorrection = false } = options;
        
        return new Promise((resolve, reject) => {
            // Check if memory already exists for this key
            this.db.get(
                'SELECT id, memory_value FROM memories WHERE friend_id = ? AND memory_key = ?',
                [friendId, memoryKey],
                (err, existing) => {
                    if (err) {
                        reject(err);
                        return;
                    }

                    // Handle contradiction: if contradicting previous value and this is a factual update,
                    // create a versioned key instead of overwriting
                    if (existing && contradictsPrevious && memoryType === 'factual') {
                        // Find the highest version number for this key
                        this.db.get(
                            `SELECT memory_key FROM memories
                             WHERE friend_id = ? AND memory_key LIKE ?
                             ORDER BY memory_key DESC LIMIT 1`,
                            [friendId, `${memoryKey}_v%`],
                            (err, versioned) => {
                                let newVersion = 2;
                                if (versioned) {
                                    const match = versioned.memory_key.match(/_v(\d+)$/);
                                    if (match) {
                                        newVersion = parseInt(match[1]) + 1;
                                    }
                                }
                                
                                const versionedKey = `${memoryKey}_v${newVersion}`;
                                console.log(`[MEMORY] Contradiction detected for ${memoryKey}, creating version ${versionedKey}`);
                                
                                // Insert the new version
                                this.db.run(
                                    `INSERT INTO memories
                                     (friend_id, memory_key, memory_value, memory_type,
                                      confidence_score, source_context, previous_version_key,
                                      contradicts_previous, is_correction)
                                     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                                    [friendId, versionedKey, memoryValue, memoryType,
                                     confidenceScore, sourceContext, memoryKey,
                                     contradictsPrevious ? 1 : 0, isCorrection ? 1 : 0],
                                    function(err) {
                                        if (err) {
                                            reject(err);
                                        } else {
                                            resolve({
                                                id: this.lastID,
                                                friendId,
                                                memoryKey: versionedKey,
                                                memoryValue,
                                                memoryType,
                                                confidenceScore,
                                                sourceContext,
                                                updated: false,
                                                isVersion: true,
                                                previousKey: memoryKey
                                            });
                                        }
                                    }
                                );
                            }
                        );
                    } else if (existing) {
                        // Check if value actually changed - only update if truly different
                        if (existing.memory_value !== memoryValue) {
                            // Update existing memory
                            this.db.run(
                                `UPDATE memories
                                 SET memory_value = ?,
                                     memory_type = ?,
                                     confidence_score = ?,
                                     source_context = ?,
                                     updated_at = CURRENT_TIMESTAMP
                                 WHERE id = ?`,
                                [memoryValue, memoryType, confidenceScore, sourceContext, existing.id],
                                function(err) {
                                    if (err) {
                                        reject(err);
                                    } else {
                                        resolve({
                                            id: existing.id,
                                            friendId,
                                            memoryKey,
                                            memoryValue,
                                            memoryType,
                                            confidenceScore,
                                            sourceContext,
                                            updated: true
                                        });
                                    }
                                }
                            );
                        } else {
                            // Value unchanged - no update needed
                            resolve({
                                id: existing.id,
                                friendId,
                                memoryKey,
                                memoryValue,
                                memoryType,
                                confidenceScore,
                                sourceContext,
                                updated: false,
                                unchanged: true
                            });
                        }
                    } else {
                        // Insert new memory
                        this.db.run(
                            `INSERT INTO memories
                             (friend_id, memory_key, memory_value, memory_type,
                              confidence_score, source_context)
                             VALUES (?, ?, ?, ?, ?, ?)`,
                            [friendId, memoryKey, memoryValue, memoryType,
                             confidenceScore, sourceContext],
                            function(err) {
                                if (err) {
                                    reject(err);
                                } else {
                                    resolve({
                                        id: this.lastID,
                                        friendId,
                                        memoryKey,
                                        memoryValue,
                                        memoryType,
                                        confidenceScore,
                                        sourceContext,
                                        updated: false
                                    });
                                }
                            }
                        );
                    }
                }
            );
        });
    }

    /**
     * Retrieve memories for a friend
     * @param {number} friendId - The friend ID
     * @param {object} options - Query options
     * @param {string} options.query - Search query (optional)
     * @param {array} options.types - Memory types to filter (optional)
     * @param {number} options.limit - Maximum number of memories (default: 10)
     * @param {string} options.orderBy - Sort order: 'relevance', 'recent', 'accessed'
     * @returns {Promise<array>} - Array of memories
     */
    async getMemories(friendId, options = {}) {
        const { query, types, limit = 10, orderBy = 'recent' } = options;

        let sql = `
            SELECT id, friend_id, memory_key, memory_value, memory_type,
                   confidence_score, source_context, last_accessed, 
                   access_count, created_at
            FROM memories 
            WHERE friend_id = ?
        `;
        const params = [friendId];

        // Add type filter
        if (types && types.length > 0) {
            const placeholders = types.map(() => '?').join(',');
            sql += ` AND memory_type IN (${placeholders})`;
            params.push(...types);
        }

        // Add search filter
        if (query) {
            sql += ` AND (memory_key LIKE ? OR memory_value LIKE ? OR source_context LIKE ?)`;
            const likePattern = `%${query}%`;
            params.push(likePattern, likePattern, likePattern);
        }

        // Add ordering
        switch (orderBy) {
            case 'relevance':
                sql += ` ORDER BY (confidence_score * 10 + access_count * 0.1) DESC`;
                break;
            case 'recent':
                sql += ` ORDER BY updated_at DESC`;
                break;
            case 'accessed':
                sql += ` ORDER BY last_accessed DESC, access_count DESC`;
                break;
            default:
                sql += ` ORDER BY updated_at DESC`;
        }

        sql += ` LIMIT ?`;
        params.push(limit);

        return new Promise((resolve, reject) => {
            this.db.all(sql, params, (err, rows) => {
                if (err) {
                    reject(err);
                } else {
                    resolve(rows.map(row => ({
                        id: row.id,
                        friendId: row.friend_id,
                        memoryKey: row.memory_key,
                        memoryValue: row.memory_value,
                        memoryType: row.memory_type,
                        confidenceScore: row.confidence_score,
                        sourceContext: row.source_context,
                        lastAccessed: row.last_accessed,
                        accessCount: row.access_count,
                        createdAt: row.created_at
                    })));
                }
            });
        });
    }

    /**
     * Search memories by keywords with relevance scoring
     * @param {number} friendId - The friend ID
     * @param {array} keywords - Array of keywords to search
     * @param {number} threshold - Minimum relevance score (0.0-1.0)
     * @param {number} limit - Maximum results
     * @returns {Promise<array>} - Array of memories with relevance scores
     */
    async searchMemories(friendId, keywords, threshold = 0.3, limit = 10) {
        if (!keywords || keywords.length === 0) {
            return this.getMemories(friendId, { limit });
        }

        // Build search conditions
        const searchConditions = keywords.map(() => 
            `(memory_key LIKE ? OR memory_value LIKE ? OR source_context LIKE ?)`
        ).join(' OR ');

        const searchParams = [];
        keywords.forEach(keyword => {
            const pattern = `%${keyword}%`;
            searchParams.push(pattern, pattern, pattern);
        });

        // Calculate max possible score for threshold
        const maxScore = keywords.length * 6; // 3+2+1 per keyword
        const minScore = threshold * maxScore;

        // Use a simpler approach: get all matching memories, then calculate relevance in JS
        const sql = `
            SELECT id, friend_id, memory_key, memory_value, memory_type,
                   confidence_score, source_context, last_accessed, 
                   access_count, created_at
            FROM memories 
            WHERE friend_id = ? AND (${searchConditions})
            ORDER BY confidence_score DESC, last_accessed DESC
            LIMIT ?
        `;

        const params = [friendId, ...searchParams, limit * 2]; // Get more to filter

        return new Promise((resolve, reject) => {
            this.db.all(sql, params, (err, rows) => {
                if (err) {
                    reject(err);
                } else {
                    // Calculate relevance scores in JS
                    const scored = rows.map(row => {
                        let relevanceScore = 0;
                        const keyLower = row.memory_key.toLowerCase();
                        const valueLower = row.memory_value.toLowerCase();
                        const contextLower = (row.source_context || '').toLowerCase();
                        
                        keywords.forEach(kw => {
                            const kwLower = kw.toLowerCase();
                            if (keyLower.includes(kwLower)) relevanceScore += 3;
                            if (valueLower.includes(kwLower)) relevanceScore += 2;
                            if (contextLower.includes(kwLower)) relevanceScore += 1;
                        });

                        return {
                            id: row.id,
                            friendId: row.friend_id,
                            memoryKey: row.memory_key,
                            memoryValue: row.memory_value,
                            memoryType: row.memory_type,
                            confidenceScore: row.confidence_score,
                            sourceContext: row.source_context,
                            lastAccessed: row.last_accessed,
                            accessCount: row.access_count,
                            createdAt: row.created_at,
                            relevanceScore
                        };
                    });

                    // Filter by threshold and sort
                    const filtered = scored
                        .filter(m => m.relevanceScore >= minScore)
                        .sort((a, b) => b.relevanceScore - a.relevanceScore)
                        .slice(0, limit);

                    resolve(filtered);
                }
            });
        });
    }

    /**
     * Update memory access tracking
     * @param {number} memoryId - The memory ID
     */
    async trackAccess(memoryId) {
        return new Promise((resolve, reject) => {
            this.db.run(
                `UPDATE memories 
                 SET last_accessed = CURRENT_TIMESTAMP, 
                     access_count = access_count + 1 
                 WHERE id = ?`,
                [memoryId],
                function(err) {
                    if (err) {
                        reject(err);
                    } else {
                        resolve({ updated: this.changes > 0 });
                    }
                }
            );
        });
    }

    /**
     * Get a single memory by ID
     * @param {number} memoryId - The memory ID
     * @returns {Promise<object>} - The memory
     */
    async getMemoryById(memoryId) {
        return new Promise((resolve, reject) => {
            this.db.get(
                `SELECT id, friend_id, memory_key, memory_value, memory_type,
                        confidence_score, source_context, last_accessed, 
                        access_count, created_at
                 FROM memories WHERE id = ?`,
                [memoryId],
                (err, row) => {
                    if (err) {
                        reject(err);
                    } else if (!row) {
                        resolve(null);
                    } else {
                        resolve({
                            id: row.id,
                            friendId: row.friend_id,
                            memoryKey: row.memory_key,
                            memoryValue: row.memory_value,
                            memoryType: row.memory_type,
                            confidenceScore: row.confidence_score,
                            sourceContext: row.source_context,
                            lastAccessed: row.last_accessed,
                            accessCount: row.access_count,
                            createdAt: row.created_at
                        });
                    }
                }
            );
        });
    }

    /**
     * Update an existing memory
     * @param {number} memoryId - The memory ID
     * @param {object} updates - Fields to update
     * @returns {Promise<object>} - Updated memory
     */
    async updateMemory(memoryId, updates) {
        const allowedFields = ['memory_key', 'memory_value', 'memory_type', 
                              'confidence_score', 'source_context'];
        const fields = [];
        const values = [];

        for (const [key, value] of Object.entries(updates)) {
            if (allowedFields.includes(key)) {
                fields.push(`${key} = ?`);
                values.push(value);
            }
        }

        if (fields.length === 0) {
            throw new Error('No valid fields to update');
        }

        values.push(memoryId);

        return new Promise((resolve, reject) => {
            this.db.run(
                `UPDATE memories SET ${fields.join(', ')}, updated_at = CURRENT_TIMESTAMP 
                 WHERE id = ?`,
                values,
                function(err) {
                    if (err) {
                        reject(err);
                    } else if (this.changes === 0) {
                        resolve(null);
                    } else {
                        resolve({ id: memoryId, updated: true });
                    }
                }
            );
        });
    }

    /**
     * Delete a memory
     * @param {number} memoryId - The memory ID
     * @returns {Promise<boolean>} - True if deleted
     */
    async deleteMemory(memoryId) {
        return new Promise((resolve, reject) => {
            this.db.run(
                'DELETE FROM memories WHERE id = ?',
                [memoryId],
                function(err) {
                    if (err) {
                        reject(err);
                    } else {
                        resolve(this.changes > 0);
                    }
                }
            );
        });
    }

    /**
     * Delete all memories for a friend
     * @param {number} friendId - The friend ID
     * @returns {Promise<number>} - Number of memories deleted
     */
    async deleteAllMemories(friendId) {
        return new Promise((resolve, reject) => {
            this.db.run(
                'DELETE FROM memories WHERE friend_id = ?',
                [friendId],
                function(err) {
                    if (err) {
                        reject(err);
                    } else {
                        resolve(this.changes);
                    }
                }
            );
        });
    }

    /**
     * Format memories for use in LLM context
     * @param {array} memories - Array of memories
     * @returns {string} - Formatted memories string
     */
    formatMemoriesForContext(memories) {
        if (!memories || memories.length === 0) {
            return '';
        }

        // Group memories by type
        const grouped = memories.reduce((acc, memory) => {
            if (!acc[memory.memoryType]) {
                acc[memory.memoryType] = [];
            }
            acc[memory.memoryType].push(memory);
            return acc;
        }, {});

        let formatted = '';
        
        for (const [type, mems] of Object.entries(grouped)) {
            formatted += `\n${type.toUpperCase()} MEMORIES:\n`;
            mems.forEach(mem => {
                formatted += `- ${mem.memoryKey}: ${mem.memoryValue}\n`;
            });
        }

        return formatted.trim();
    }

    /**
     * Get memory statistics for a friend
     * @param {number} friendId - The friend ID
     * @returns {Promise<object>} - Memory statistics
     */
    async getMemoryStats(friendId) {
        return new Promise((resolve, reject) => {
            this.db.get(
                `SELECT 
                    COUNT(*) as total_memories,
                    COUNT(CASE WHEN memory_type = 'factual' THEN 1 END) as factual_count,
                    COUNT(CASE WHEN memory_type = 'emotional' THEN 1 END) as emotional_count,
                    COUNT(CASE WHEN memory_type = 'preference' THEN 1 END) as preference_count,
                    AVG(confidence_score) as avg_confidence,
                    MAX(created_at) as last_memory_created
                 FROM memories WHERE friend_id = ?`,
                [friendId],
                (err, row) => {
                    if (err) {
                        reject(err);
                    } else {
                        resolve({
                            totalMemories: row.total_memories,
                            byType: {
                                factual: row.factual_count,
                                emotional: row.emotional_count,
                                preference: row.preference_count
                            },
                            averageConfidence: row.avg_confidence,
                            lastMemoryCreated: row.last_memory_created
                        });
                    }
                }
            );
        });
    }
    // ============================================
    // NEW METHODS FOR FLEXIBLE ATTRIBUTES (v009)
    // ============================================

    /**
     * Store a new memory with flexible attributes
     * @param {number} friendId - The friend ID
     * @param {string} memoryKey - The memory key (e.g., "birthday")
     * @param {string} memoryValue - The memory value
     * @param {object} options - Memory options
     * @param {string} options.memoryType - Type: 'factual', 'emotional', 'preference'
     * @param {number} options.confidenceScore - LLM confidence (0.0-1.0)
     * @param {string} options.sourceContext - Original conversation context
     * @param {object} options.attributes - Flexible attributes object
     * @returns {Promise<object>} - The stored memory with attributes
     */
    async storeMemoryWithAttributes(friendId, memoryKey, memoryValue, options = {}) {
        const {
            memoryType = 'factual',
            confidenceScore = 1.0,
            sourceContext = null,
            attributes = {}
        } = options;

        return new Promise((resolve, reject) => {
            // First insert the memory
            this.db.run(
                `INSERT INTO memories
                 (friend_id, memory_key, memory_value, memory_type,
                  confidence_score, source_context)
                 VALUES (?, ?, ?, ?, ?, ?)`,
                [friendId, memoryKey, memoryValue, memoryType, confidenceScore, sourceContext],
                function(err) {
                    if (err) {
                        reject(err);
                        return;
                    }

                    const memoryId = this.lastID;

                    // If there are attributes, insert them
                    if (Object.keys(attributes).length > 0) {
                        const attrEntries = Object.entries(attributes);
                        const placeholders = attrEntries.map(() => '(?, ?, ?)').join(', ');
                        const attrValues = attrEntries.flatMap(([key, value]) =>
                            [memoryId, key, String(value)]
                        );

                        this.db.run(
                            `INSERT INTO memory_attributes (memory_id, attr_key, attr_value) VALUES ${placeholders}`,
                            attrValues,
                            function(err) {
                                if (err) {
                                    // Rollback the memory if attribute insert fails
                                    this.db.run('DELETE FROM memories WHERE id = ?', [memoryId], () => {});
                                    reject(err);
                                    return;
                                }

                                resolve({
                                    id: memoryId,
                                    friendId,
                                    memoryKey,
                                    memoryValue,
                                    memoryType,
                                    confidenceScore,
                                    sourceContext,
                                    attributes,
                                    updated: false
                                });
                            }.bind(this)
                        );
                    } else {
                        resolve({
                            id: memoryId,
                            friendId,
                            memoryKey,
                            memoryValue,
                            memoryType,
                            confidenceScore,
                            sourceContext,
                            attributes: {},
                            updated: false
                        });
                    }
                }.bind(this)
            );
        });
    }

    /**
     * Add a single attribute to an existing memory
     * @param {number} memoryId - The memory ID
     * @param {string} attrKey - The attribute key
     * @param {string} attrValue - The attribute value
     * @returns {Promise<object>} - The created attribute
     */
    async addMemoryAttribute(memoryId, attrKey, attrValue) {
        return new Promise((resolve, reject) => {
            // Check if attribute already exists
            this.db.get(
                'SELECT id FROM memory_attributes WHERE memory_id = ? AND attr_key = ?',
                [memoryId, attrKey],
                (err, existing) => {
                    if (err) {
                        reject(err);
                        return;
                    }

                    if (existing) {
                        // Update existing attribute
                        this.db.run(
                            'UPDATE memory_attributes SET attr_value = ? WHERE memory_id = ? AND attr_key = ?',
                            [String(attrValue), memoryId, attrKey],
                            function(err) {
                                if (err) {
                                    reject(err);
                                } else {
                                    resolve({
                                        id: existing.id,
                                        memoryId,
                                        attrKey,
                                        attrValue: String(attrValue),
                                        updated: true
                                    });
                                }
                            }
                        );
                    } else {
                        // Insert new attribute
                        this.db.run(
                            'INSERT INTO memory_attributes (memory_id, attr_key, attr_value) VALUES (?, ?, ?)',
                            [memoryId, attrKey, String(attrValue)],
                            function(err) {
                                if (err) {
                                    reject(err);
                                } else {
                                    resolve({
                                        id: this.lastID,
                                        memoryId,
                                        attrKey,
                                        attrValue: String(attrValue),
                                        updated: false
                                    });
                                }
                            }
                        );
                    }
                }
            );
        });
    }

    /**
     * Update multiple attributes for a memory
     * @param {number} memoryId - The memory ID
     * @param {object} attributes - Object of key-value pairs
     * @returns {Promise<array>} - Array of updated/created attributes
     */
    async updateMemoryAttributes(memoryId, attributes) {
        const results = [];
        
        for (const [key, value] of Object.entries(attributes)) {
            const result = await this.addMemoryAttribute(memoryId, key, value);
            results.push(result);
        }
        
        return results;
    }

    /**
     * Get a memory with all its attributes
     * @param {number} memoryId - The memory ID
     * @returns {Promise<object>} - Memory with attributes
     */
    async getMemoryWithAttributes(memoryId) {
        return new Promise((resolve, reject) => {
            // Get the memory
            this.db.get(
                'SELECT * FROM memories WHERE id = ?',
                [memoryId],
                (err, memory) => {
                    if (err) {
                        reject(err);
                        return;
                    }

                    if (!memory) {
                        resolve(null);
                        return;
                    }

                    // Get all attributes
                    this.db.all(
                        'SELECT attr_key, attr_value FROM memory_attributes WHERE memory_id = ?',
                        [memoryId],
                        (err, attrs) => {
                            if (err) {
                                reject(err);
                                return;
                            }

                            // Convert array to object
                            const attributes = {};
                            attrs.forEach(attr => {
                                attributes[attr.attr_key] = attr.attr_value;
                            });

                            resolve({
                                id: memory.id,
                                friendId: memory.friend_id,
                                memoryKey: memory.memory_key,
                                memoryValue: memory.memory_value,
                                memoryType: memory.memory_type,
                                confidenceScore: memory.confidence_score,
                                sourceContext: memory.source_context,
                                previousVersionKey: memory.previous_version_key,
                                contradictsPrevious: memory.contradicts_previous === 1,
                                isCorrection: memory.is_correction === 1,
                                lastAccessed: memory.last_accessed,
                                accessCount: memory.access_count,
                                createdAt: memory.created_at,
                                updatedAt: memory.updated_at,
                                attributes
                            });
                        }
                    );
                }
            );
        });
    }

    /**
     * Get all memories for a friend with their attributes
     * @param {number} friendId - The friend ID
     * @param {object} options - Query options
     * @returns {Promise<array>} - Array of memories with attributes
     */
    async getMemoriesWithAttributes(friendId, options = {}) {
        const { limit = 50 } = options;

        return new Promise((resolve, reject) => {
            this.db.all(
                `SELECT * FROM memories WHERE friend_id = ? ORDER BY last_accessed DESC LIMIT ?`,
                [friendId, limit],
                (err, memories) => {
                    if (err) {
                        reject(err);
                        return;
                    }

                    if (memories.length === 0) {
                        resolve([]);
                        return;
                    }

                    // Get all attributes for these memories
                    const memoryIds = memories.map(m => m.id);
                    const placeholders = memoryIds.map(() => '?').join(',');

                    this.db.all(
                        `SELECT * FROM memory_attributes WHERE memory_id IN (${placeholders})`,
                        memoryIds,
                        (err, allAttrs) => {
                            if (err) {
                                reject(err);
                                return;
                            }

                            // Group attributes by memory_id
                            const attrsByMemoryId = {};
                            allAttrs.forEach(attr => {
                                if (!attrsByMemoryId[attr.memory_id]) {
                                    attrsByMemoryId[attr.memory_id] = {};
                                }
                                attrsByMemoryId[attr.memory_id][attr.attr_key] = attr.attr_value;
                            });

                            // Combine memories with their attributes
                            const result = memories.map(memory => ({
                                id: memory.id,
                                friendId: memory.friend_id,
                                memoryKey: memory.memory_key,
                                memoryValue: memory.memory_value,
                                memoryType: memory.memory_type,
                                confidenceScore: memory.confidence_score,
                                sourceContext: memory.source_context,
                                previousVersionKey: memory.previous_version_key,
                                contradictsPrevious: memory.contradicts_previous === 1,
                                isCorrection: memory.is_correction === 1,
                                lastAccessed: memory.last_accessed,
                                accessCount: memory.access_count,
                                createdAt: memory.created_at,
                                updatedAt: memory.updated_at,
                                attributes: attrsByMemoryId[memory.id] || {}
                            }));

                            resolve(result);
                        }
                    );
                }
            );
        });
    }
}

module.exports = MemoryService;
