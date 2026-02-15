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
                     confidenceScore = 1.0, sourceContext = null) {
        return new Promise((resolve, reject) => {
            // Check if memory already exists for this key
            this.db.get(
                'SELECT id FROM memories WHERE friend_id = ? AND memory_key = ?',
                [friendId, memoryKey],
                (err, existing) => {
                    if (err) {
                        reject(err);
                        return;
                    }

                    if (existing) {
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
}

module.exports = MemoryService;
