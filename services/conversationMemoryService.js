/**
 * Conversation Memory Service
 * 
 * Handles:
 * - Short-term memory: Key-value memories with context tags (user:name, preference:food, etc.)
 * - Conversation memory: Last 30 conversations verbatim, older 70 summarized
 * - Memory extraction: LLM-based extraction of key info from conversations
 * - Memory retrieval: Context-aware retrieval of relevant memories for LLM
 */

class ConversationMemoryService {
    constructor(db, llmServiceOrNull) {
        this.db = db;
        this.llmService = llmServiceOrNull;
        
        // Configuration
        this.VERBATIM_COUNT = 30;  // Latest 30 conversations verbatim
        this.SUMMARY_COUNT = 70;   // Older 70 conversations summarized
        this.MAX_SUMMARY_TURNS = 10; // Turns to summarize at once
    }

    /**
     * Set the LLM completion function dynamically
     * @param {Function} callLLM - Async function that takes a prompt and returns { text: ... }
     */
    setLLMCallback(callLLM) {
        this.llmService = { complete: callLLM };
    }

    // ==================== SHORT-TERM MEMORY ====================

    /**
     * Store a short-term memory with context tags
     * @param {number} friendId - Friend ID
     * @param {string} memoryKey - Memory key (e.g., "user:name", "preference:food")
     * @param {Array} contextTags - Array of context tags (e.g., ["user", "name"])
     * @param {string} content - Memory content
     * @param {number} enforceCount - Initial enforce count (default 0)
     */
    async storeShortTermMemory(friendId, memoryKey, contextTags, content, enforceCount = 0) {
        return new Promise((resolve, reject) => {
            const tagsJson = JSON.stringify(contextTags);
            
            this.db.get(
                'SELECT id FROM short_term_memories WHERE friend_id = ? AND memory_key = ?',
                [friendId, memoryKey],
                (err, existing) => {
                    if (err) {
                        reject(err);
                        return;
                    }

                    if (existing) {
                        // Update existing
                        this.db.run(
                            `UPDATE short_term_memories 
                             SET memory_content = ?, 
                                 context_tags = ?,
                                 enforce_count = ?,
                                 updated_at = CURRENT_TIMESTAMP,
                                 last_accessed = CURRENT_TIMESTAMP,
                                 access_count = access_count + 1
                             WHERE id = ?`,
                            [content, tagsJson, enforceCount, existing.id],
                            function(err) {
                                if (err) reject(err);
                                else resolve({ id: existing.id, updated: true });
                            }
                        );
                    } else {
                        // Insert new
                        this.db.run(
                            `INSERT INTO short_term_memories 
                             (friend_id, memory_key, context_tags, memory_content, enforce_count) 
                             VALUES (?, ?, ?, ?, ?)`,
                            [friendId, memoryKey, tagsJson, content, enforceCount],
                            function(err) {
                                if (err) reject(err);
                                else resolve({ id: this.lastID, updated: false });
                            }
                        );
                    }
                }
            );
        });
    }

    /**
     * Increment enforce count for a memory
     */
    async incrementEnforceCount(friendId, memoryKey) {
        return new Promise((resolve, reject) => {
            this.db.run(
                `UPDATE short_term_memories 
                 SET enforce_count = enforce_count + 1,
                     last_accessed = CURRENT_TIMESTAMP
                 WHERE friend_id = ? AND memory_key = ?`,
                [friendId, memoryKey],
                function(err) {
                    if (err) reject(err);
                    else resolve();
                }
            );
        });
    }

    /**
     * Get all short-term memories for a friend
     */
    async getShortTermMemories(friendId) {
        return new Promise((resolve, reject) => {
            this.db.all(
                `SELECT * FROM short_term_memories 
                 WHERE friend_id = ?
                 ORDER BY created_at DESC`,
                [friendId],
                (err, rows) => {
                    if (err) reject(err);
                    else resolve(rows || []);
                }
            );
        });
    }

