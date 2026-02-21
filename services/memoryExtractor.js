/**
 * Memory Extraction Module
 * 
 * Uses LLM to extract key information from conversations
 * and store it in a structured format for future retrieval.
 */

const MemoryService = require('./memoryService');

class MemoryExtractor {
    constructor(db) {
        this.memoryService = new MemoryService(db);
    }

    /**
     * Extraction prompt template for the LLM
     */
    static EXTRACTION_PROMPT = `You are a memory extraction assistant. Your task is to analyze the conversation and extract key information that should be remembered for future interactions.

Analyze this conversation:
User: {userMessage}
Friend: {friendResponse}

Extract any significant information that the friend should remember about the user, such as:
1. Personal facts (name, birthday, location, occupation, family members, contact info)
2. Preferences (likes, dislikes, favorites, hobbies, interests, food, music, movies)
3. Emotional states or important feelings expressed
4. Significant events mentioned (upcoming plans, past experiences, achievements)
5. Goals, dreams, or aspirations mentioned
6. Relationships and social connections
7. Health and wellness information
8. Any other information that would help the friend be more caring and personal

IMPORTANT - CONTRADICTION HANDLING:
When extracting information, compare with any previously stored values for the same key. If the new information CONTRADICTS a previous value (e.g., user previously said "I'm Bob" but now says "I'm John"), you must decide how to handle it:

Option 1 - OBVIOUS CORRECTION: If the user is clearly correcting themselves or providing new accurate information (e.g., "Sorry, I meant John" or "Actually, my name is John"), mark as a correction with high confidence (0.9-1.0).

Option 2 - UNCLEAR/CONFLICTING: If there's a genuine contradiction but it's unclear which is correct, set confidence to 0.5-0.7 and include "contradicts_previous: true" in the output.

Option 3 - KEEP BOTH (VERSIONING): For important facts that might change over time (like preferences), you may create a new version by appending _v2, _v3 to the key (e.g., "preference_favorite_color_v2 = blue" when the previous was "preference_favorite_color = red").

Format your response as a JSON array. Include confidence scores (0.0-1.0) for each extraction:
[
  {
    "key": "category_specific_name",
    "value": "extracted_value",
    "type": "factual|emotional|preference|goal|relationship|health|hobby",
    "confidence": 0.0-1.0,
    "context": "brief context from conversation",
    "attributes": {
      "importance": "1-100 scale",
      "version": "version number if versioning",
      "source": "how this was learned (e.g., user_intro, casual_conversation)",
      "contradicts_previous": "true if this contradicts earlier info",
      "is_correction": "true if this corrects previous information",
      "emotional_significance": "high/medium/low for emotionally meaningful info",
      "last_verified": "date or conversation reference when this was last confirmed"
    }
  }
]

ATTRIBUTES GUIDE - Add relevant attributes to help manage memories:
- importance: 1-100 (how important is this memory, 100 = critical)
- version: For versioned memories (v1, v2, etc.)
- source: How this was learned (user_intro, casual_conversation, explicit_tell, observed_behavior)
- contradicts_previous: true if this contradicts earlier stored information
- is_correction: true if user explicitly corrected previous information
- emotional_significance: high/medium/low for emotionally meaningful memories
- context_hint: brief note about when/why this matters
- expires_at: optional expiration date for time-sensitive info

Only include items with confidence >= 0.7. If no significant information should be remembered, return an empty array [].

Guidelines for memory keys:
- Use category_prefix for all keys (lowercase with underscores)
- GENERIC TAGS (category-based):
  - personal_name (for names)
  - personal_birthday, personal_age, personal_location, personal_occupation
  - preference_favorite_color, preference_favorite_food, preference_hobby, preference_music, preference_movie
  - relationship_family_member, relationship_friend, relationship_partner
  - emotional_state (for feelings/moods)
  - goal_aspiration, goal_plan
  - health_info, health_condition
  - hobby_activity, hobby_sport
- SPECIFIC TAGS (detailed, unique):
  - Include specific details in the key (e.g., "preference_favorite_food_sushi", "personal_name_bob")
  - Example: "my name is bob" -> key: "personal_name", value: "Bob"
  - Example: "i love sushi" -> key: "preference_favorite_food_sushi", value: "sushi"
- VERSIONING: When the user provides conflicting information for an existing key and it's a genuine correction, use versioning:
  - Example: personal_name was "Bob", now says "John" -> key: "personal_name_v2", value: "John"
- Keys should be lowercase with underscores
- Values should be concise but complete
- Type should reflect the category of information`;

