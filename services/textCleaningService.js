/**
 * Text Cleaning Service
 * Cleans text for display and TTS by removing:
 * - Thinking content (<thinking>, <think> tags and their content)
 * - Action descriptions (*shrugs*, *nods*, etc.)
 * - Parenthetical actions ((grinning), (laughs), etc.)
 * - Any non-spoken content
 */

class TextCleaningService {
    constructor() {
        // Patterns for action descriptions with asterisks
        // Matches: *action*, **action**, * action *, etc.
        this.actionPattern = /\*{1,2}[^*]+\*{1,2}/g;

        // Patterns for parenthetical actions
        // Matches: (grinning), (laughs), (smiles), etc.
        this.parentheticalPattern = /\([^)]*\)/g;

        // Patterns for thinking content
        // Matches: <thinking>...</thinking>, <think>...</think>, <thnk>...</thnk>
        this.thinkingPattern = /<thinking>[\s\S]*?<\/thinking>/gi;
        this.thinkPattern = /<think>[\s\S]*?<\/think>/gi;
        this.thnkPattern = /<thnk>[\s\S]*?<\/thnk>/gi;

        // Additional action keywords that might appear without asterisks
        // These are standalone action descriptions that might not be caught
        this.actionKeywords = [
            /^\s*\*[^*]+\*\s*$/gm,  // Lines that are only asterisk actions
            /^\s*\([^)]+\)\s*$/gm,  // Lines that are only parenthetical actions
        ];
    }

    /**
     * Clean text for display and TTS
     * Removes all thinking content and action descriptions
     * @param {string} text - Raw text
     * @returns {string} - Clean text with only spoken words
     */
    cleanText(text) {
        if (!text || typeof text !== 'string') {
            return '';
        }

        let cleaned = text;

        // Step 1: Remove thinking content completely
        cleaned = this.removeThinking(cleaned);

        // Step 2: Remove action descriptions
        cleaned = this.removeActions(cleaned);

        // Step 3: Clean up formatting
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
        cleaned = cleaned.replace(/<reasoning>[\s\S]*?<\/reasoning>/gi, '');

        // Remove "thinking..." phrases that the LLM outputs as plain text
        // Matches: "thinking...", "thinking:", "thinking -" followed by content
        // This pattern removes "thinking..." and the following sentence
        cleaned = cleaned.replace(/\bthinking\b[.]{2,}[^.!?]*[.!?]/gi, '');
        cleaned = cleaned.replace(/\bthinking[:\-]\s*[^.!?]*[.!?]/gi, '');
        
        // Also remove standalone "thinking..." patterns
        cleaned = cleaned.replace(/\bthinking[.]{2,}\s*/gi, '');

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
     * Additional processing to make text more speech-friendly
     * @param {string} text - Text to clean for TTS
     * @returns {string} - Text optimized for speech
     */
    cleanForTTS(text) {
        let cleaned = this.cleanText(text);

        // Remove markdown that's not speech-friendly
        cleaned = cleaned.replace(/```[\s\S]*?```/g, ' '); // Code blocks
        cleaned = cleaned.replace(/`([^`]+)`/g, '$1'); // Inline code
        cleaned = cleaned.replace(/#+ /g, ''); // Headers
        cleaned = cleaned.replace(/\*\*([^*]+)\*\*/g, '$1'); // Bold
        cleaned = cleaned.replace(/\*([^*]+)\*/g, '$1'); // Italic
        cleaned = cleaned.replace(/~~([^~]+)~~/g, '$1'); // Strikethrough
        cleaned = cleaned.replace(/!\[([^\]]*)\]\(([^)]+)\)/g, ''); // Images
        cleaned = cleaned.replace(/\[([^\]]+)\]\(([^)]+)\)/g, '$1'); // Links - keep text
        cleaned = cleaned.replace(/https?:\/\/\S+/g, ' link '); // URLs

        // Clean up again after markdown removal
        cleaned = this.cleanupFormatting(cleaned);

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
}

// Create singleton instance
const textCleaningService = new TextCleaningService();

module.exports = textCleaningService;