    /**
     * Get short-term memories matching context tags or key
     */
    async searchShortTermMemories(friendId, searchTags = [], searchKey = null) {
        const memories = await this.getShortTermMemories(friendId);
        
        return memories.filter(m => {
            const tags = JSON.parse(m.context_tags || '[]');
            
            // Check if any search tag matches
            const tagMatch = searchTags.some(tag => 
                tags.includes(tag) || m.memory_key.includes(tag)
            );
            
            // Check if key matches
            const keyMatch = searchKey && m.memory_key.includes(searchKey);
            
            return tagMatch || keyMatch;
        });
    }

    /**
     * Delete a short-term memory
     */
    async deleteShortTermMemory(friendId, memoryKey) {
        return new Promise((resolve, reject) => {
            this.db.run(
                'DELETE FROM short_term_memories WHERE friend_id = ? AND memory_key = ?',
                [friendId, memoryKey],
                function(err) {
                    if (err) reject(err);
                    else resolve();
                }
            );
        });
    }

    // ==================== CONVERSATION MEMORY ====================

    /**
     * Store a conversation turn (user message + friend response)
     */
    async storeConversation(friendId, userMessage, friendResponse) {
        // Get the next turn number
        const countResult = await new Promise((resolve, reject) => {
            this.db.get(
                'SELECT COUNT(*) as count FROM conversations WHERE friend_id = ?',
                [friendId],
                (err, row) => {
                    if (err) reject(err);
                    else resolve(row?.count || 0);
                }
            );
        });

        const turnNumber = countResult + 1;

        return new Promise((resolve, reject) => {
            this.db.run(
                `INSERT INTO conversations (friend_id, user_message, friend_response, turn_number) 
                 VALUES (?, ?, ?, ?)`,
                [friendId, userMessage, friendResponse, turnNumber],
                function(err) {
                    if (err) reject(err);
                    else resolve({ id: this.lastID, turnNumber });
                }
            );
        });
    }

    /**
     * Get conversation context for LLM
     * Returns: last 30 verbatim + summary of older 70
     */
    async getConversationContext(friendId) {
        // Get total count
        const countResult = await new Promise((resolve, reject) => {
            this.db.get(
                'SELECT COUNT(*) as count FROM conversations WHERE friend_id = ?',
                [friendId],
                (err, row) => {
                    if (err) reject(err);
                    else resolve(row?.count || 0);
                }
            );
        });

        const totalTurns = countResult;

        // Get verbatim conversations (latest 30)
        const verbatimConversations = await new Promise((resolve, reject) => {
            this.db.all(
                `SELECT * FROM conversations 
                 WHERE friend_id = ? AND is_summary = FALSE
                 ORDER BY turn_number DESC
                 LIMIT ?`,
                [friendId, this.VERBATIM_COUNT],
                (err, rows) => {
                    if (err) reject(err);
                    else resolve(rows || []);
                }
            );
        });

        // Get summaries (from older conversations)
        let summaryText = '';
        if (totalTurns > this.VERBATIM_COUNT) {
            const summaries = await new Promise((resolve, reject) => {
                this.db.all(
                    `SELECT summary FROM conversation_summaries 
                     WHERE friend_id = ?
                     ORDER BY start_turn ASC`,
                    [friendId],
                    (err, rows) => {
                        if (err) reject(err);
                        else resolve(rows || []);
                    }
                );
            });
            summaryText = summaries.map(s => s.summary).join('\n\n');
        }

        // Format verbatim conversations (reverse to get chronological order)
        const verbatimText = verbatimConversations
            .reverse()
            .map(c => `User: ${c.user_message}\nFriend: ${c.friend_response}`)
            .join('\n\n');

        return {
            verbatim: verbatimText,
            summary: summaryText,
            totalTurns,
            verbatimCount: verbatimConversations.length,
            hasSummary: !!summaryText
        };
    }

