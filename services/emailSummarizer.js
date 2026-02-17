/**
 * Email Summarizer Service Module
 * 
 * Uses LLM to summarize email content for the Aeli.AI
 * email integration feature.
 */

class EmailSummarizer {
    constructor(db) {
        this.db = db;
    }

    /**
     * Summarize an email using the LLM associated with the friend
     */
    async summarizeEmail(friendId, emailDetails) {
        // Get friend's LLM connection
        const friend = await this.getFriendWithLLM(friendId);
        
        if (!friend || !friend.llm_connection_id) {
            // Fall back to basic summary if no LLM connection
            return this.basicSummary(emailDetails);
        }

        // Get LLM connection details
        const connection = await this.getLLMConnection(friend.llm_connection_id);
        
        if (!connection) {
            return this.basicSummary(emailDetails);
        }

        // Build prompt for summarization
        const prompt = this.buildSummaryPrompt(emailDetails);

        try {
            // Call LLM API
            const summary = await this.callLLM(connection, prompt);
            return summary;
        } catch (error) {
            console.error('Error calling LLM for summarization:', error.message);
            // Fall back to basic summary on error
            return this.basicSummary(emailDetails);
        }
    }

    /**
     * Build the summarization prompt
     */
    buildSummaryPrompt(emailDetails) {
        return `You are an AI assistant helping a user manage their emails. 

Please summarize the following email in 1-2 sentences, focusing on the key information or action required:

FROM: ${emailDetails.sender}
SUBJECT: ${emailDetails.subject}

EMAIL BODY:
${emailDetails.body || emailDetails.snippet}

Provide a brief, clear summary that captures:
1. Who sent it (by name/company if known)
2. What it's about
3. If any action is needed

Summary:`;
    }

    /**
     * Generate a basic summary without LLM
     */
    basicSummary(emailDetails) {
        const sender = this.extractNameFromEmail(emailDetails.sender);
        const subject = emailDetails.subject;
        
        // Extract first sentence of body or use snippet
        const body = emailDetails.body || emailDetails.snippet || '';
        const firstPart = body.substring(0, 200);
        
        return `Email from ${sender} about "${subject}". ${firstPart}`;
    }

    /**
     * Extract name from "Name <email>" format
     */
    extractNameFromEmail(fromHeader) {
        const match = fromHeader.match(/^([^<]+)</);
        if (match) {
            return match[1].trim();
        }
        // Try extracting from email domain
        const emailMatch = fromHeader.match(/@([a-zA-Z0-9.-]+)/);
        if (emailMatch) {
            return emailMatch[1].split('.')[0];
        }
        return fromHeader;
    }

    /**
     * Get friend with LLM connection
     */
    getFriendWithLLM(friendId) {
        return new Promise((resolve, reject) => {
            this.db.get(
                'SELECT * FROM friends WHERE id = ?',
                [friendId],
                (err, row) => {
                    if (err) reject(err);
                    else resolve(row);
                }
            );
        });
    }

    /**
     * Get LLM connection details
     */
    getLLMConnection(connectionId) {
        return new Promise((resolve, reject) => {
            this.db.get(
                'SELECT * FROM connections WHERE id = ?',
                [connectionId],
                (err, row) => {
                    if (err) reject(err);
                    else resolve(row);
                }
            );
        });
    }

    /**
     * Call LLM API
     */
    async callLLM(connection, prompt) {
        const { model, url, apiKey } = connection;
        
        let endpoint = url;
        
        // Build request based on model type
        let requestBody = {};
        let headers = {
            'Content-Type': 'application/json'
        };

        if (apiKey) {
            headers['Authorization'] = `Bearer ${apiKey}`;
        }

        // Handle different LLM providers
        if (model.includes('gpt') || model.includes('o1') || model.includes('o3')) {
            // OpenAI format
            endpoint = `${url}/chat/completions`;
            requestBody = {
                model: model,
                messages: [
                    { role: 'user', content: prompt }
                ],
                max_tokens: 300
            };
        } else if (model.includes('claude')) {
            // Anthropic format
            endpoint = `${url}/v1/messages`;
            requestBody = {
                model: model,
                max_tokens: 300,
                messages: [
                    { role: 'user', content: prompt }
                ]
            };
        } else if (model.includes('gemini')) {
            // Google Gemini format
            endpoint = `${url}/v1beta/models/${model}:generateContent`;
            requestBody = {
                contents: [
                    { parts: [{ text: prompt }] }
                ],
                generationConfig: {
                    maxOutputTokens: 300
                }
            };
        } else {
            // Default: assume OpenAI-compatible
            endpoint = `${url}/chat/completions`;
            requestBody = {
                model: model,
                messages: [
                    { role: 'user', content: prompt }
                ],
                max_tokens: 300
            };
        }

        const response = await fetch(endpoint, {
            method: 'POST',
            headers: headers,
            body: JSON.stringify(requestBody)
        });

        if (!response.ok) {
            const errorText = await response.text();
            throw new Error(`LLM API error: ${response.status} - ${errorText}`);
        }

        const data = await response.json();
        
        // Parse response based on provider
        if (data.choices && data.choices[0]) {
            return data.choices[0].message.content.trim();
        } else if (data.content) {
            // Anthropic format
            return data.content[0].text.trim();
        } else if (data.candidates) {
            // Gemini format
            return data.candidates[0].content.parts[0].text.trim();
        } else {
            throw new Error('Unexpected LLM response format');
        }
    }

    /**
     * Generate a suggested response to an email
     */
    async suggestReply(friendId, emailDetails) {
        const friend = await this.getFriendWithLLM(friendId);
        
        if (!friend || !friend.llm_connection_id) {
            return null;
        }

        const connection = await this.getLLMConnection(friend.llm_connection_id);
        
        if (!connection) {
            return null;
        }

        const prompt = `You are an AI assistant helping a user manage their emails. 

Based on the following email, suggest a concise reply:

FROM: ${emailDetails.sender}
SUBJECT: ${emailDetails.subject}

EMAIL BODY:
${emailDetails.body || emailDetails.snippet}

Write a brief, professional reply (1-2 sentences) that the user can send:`;

        try {
            return await this.callLLM(connection, prompt);
        } catch (error) {
            console.error('Error generating reply suggestion:', error.message);
            return null;
        }
    }
}

module.exports = EmailSummarizer;
