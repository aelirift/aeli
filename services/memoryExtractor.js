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
1. Personal facts (birthday, location, occupation, family members)
2. Preferences (likes, dislikes, favorites, hobbies, interests)
3. Emotional states or important feelings expressed
4. Significant events mentioned (upcoming plans, past experiences)
5. Goals, dreams, or aspirations mentioned
6. Any other information that would help the friend be more caring and personal

Format your response as a JSON array. Include confidence scores (0.0-1.0) for each extraction:
[
  {
    "key": "category_specific_name",
    "value": "extracted_value",
    "type": "factual|emotional|preference|goal",
    "confidence": 0.0-1.0,
    "context": "brief context from conversation"
  }
]

Only include items with confidence >= 0.7. If no significant information should be remembered, return an empty array [].

Guidelines:
- Keys should be lowercase with underscores (e.g., "personal_birthday", "preference_favorite_color")
- Values should be concise but complete
- Factual = objective facts, Emotional = feelings/moods, Preference = likes/dislikes, Goal = objectives/aspirations
- Be specific - "birthday: January 1, 2001" not "birthday: sometime in January"
- Confidence reflects how certain you are about the extraction`;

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
            
            // Filter by confidence threshold
            return memories.filter(mem => mem.confidence >= 0.7);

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
            
            // Validate and normalize memories
            return memories
                .filter(mem => mem && mem.key && mem.value)
                .map(mem => ({
                    key: this.sanitizeKey(mem.key),
                    value: String(mem.value).trim(),
                    type: this.validateType(mem.type),
                    confidence: Math.min(Math.max(parseFloat(mem.confidence) || 0.8, 0), 1),
                    context: mem.context || null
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
        const validTypes = ['factual', 'emotional', 'preference', 'goal'];
        return validTypes.includes(type?.toLowerCase()) ? type.toLowerCase() : 'factual';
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
                const result = await this.memoryService.storeMemory(
                    friendId,
                    memory.key,
                    memory.value,
                    memory.type,
                    memory.confidence,
                    sourceContext || memory.context
                );
                
                storedMemories.push(result);
                
                if (result.updated) {
                    console.log(`Updated memory: ${memory.key} = ${memory.value}`);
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
        if (!userMessage || !friendResponse) return false;

        // Skip very short messages
        if (userMessage.length < 10) return false;

        // Keywords that suggest personal information might be shared
        const personalKeywords = [
            'birthday', 'born', 'age', 'old', 'turning',
            'like', 'love', 'hate', 'favorite', 'prefer',
            'family', 'mom', 'dad', 'brother', 'sister', 'parent',
            'work', 'job', 'career', 'study', 'school',
            'live', 'from', 'hometown', 'city',
            'feel', 'feeling', 'mood', 'happy', 'sad', 'excited', 'worried',
            'plan', 'goal', 'dream', 'want to', 'hope to',
            'remember', 'don\'t forget'
        ];

        const messageLower = userMessage.toLowerCase();
        const responseLower = friendResponse.toLowerCase();

        // Check if any personal keywords are present
        const hasPersonalKeyword = personalKeywords.some(kw => 
            messageLower.includes(kw) || responseLower.includes(kw)
        );

        // Check for self-references (I, my, me)
        const hasSelfReference = /\b(i am|i'm|i have|i\'ve|i feel|my |me to|i like|i love|i hate)\b/i.test(userMessage);

        return hasPersonalKeyword && hasSelfReference;
    }

    /**
     * Extract and store memories in one operation
     * @param {number} friendId - The friend ID
     * @param {object} conversation - Conversation details
     * @param {object} connection - LLM connection
     * @returns {Promise<array>} - Stored memories
     */
    async extractAndStore(friendId, conversation, connection) {
        // First check if extraction is warranted
        if (!this.shouldExtractMemory(conversation.userMessage, conversation.friendResponse)) {
            return [];
        }

        // Extract memories
        const extracted = await this.extractMemories(conversation, connection);
        
        if (extracted.length === 0) {
            return [];
        }

        // Build source context
        const sourceContext = `User: ${conversation.userMessage}\nFriend: ${conversation.friendResponse}`;

        // Store memories
        return await this.processAndStoreMemories(friendId, extracted, sourceContext);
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