    /**
     * Check if summarization is needed and summarize if necessary
     * Called after storing a new conversation turn
     * @param {number} friendId - Friend ID
     * @param {Function} callLLM - Optional LLM callback override
     */
    async maybeSummarize(friendId, callLLM = null) {
        const countResult = await new Promise((resolve, reject) => {
            this.db.get(
                'SELECT COUNT(*) as count FROM conversations WHERE friend_id = ?',
                [friendId],
                (err, row) => {
                    if (err) reject(err);
                    else resolve(row?.count || 0);
                }
            );
        });

        const totalTurns = countResult;

        // Only summarize when we have more than 30 + 70 = 100 conversations
        // and haven't already summarized the next batch
        if (totalTurns > this.VERBATIM_COUNT + this.SUMMARY_COUNT) {
            // Check if we need to create a new summary
            const lastSummary = await new Promise((resolve, reject) => {
                this.db.get(
                    `SELECT end_turn FROM conversation_summaries 
                     WHERE friend_id = ? ORDER BY end_turn DESC LIMIT 1`,
                    [friendId],
                    (err, row) => {
                        if (err) reject(err);
                        else resolve(row);
                    }
                );
            });

            const lastSummarizedTurn = lastSummary?.end_turn || this.VERBATIM_COUNT;
            const nextTurnToSummarize = lastSummarizedTurn + 1;

            // Summarize the next batch of conversations
            await this.summarizeConversations(friendId, nextTurnToSummarize, this.SUMMARY_COUNT, callLLM);
        }
    }

    /**
     * Summarize a batch of conversations
     * @param {number} friendId - Friend ID
     * @param {number} startTurn - Starting turn number
     * @param {number} count - Number of turns to summarize
     * @param {Function} callLLM - Optional LLM callback override
     */
    async summarizeConversations(friendId, startTurn, count, callLLM = null) {
        // Get conversations to summarize
        const conversations = await new Promise((resolve, reject) => {
            this.db.all(
                `SELECT * FROM conversations
                 WHERE friend_id = ? AND turn_number >= ? AND turn_number < ?
                 ORDER BY turn_number ASC`,
                [friendId, startTurn, startTurn + count],
                (err, rows) => {
                    if (err) reject(err);
                    else resolve(rows || []);
                }
            );
        });

        if (conversations.length === 0) return;

        // Build prompt for LLM summarization
        const conversationText = conversations
            .map(c => `User: ${c.user_message}\nFriend: ${c.friend_response}`)
            .join('\n\n');

        const summaryPrompt = `Please summarize the following conversation concisely, focusing on:
1. Key facts learned about the user
2. Important topics discussed
3. User preferences or interests mentioned

Conversation:
${conversationText}

Provide a brief summary (2-3 sentences max):`;

        // Get summary from LLM (if available)
        let summary = '';
        const llmToUse = callLLM || (this.llmService?.complete || this.llmService);
        if (llmToUse) {
            try {
                const response = await llmToUse(summaryPrompt);
                summary = response?.text || '';
            } catch (err) {
                console.error('Failed to generate summary:', err);
                summary = '[Summary unavailable]';
            }
        } else {
            summary = `[${conversations.length} conversations from turn ${startTurn} to ${startTurn + count - 1}]`;
        }

        // Store summary
        await new Promise((resolve, reject) => {
            this.db.run(
                `INSERT INTO conversation_summaries 
                 (friend_id, summary, start_turn, end_turn) 
                 VALUES (?, ?, ?, ?)`,
                [friendId, summary, startTurn, startTurn + count - 1],
                function(err) {
                    if (err) reject(err);
                    else resolve();
                }
            );
        });

        // Mark these conversations as summarized
        await new Promise((resolve, reject) => {
            this.db.run(
                `UPDATE conversations SET is_summary = TRUE 
                 WHERE friend_id = ? AND turn_number >= ? AND turn_number < ?`,
                [friendId, startTurn, startTurn + count],
                function(err) {
                    if (err) reject(err);
                    else resolve();
                }
            );
        });

        console.log(`[Memory] Created summary for friend ${friendId}: turns ${startTurn}-${startTurn + count - 1}`);
    }

    // ==================== MEMORY EXTRACTION ====================

