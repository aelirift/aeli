/**
 * Text Cleaning Service
 * Cleans text for display and TTS by removing:
 * - Thinking content (<thinking>, <think> tags and their content)
 * - Action descriptions (*shrugs*, *nods*, etc.) - REMOVED from TTS only
 * - Parenthetical actions ((grinning), (laughs), etc.) - REMOVED from TTS only
 * - Emojis - REMOVED from TTS only
 * - Any non-spoken content
 *
 * IMPORTANT: Actions and emojis are kept for DISPLAY but removed for TTS
 * so they appear on screen but aren't sounded out.
 */

class TextCleaningService {
    constructor() {
        // Patterns for action descriptions with asterisks
        // Matches: *action*, **action**, * action *, etc.
        this.actionPattern = /\*{1,2}[^*]+\*{1,2}/g;

        // Patterns for parenthetical actions
        // Matches: (grinning), (laughs), (smiles), etc.
        this.parentheticalPattern = /\([^)]*\)/g;

        // Patterns for thinking content - enhanced to handle attributes and variations
        // Matches: <thinking>...</thinking>, <thinking attr="...">...</thinking>, <think>...</think>, <thnk>...</thnk>
        this.thinkingPattern = /<thinking[^>]*>[\s\S]*?<\/thinking>/gi;
        this.thinkPattern = /<think>[^>]*>[\s\S]*?<\/think>/gi;
        this.thnkPattern = /<thnk[^>]*>[\s\S]*?<\/thnk>/gi;

        // Patterns for plain text thinking phrases that LLMs output
        // These phrases indicate the model is "thinking out loud" and should be removed
        this.thinkingPhrases = [
            // "I think..." - very common
            { pattern: /I think[,.]?\s*/gi, type: 'prefix' },
            // "I should..." - planning
            { pattern: /I should[,.]?\s*/gi, type: 'prefix' },
            // "Let me think..." - consideration
            { pattern: /Let me think[,.]?\s*/gi, type: 'prefix' },
            // "Let me consider..." - consideration
            { pattern: /Let me consider[,.]?\s*/gi, type: 'prefix' },
            // "I need to..." - planning
            { pattern: /I need to[,.]?\s*/gi, type: 'prefix' },
            // "I wonder if..." - wondering
            { pattern: /I wonder if[,.]?\s*/gi, type: 'prefix' },
            // "Hmm..." or "Hmm:" - thinking pause
            { pattern: /Hmm+[,:]?\s*/gi, type: 'standalone' },
            // "Well, I..." - hedging
            { pattern: /Well, I[,.]?\s*/gi, type: 'prefix' },
            // "Actually, I..." - correction/thinking
            { pattern: /Actually, I[,.]?\s*/gi, type: 'prefix' },
            // "Let me check..." - verification
            { pattern: /Let me check[,.]?\s*/gi, type: 'prefix' },
            // "I guess..." - uncertainty
            { pattern: /I guess[,.]?\s*/gi, type: 'prefix' },
            // "I suppose..." - assumption
            { pattern: /I suppose[,.]?\s*/gi, type: 'prefix' },
        ];