    /**
     * Extract memories from a conversation turn
     * @param {object} conversation - Conversation object with userMessage and friendResponse
     * @param {object} connection - LLM connection details
     * @returns {Promise<array>} - Array of extracted memories
     */
    async extractMemories(conversation, connection) {
        const { userMessage, friendResponse } = conversation;
        
        if (!userMessage || !friendResponse) {
            return [];
        }

        try {
            // Build the extraction prompt
            const prompt = MemoryExtractor.EXTRACTION_PROMPT
                .replace('{userMessage}', userMessage)
                .replace('{friendResponse}', friendResponse);

            // Prepare LLM request
            const requestBody = {
                model: connection.model,
                messages: [
                    { role: 'system', content: 'You are a precise memory extraction assistant. Return only valid JSON.' },
                    { role: 'user', content: prompt }
                ],
                // Note: Some models like kimi-k2.5 only support temperature=1
                // temperature: 0.3,
                max_tokens: 1000,
                stream: false
            };

            // Ensure URL has the chat completions endpoint
            let apiUrl = connection.url;
            if (!apiUrl.includes('/chat/completions')) {
                apiUrl = apiUrl.replace(/\/$/, '');
                apiUrl = `${apiUrl}/chat/completions`;
            }

            // Call LLM for extraction
            const response = await fetch(apiUrl, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${connection.apiKey}`
                },
                body: JSON.stringify(requestBody)
            });

            if (!response.ok) {
                const errorText = await response.text();
                console.error('Memory extraction API error:', response.status, errorText);
                return [];
            }

            const data = await response.json();
            
            // Extract response text
            let responseText = '';
            if (data.choices && data.choices[0]) {
                responseText = data.choices[0].message?.content || data.choices[0].text || '';
            } else if (data.content) {
                responseText = data.content[0]?.text || data.content;
            }

            // Parse JSON response
            const memories = this.parseExtractionResponse(responseText);
            
            // Filter by confidence threshold - lower to 0.5 since we trust the LLM
            return memories.filter(mem => mem.confidence >= 0.5);

        } catch (error) {
            console.error('Error extracting memories:', error);
            return [];
        }
    }

    /**
     * Parse the LLM extraction response
     * @param {string} responseText - Raw LLM response
     * @returns {array} - Parsed memories array
     */
    parseExtractionResponse(responseText) {
        if (!responseText) return [];

        try {
            // Try to find JSON array in the response
            const jsonMatch = responseText.match(/\[[\s\S]*\]/);
            if (!jsonMatch) {
                return [];
            }

            const memories = JSON.parse(jsonMatch[0]);
            
            // Validate and normalize memories - now including attributes
            return memories
                .filter(mem => mem && mem.key && mem.value)
                .map(mem => ({
                    key: this.sanitizeKey(mem.key),
                    value: String(mem.value).trim(),
                    type: this.validateType(mem.type),
                    confidence: Math.min(Math.max(parseFloat(mem.confidence) || 0.8, 0), 1),
                    context: mem.context || null,
                    contradictsPrevious: mem.contradicts_previous === true ||
                                         (mem.attributes && mem.attributes.contradicts_previous === true),
                    isCorrection: mem.is_correction === true ||
                                  (mem.attributes && mem.attributes.is_correction === true),
                    // Extract all flexible attributes from the LLM response
                    attributes: this.extractAttributes(mem.attributes)
                }));

        } catch (error) {
            console.error('Error parsing extraction response:', error);
            return [];
        }
    }

    /**
     * Sanitize memory key to ensure consistency
     * @param {string} key - Raw key
     * @returns {string} - Sanitized key
     */
    sanitizeKey(key) {
        if (!key) return 'unknown';
        
        return String(key)
            .toLowerCase()
            .trim()
            .replace(/[^a-z0-9_]/g, '_')  // Replace special chars with underscore
            .replace(/_+/g, '_')          // Collapse multiple underscores
            .replace(/^_|_$/g, '');       // Remove leading/trailing underscores
    }

    /**
     * Validate memory type
     * @param {string} type - Raw type
     * @returns {string} - Valid type
     */
    validateType(type) {
        const validTypes = ['factual', 'emotional', 'preference', 'goal', 'relationship', 'health', 'hobby'];
        return validTypes.includes(type?.toLowerCase()) ? type.toLowerCase() : 'factual';
    }

    /**
     * Extract and normalize attributes from LLM response
     * @param {object} attrs - Raw attributes from LLM
     * @returns {object} - Normalized attributes
     */
    extractAttributes(attrs) {
        if (!attrs || typeof attrs !== 'object') {
            return {};
        }

        // Normalize attribute keys to snake_case for consistency
        const normalized = {};
        
        for (const [key, value] of Object.entries(attrs)) {
            const normalizedKey = key.toLowerCase().replace(/-/g, '_');
            
            // Convert value to string for storage
            if (value !== undefined && value !== null) {
                normalized[normalizedKey] = String(value);
            }
        }

        return normalized;
    }

    /**
     * Process and store extracted memories
     * @param {number} friendId - The friend ID
     * @param {array} extractedMemories - Array of extracted memory objects
     * @param {string} sourceContext - Original conversation context
     * @returns {Promise<array>} - Array of stored memories
     */
    async processAndStoreMemories(friendId, extractedMemories, sourceContext = null) {
        const storedMemories = [];

        for (const memory of extractedMemories) {
            try {
                // First, store the memory using the existing method
                const result = await this.memoryService.storeMemory(
                    friendId,
                    memory.key,
                    memory.value,
                    memory.type,
                    memory.confidence,
                    sourceContext || memory.context,
                    {
                        contradictsPrevious: memory.contradictsPrevious || false,
                        isCorrection: memory.isCorrection || false
                    }
                );

                // Now store any flexible attributes if they exist
                if (memory.attributes && Object.keys(memory.attributes).length > 0) {
                    try {
                        await this.memoryService.updateMemoryAttributes(result.id, memory.attributes);
                        result.attributes = memory.attributes;
                    } catch (attrErr) {
                        console.error(`Error storing attributes for memory ${memory.key}:`, attrErr);
                    }
                }
                
                storedMemories.push(result);
                
                if (result.isVersion) {
                    console.log(`Created versioned memory: ${result.memoryKey} = ${memory.value} (previous: ${result.previousKey})`);
                } else if (result.updated) {
                    console.log(`Updated memory: ${memory.key} = ${memory.value}`);
                } else if (result.unchanged) {
                    console.log(`Memory unchanged: ${memory.key} = ${memory.value}`);
                } else {
                    console.log(`Stored new memory: ${memory.key} = ${memory.value}`);
                }
            } catch (error) {
                console.error(`Error storing memory ${memory.key}:`, error);
            }
        }

        return storedMemories;
    }

    /**
     * Check if a message warrants memory extraction
     * @param {string} userMessage - User's message
     * @param {string} friendResponse - Friend's response
     * @returns {boolean} - Whether extraction should be attempted
     */
    shouldExtractMemory(userMessage, friendResponse) {
        // Always let the LLM decide what's important - don't use keywords as a gate
        // This allows the LLM to catch nuanced important information that keywords would miss
        if (!userMessage || !friendResponse) return false;
        
        // Only skip extremely short messages (likely just greetings)
        if (userMessage.length < 3) return false;
        
        // Always attempt extraction - let the LLM decide if there's anything worth remembering
        // The LLM will return an empty array if nothing important is found
        return true;
    }

    /**
     * Extract and store memories in one operation
     * @param {number} friendId - The friend ID
     * @param {object} conversation - Conversation details
     * @param {object} connection - LLM connection
     * @returns {Promise<array>} - Stored memories
     */
    async extractAndStore(friendId, conversation, connection) {
        console.log(`[MEMORY EXTRACTOR] Starting extraction for friend ${friendId}`);
        
        // First check if extraction is warranted
        const shouldExtract = this.shouldExtractMemory(conversation.userMessage, conversation.friendResponse);
        console.log(`[MEMORY EXTRACTOR] shouldExtractMemory result: ${shouldExtract}`);
        
        if (!shouldExtract) {
            console.log(`[MEMORY EXTRACTOR] Skipping extraction - shouldExtractMemory returned false`);
            return [];
        }

        console.log(`[MEMORY EXTRACTOR] Calling LLM to extract memories...`);
        
        // Extract memories
        const extracted = await this.extractMemories(conversation, connection);
        console.log(`[MEMORY EXTRACTOR] LLM returned ${extracted.length} memories:`, JSON.stringify(extracted));
        
        if (extracted.length === 0) {
            console.log(`[MEMORY EXTRACTOR] No memories extracted by LLM`);
            return [];
        }

        // Build source context
        const sourceContext = `User: ${conversation.userMessage}\nFriend: ${conversation.friendResponse}`;

        // Store memories
        console.log(`[MEMORY EXTRACTOR] Storing ${extracted.length} memories to database...`);
        const stored = await this.processAndStoreMemories(friendId, extracted, sourceContext);
        console.log(`[MEMORY EXTRACTOR] Stored ${stored.length} memories successfully`);
        
        return stored;
    }

    /**
     * Batch extract memories from multiple conversation turns
     * @param {number} friendId - The friend ID
     * @param {array} conversations - Array of conversation objects
     * @param {object} connection - LLM connection
     * @returns {Promise<array>} - All stored memories
     */
    async batchExtract(friendId, conversations, connection) {
        const allMemories = [];

        for (const conversation of conversations) {
            const memories = await this.extractAndStore(friendId, conversation, connection);
            allMemories.push(...memories);
        }

        return allMemories;
    }
}

module.exports = MemoryExtractor;