    /**
     * Extract key information from a conversation turn and store in short-term memory
     * @param {number} friendId - Friend ID
     * @param {string} userMessage - User's message
     * @param {string} friendResponse - Friend's response
     * @param {Function} callLLM - Optional LLM callback override
     */
    async extractAndStoreMemories(friendId, userMessage, friendResponse, callLLM = null) {
        const llmToUse = callLLM || (this.llmService?.complete || this.llmService);
        if (!llmToUse) {
            console.log('[Memory] No LLM service available for memory extraction');
            return;
        }

        const extractionPrompt = `Analyze this conversation and extract key information about the user.

Conversation:
User: ${userMessage}
Friend: ${friendResponse}

Extract any of the following if mentioned:
- User's name (key: user:name)
- User's preferences (key: preference:category)
- User's interests (key: interest:topic)
- User's background facts (key: user:fact)
- Emotional state or mood (key: emotion:state)

Respond in JSON format:
{
  "memories": [
    {"key": "user:name", "tags": ["user", "name"], "content": "the name mentioned"},
    {"key": "preference:food", "tags": ["preference", "food"], "content": "the food preference"}
  ]
}

Only include memories if they were explicitly mentioned. Return empty array if nothing important found.`;

        try {
            const response = await llmToUse(extractionPrompt);
            const responseText = response?.text || '';

            // Parse JSON from response
            const jsonMatch = responseText.match(/\{[\s\S]*\}/);
            if (jsonMatch) {
                const parsed = JSON.parse(jsonMatch[0]);
                const memories = parsed.memories || [];

                for (const memory of memories) {
                    await this.storeShortTermMemory(
                        friendId,
                        memory.key,
                        memory.tags,
                        memory.content
                    );
                }

                if (memories.length > 0) {
                    console.log(`[Memory] Extracted ${memories.length} memories for friend ${friendId}`);
                }
            }
        } catch (err) {
            console.error('[Memory] Memory extraction failed:', err);
        }
    }

    // ==================== CONTEXT FOR LLM ====================

    /**
     * Get relevant short-term memories for LLM context
     * @param {number} friendId - Friend ID
     * @param {string} userMessage - Current user message (to find relevant memories)
     */
    async getRelevantMemories(friendId, userMessage) {
        // Simple keyword-based retrieval
        // Extract keywords from user message and remove punctuation
        const keywords = userMessage.toLowerCase()
            .replace(/[^\w\s]/g, '') // Remove punctuation
            .split(/\s+/)
            .filter(w => w.length > 2); // Reduced to 2 chars to catch more words
        
        const memories = await this.getShortTermMemories(friendId);
        
        // Score memories by relevance
        const scored = memories.map(m => {
            let score = 0;
            
            // Check if any keyword matches memory content or tags
            const content = (m.memory_content + ' ' + m.context_tags).toLowerCase();
            for (const kw of keywords) {
                // Also check if the keyword is contained in the content
                if (content.includes(kw)) {
                    score += 2;
                } else if (kw.length > 3 && content.includes(kw.substring(0, kw.length - 1))) {
                    // Handle partial matches (e.g., "name?" matches "name")
                    score += 1;
                }
            }
            
            // Boost by enforce count (frequently referenced = important)
            score += m.enforce_count * 0.5;
            
            return { ...m, relevanceScore: score };
        });

        // Sort by relevance and return top 10
        return scored
            .filter(m => m.relevanceScore > 0)
            .sort((a, b) => b.relevanceScore - a.relevanceScore)
            .slice(0, 10);
    }

    /**
     * Build full context for LLM including conversation history and relevant memories
     */
    async buildContext(friendId, userMessage) {
        // Get conversation context
        const convContext = await this.getConversationContext(friendId);
        
        // Get relevant short-term memories
        const relevantMemories = await this.getRelevantMemories(friendId, userMessage);
        
        // Format memories as context
        const memoriesText = relevantMemories.length > 0
            ? 'User Information:\n' + relevantMemories
                .map(m => `- ${m.memory_key}: ${m.memory_content}`)
                .join('\n')
            : '';

        return {
            conversationContext: convContext,
            memoriesContext: memoriesText,
            relevantMemories
        };
    }
}

module.exports = ConversationMemoryService;