        // Additional action keywords that might appear without asterisks
        // These are standalone action descriptions that might not be caught
        this.actionKeywords = [
            /^\s*\*[^*]+\*\s*$/gm,  // Lines that are only asterisk actions
            /^\s*\([^)]+\)\s*$/gm,  // Lines that are only parenthetical actions
        ];

        // Emoji pattern - matches most Unicode emojis
        this.emojiPattern = /[\u{1F600}-\u{1F64F}]|[\u{1F300}-\u{1F5FF}]|[\u{1F680}-\u{1F6FF}]|[\u{1F1E0}-\u{1F1FF}]|[\u{2600}-\u{26FF}]|[\u{2700}-\u{27BF}]|[\u{1F900}-\u{1F9FF}]|[\u{1F018}-\u{1F270}]|[\u{238C}]|[\u{2B06}-\u{2B07}]|[\u{2B05}]|[\u{2B95}]|[\u{303D}]|[\u{3297}]|[\u{3299}]|[\u{1F004}]|[\u{1F0CF}]|[\u{1F170}-\u{1F251}]|[\u{200D}]|[\u{20E3}]|[\u{FE0F}]|[\u{1F3FB}-\u{1F3FF}]|[\u{E0020}-\u{E007F}]/gu;
    }

    /**
     * Clean text for DISPLAY
     * Removes thinking content but KEEPS actions and emojis for visual display
     * @param {string} text - Raw text
     * @returns {string} - Clean text with actions/emojis visible (for display)
     */
    cleanText(text) {
        if (!text || typeof text !== 'string') {
            return '';
        }

        let cleaned = text;

        // Step 1: Remove thinking content completely
        cleaned = this.removeThinking(cleaned);

        // Step 2: Clean up formatting (but keep actions and emojis for display)
        cleaned = this.cleanupFormatting(cleaned);

        return cleaned;
    }

    /**
     * Remove thinking content from text
     * @param {string} text - Text that may contain thinking
     * @returns {string} - Text without thinking content
     */
    removeThinking(text) {
        if (!text) return '';

        let cleaned = text;

        // Remove <thinking>...</thinking> blocks
        cleaned = cleaned.replace(this.thinkingPattern, '');

        // Remove <think>...</think> blocks
        cleaned = cleaned.replace(this.thinkPattern, '');

        // Remove <thnk>...</thnk> blocks
        cleaned = cleaned.replace(this.thnkPattern, '');

        // Remove reasoning content markers (common in LLM outputs)
        cleaned = cleaned.replace(/\[reasoning\][\s\S]*?\[\/reasoning\]/gi, '');
        cleaned = cleaned.replace(/<reasoning[^>]*>[\s\S]*?<\/reasoning>/gi, '');

        // Additional fallback patterns for thinking tags with attributes
        cleaned = cleaned.replace(/<thinking[^>]*>[\s\S]*?<\/thinking>/gi, '');
        cleaned = cleaned.replace(/<thought[^>]*>[\s\S]*?<\/thought>/gi, '');
        
        // Remove self-closing thinking tags
        cleaned = cleaned.replace(/<thinking[^>]*\/>/gi, '');
        
        // Remove "Output:" prefix that sometimes appears after thinking blocks
        cleaned = cleaned.replace(/^Output:\s*/gim, '');

        // Remove "thinking..." phrases that the LLM outputs as plain text
        // Matches: "thinking...", "thinking:", "thinking -" followed by content
        // This pattern removes "thinking..." and the following sentence
        cleaned = cleaned.replace(/\bthinking\b[.]{2,}[^.!?]*[.!?]/gi, '');
        cleaned = cleaned.replace(/\bthinking[:\-]\s*[^.!?]*[.!?]/gi, '');
        
        // Also remove standalone "thinking..." patterns
        cleaned = cleaned.replace(/\bthinking[.]{2,}\s*/gi, '');

        // Remove plain text thinking phrases like "I think...", "Let me think...", etc.
        cleaned = this.removeThinkingPhrases(cleaned);

        return cleaned;
    }

    /**
     * Remove plain text thinking phrases that indicate the LLM is thinking out loud
     * Patterns like "I think...", "Let me think...", "Hmm...", etc.
     * @param {string} text - Text that may contain thinking phrases
     * @returns {string} - Text without thinking phrases
     */
    removeThinkingPhrases(text) {
        if (!text) return '';

        let cleaned = text;

        // Apply each thinking phrase pattern
        for (const { pattern } of this.thinkingPhrases) {
            cleaned = cleaned.replace(pattern, '');
        }

        // Also remove lines that are ONLY thinking phrases (now empty after removal)
        // This catches cases where the thinking phrase was the entire line
        cleaned = cleaned.replace(/^\s*$/gm, '');

        return cleaned;
    }

    /**
     * Remove action descriptions from text
     * @param {string} text - Text that may contain actions
     * @returns {string} - Text without action descriptions
     */
    removeActions(text) {
        if (!text) return '';

        let cleaned = text;

        // Remove asterisk actions: *shrugs*, *nods*, etc.
        cleaned = cleaned.replace(this.actionPattern, '');

        // Remove parenthetical actions: (grinning), (laughs), etc.
        cleaned = cleaned.replace(this.parentheticalPattern, '');

        // Remove em-dash action descriptions
        // Matches: — Smiles and support —, — Waves hello —, etc.
        cleaned = cleaned.replace(/—[^—]+—/g, '');

        // Remove lines starting with em-dash (action lines)
        // Matches lines that start with — followed by any text
        cleaned = cleaned.replace(/^\s*—.+$/gm, '');

        // Remove lines that are only actions
        this.actionKeywords.forEach(pattern => {
            cleaned = cleaned.replace(pattern, '');
        });

        return cleaned;
    }

    /**
     * Clean up formatting after removing content
     * @param {string} text - Text to clean up
     * @returns {string} - Cleaned text
     */
    cleanupFormatting(text) {
        if (!text) return '';

        let cleaned = text;

        // Replace multiple spaces/tabs with single space first
        cleaned = cleaned.replace(/[ \t]+/g, ' ');

        // Remove extra line breaks (more than 2 consecutive)
        cleaned = cleaned.replace(/\n{3,}/g, '\n\n');

        // Fix spacing: remove spaces before punctuation, ensure space after punctuation
        // But don't add space after ellipsis
        cleaned = cleaned.replace(/\s+([.,;:!?])/g, '$1');
        cleaned = cleaned.replace(/([.,;])(?!\.) ([^\s])/g, '$1 $2');
        
        // Trim whitespace from each line
        cleaned = cleaned.split('\n')
            .map(line => line.trim())
            .filter(line => line.length > 0)
            .join('\n');

        // Final trim
        cleaned = cleaned.trim();

        return cleaned;
    }

    /**
     * Clean text specifically for TTS
     * Removes actions, emojis, thinking content, and markdown
     * Actions and emojis are VISIBLE in display but NOT sounded out in TTS
     * @param {string} text - Text to clean for TTS
     * @returns {string} - Text optimized for speech (no actions/emojis)
     */
    cleanForTTS(text) {
        if (!text || typeof text !== 'string') {
            return '';
        }

        let cleaned = text;

        // Step 1: Remove thinking content (never spoken)
        cleaned = this.removeThinking(cleaned);

        // Step 2: Remove action descriptions (visible but not spoken)
        // This includes *actions*, (actions), em-dash actions
        cleaned = this.removeActions(cleaned);

        // Step 3: Remove emojis (visible but not spoken)
        cleaned = this.removeEmojis(cleaned);

        // Step 4: Remove markdown that's not speech-friendly
        cleaned = cleaned.replace(/```[\s\S]*?```/g, ' '); // Code blocks
        cleaned = cleaned.replace(/`([^`]+)`/g, '$1'); // Inline code
        cleaned = cleaned.replace(/#+ /g, ''); // Headers
        cleaned = cleaned.replace(/\*\*([^*]+)\*\*/g, '$1'); // Bold
        cleaned = cleaned.replace(/\*([^*]+)\*/g, '$1'); // Italic
        cleaned = cleaned.replace(/~~([^~]+)~~/g, '$1'); // Strikethrough
        cleaned = cleaned.replace(/!\[([^\]]*)\]\(([^)]+)\)/g, ''); // Images
        cleaned = cleaned.replace(/\[([^\]]+)\]\(([^)]+)\)/g, '$1'); // Links - keep text
        cleaned = cleaned.replace(/https?:\/\/\S+/g, ' link '); // URLs

        // Step 5: Clean up formatting
        cleaned = this.cleanupFormatting(cleaned);

        return cleaned;
    }

    /**
     * Remove emojis from text
     * Emojis should be visible in display but not spoken in TTS
     * @param {string} text - Text that may contain emojis
     * @returns {string} - Text without emojis
     */
    removeEmojis(text) {
        if (!text) return '';

        let cleaned = text;

        // Remove Unicode emojis using the comprehensive pattern
        cleaned = cleaned.replace(this.emojiPattern, '');

        // Remove common emoji shortcodes
        cleaned = cleaned.replace(/:\w+:/g, '');

        return cleaned;
    }

    /**
     * Check if text contains thinking content
     * @param {string} text - Text to check
     * @returns {boolean} - True if text contains thinking
     */
    hasThinking(text) {
        if (!text) return false;
        return this.thinkingPattern.test(text) ||
               this.thinkPattern.test(text) ||
               this.thnkPattern.test(text) ||
               /\[reasoning\]/i.test(text);
    }

    /**
     * Check if text contains action descriptions
     * @param {string} text - Text to check
     * @returns {boolean} - True if text contains actions
     */
    hasActions(text) {
        if (!text) return false;
        return this.actionPattern.test(text) ||
               this.parentheticalPattern.test(text) ||
               /—[^—]+—/.test(text) ||
               /^\s*—.+$/m.test(text);
    }

    /**
     * Check if text contains emojis
     * @param {string} text - Text to check
     * @returns {boolean} - True if text contains emojis
     */
    hasEmojis(text) {
        if (!text) return false;
        return this.emojiPattern.test(text) ||
               /:\w+:/.test(text);
    }
}

// Create singleton instance
const textCleaningService = new TextCleaningService();

module.exports = textCleaningService;