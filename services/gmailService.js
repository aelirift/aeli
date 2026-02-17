/**
 * Gmail Service Module
 * 
 * Handles Gmail OAuth authentication and email operations
 * for the Aeli.AI email integration feature.
 */

const { google } = require('googleapis');
const crypto = require('crypto');

// Encryption key (in production, this should be from environment variable)
const ENCRYPTION_KEY = process.env.EMAIL_ENCRYPTION_KEY || 'aeli-email-secret-key-change-me';
const ALGORITHM = 'aes-256-gcm';

// Gmail OAuth scopes
const SCOPES = [
    'https://www.googleapis.com/auth/gmail.readonly',
    'https://www.googleapis.com/auth/gmail.modify',
    'https://www.googleapis.com/auth/gmail.send'
];

/**
 * Encrypt token for storage
 */
function encryptToken(token) {
    const iv = crypto.randomBytes(16);
    const key = crypto.scryptSync(ENCRYPTION_KEY, 'salt', 32);
    const cipher = crypto.createCipheriv(ALGORITHM, key, iv);
    let encrypted = cipher.update(token, 'utf8', 'hex');
    encrypted += cipher.final('hex');
    const authTag = cipher.getAuthTag();
    return {
        iv: iv.toString('hex'),
        encrypted,
        authTag: authTag.toString('hex')
    };
}

/**
 * Decrypt token from storage
 */
function decryptToken(encryptedData) {
    try {
        const iv = Buffer.from(encryptedData.iv, 'hex');
        const key = crypto.scryptSync(ENCRYPTION_KEY, 'salt', 32);
        const authTag = Buffer.from(encryptedData.authTag, 'hex');
        const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
        decipher.setAuthTag(authTag);
        let decrypted = decipher.update(encryptedData.encrypted, 'hex', 'utf8');
        decrypted += decipher.final('utf8');
        return decrypted;
    } catch (error) {
        console.error('Decryption error:', error.message);
        return null;
    }
}

/**
 * Serialize encrypted token for database storage
 */
function serializeEncryptedToken(encryptedObj) {
    return JSON.stringify(encryptedObj);
}

/**
 * Deserialize encrypted token from database
 */
function deserializeEncryptedToken(serialized) {
    return JSON.parse(serialized);
}

class GmailService {
    constructor(db) {
        this.db = db;
        this.oauth2Client = null;
        this.initialized = false;
        this._initError = null;
        
        // Defer initialization to avoid blocking server startup
        try {
            this.initializeOAuth();
            this.initialized = true;
        } catch (error) {
            this._initError = error;
            console.warn('Gmail service initialization deferred:', error.message);
        }
    }

    /**
     * Check if Gmail service is properly initialized
     */
    isReady() {
        return this.initialized && this.oauth2Client !== null;
    }

    /**
     * Initialize OAuth2 client
     */
    initializeOAuth() {
        // Check if googleapis is available
        let google;
        try {
            google = require('googleapis');
        } catch (error) {
            console.warn('Google APIs not available. Email features disabled.');
            return;
        }
        
        const clientId = process.env.GMAIL_CLIENT_ID;
        const clientSecret = process.env.GMAIL_CLIENT_SECRET;
        const redirectUri = process.env.GMAIL_REDIRECT_URI || 'http://localhost:3001/api/email/callback';

        if (!clientId || !clientSecret) {
            console.warn('Gmail OAuth credentials not configured. Set GMAIL_CLIENT_ID and GMAIL_CLIENT_SECRET environment variables.');
            return;
        }

        this.oauth2Client = new google.auth.OAuth2(clientId, clientSecret, redirectUri);
    }

    /**
     * Generate OAuth URL for authorization
     */
    generateAuthUrl(friendId) {
        if (!this.isReady()) {
            throw new Error('Gmail OAuth not configured. Set GMAIL_CLIENT_ID and GMAIL_CLIENT_SECRET environment variables.');
        }

        return this.oauth2Client.generateAuthUrl({
            access_type: 'offline',
            scope: SCOPES,
            state: friendId.toString(),
            prompt: 'consent'
        });
    }

    /**
     * Get tokens from authorization code
     */
    async getTokensFromCode(code) {
        if (!this.isReady()) {
            throw new Error('Gmail OAuth not configured. Set GMAIL_CLIENT_ID and GMAIL_CLIENT_SECRET environment variables.');
        }

        const { tokens } = await this.oauth2Client.getToken(code);
        return tokens;
    }

    /**
     * Store email connection for a friend
     */
    async storeEmailConnection(friendId, tokens, emailAddress) {
        return new Promise((resolve, reject) => {
            const accessTokenEncrypted = encryptToken(tokens.access_token);
            const refreshTokenEncrypted = tokens.refresh_token ? encryptToken(tokens.refresh_token) : null;

            this.db.run(
                `INSERT OR REPLACE INTO email_connections 
                 (friend_id, access_token, refresh_token, token_expiry, email_address, updated_at)
                 VALUES (?, ?, ?, ?, ?, strftime('%s', 'now'))`,
                [
                    friendId,
                    serializeEncryptedToken(accessTokenEncrypted),
                    refreshTokenEncrypted ? serializeEncryptedToken(refreshTokenEncrypted) : null,
                    tokens.expiry_date || null,
                    emailAddress
                ],
                function(err) {
                    if (err) reject(err);
                    else resolve({ id: this.lastID, friendId });
                }
            );
        });
    }

    /**
     * Get email connection for a friend
     */
    async getEmailConnection(friendId) {
        return new Promise((resolve, reject) => {
            this.db.get(
                'SELECT * FROM email_connections WHERE friend_id = ?',
                [friendId],
                async (err, row) => {
                    if (err) {
                        reject(err);
                        return;
                    }

                    if (!row) {
                        resolve(null);
                        return;
                    }

                    // Decrypt tokens
                    let accessToken = null;
                    let refreshToken = null;

                    try {
                        if (row.access_token) {
                            const encrypted = deserializeEncryptedToken(row.access_token);
                            accessToken = decryptToken(encrypted);
                        }
                        if (row.refresh_token) {
                            const encrypted = deserializeEncryptedToken(row.refresh_token);
                            refreshToken = decryptToken(encrypted);
                        }
                    } catch (e) {
                        console.error('Error decrypting tokens:', e.message);
                    }

                    // Check if token needs refresh
                    if (refreshToken && row.token_expiry) {
                        const now = Math.floor(Date.now() / 1000);
                        if (row.token_expiry - 300 < now) { // Refresh 5 minutes before expiry
                            try {
                                await this.refreshAccessToken(friendId, refreshToken);
                                // Re-fetch after refresh
                                const refreshed = await this.getEmailConnection(friendId);
                                resolve(refreshed);
                                return;
                            } catch (e) {
                                console.error('Error refreshing token:', e.message);
                            }
                        }
                    }

                    resolve({
                        ...row,
                        accessToken,
                        refreshToken
                    });
                }
            );
        });
    }

    /**
     * Refresh access token
     */
    async refreshAccessToken(friendId, refreshToken) {
        if (!this.isReady()) {
            throw new Error('Gmail OAuth not configured. Set GMAIL_CLIENT_ID and GMAIL_CLIENT_SECRET environment variables.');
        }

        this.oauth2Client.setCredentials({
            refresh_token: refreshToken
        });

        const { credentials } = await this.oauth2Client.refreshAccessToken();
        
        // Store new tokens
        const accessTokenEncrypted = encryptToken(credentials.access_token);
        
        return new Promise((resolve, reject) => {
            this.db.run(
                `UPDATE email_connections 
                 SET access_token = ?, token_expiry = ?, updated_at = strftime('%s', 'now')
                 WHERE friend_id = ?`,
                [
                    serializeEncryptedToken(accessTokenEncrypted),
                    credentials.expiry_date,
                    friendId
                ],
                function(err) {
                    if (err) reject(err);
                    else resolve(credentials);
                }
            );
        });
    }

    /**
     * Delete email connection
     */
    async deleteEmailConnection(friendId) {
        // Try to revoke token first
        try {
            const connection = await this.getEmailConnection(friendId);
            if (connection && connection.accessToken && this.oauth2Client) {
                this.oauth2Client.setCredentials({ access_token: connection.accessToken });
                try {
                    await this.oauth2Client.revokeToken(connection.accessToken);
                } catch (e) {
                    // Ignore revocation errors
                }
            }
        } catch (e) {
            // Ignore errors
        }

        return new Promise((resolve, reject) => {
            this.db.run(
                'DELETE FROM email_connections WHERE friend_id = ?',
                [friendId],
                function(err) {
                    if (err) reject(err);
                    else resolve({ deleted: true });
                }
            );
        });
    }

    /**
     * Get authenticated Gmail client
     */
    async getGmailClient(friendId) {
        const connection = await this.getEmailConnection(friendId);
        
        if (!connection || !connection.accessToken) {
            throw new Error('No email connection found for this friend');
        }

        if (!this.isReady()) {
            throw new Error('Gmail OAuth not configured. Set GMAIL_CLIENT_ID and GMAIL_CLIENT_SECRET environment variables.');
        }

        this.oauth2Client.setCredentials({
            access_token: connection.accessToken,
            refresh_token: connection.refreshToken
        });

        return google.gmail({ version: 'v1', auth: this.oauth2Client });
    }

    /**
     * Get email address of connected account
     */
    async getEmailAddress(friendId) {
        const gmail = await this.getGmailClient(friendId);
        const profile = await gmail.users.getProfile({ userId: 'me' });
        return profile.data.emailAddress;
    }

    /**
     * List new unread emails
     */
    async listNewEmails(friendId, maxResults = 10) {
        const gmail = await this.getGmailClient(friendId);
        
        // Get last checked time from polling config
        const lastChecked = await this.getLastCheckedTime(friendId);
        
        let query = 'is:unread';
        if (lastChecked) {
            // Use after query to get emails since last check
            const date = new Date(lastChecked * 1000).toISOString();
            query += ` after:${Math.floor(lastChecked / 86400)}`; // Unix date
        }

        const response = await gmail.users.messages.list({
            userId: 'me',
            q: query,
            maxResults: maxResults,
            labelIds: ['INBOX']
        });

        return response.data.messages || [];
    }

    /**
     * Get last checked time
     */
    async getLastCheckedTime(friendId) {
        return new Promise((resolve, reject) => {
            this.db.get(
                'SELECT last_checked FROM email_polling_config WHERE friend_id = ?',
                [friendId],
                (err, row) => {
                    if (err) reject(err);
                    else resolve(row ? row.last_checked : null);
                }
            );
        });
    }

    /**
     * Update last checked time
     */
    async updateLastCheckedTime(friendId) {
        const now = Math.floor(Date.now() / 1000);
        return new Promise((resolve, reject) => {
            this.db.run(
                `UPDATE email_polling_config SET last_checked = ?, updated_at = ? WHERE friend_id = ?`,
                [now, now, friendId],
                function(err) {
                    if (err) reject(err);
                    else resolve(now);
                }
            );
        });
    }

    /**
     * Get full email details
     */
    async getEmailDetails(friendId, messageId) {
        const gmail = await this.getGmailClient(friendId);
        
        const response = await gmail.users.messages.get({
            userId: 'me',
            id: messageId,
            format: 'full'
        });

        const message = response.data;
        
        // Parse headers
        const headers = {};
        message.payload.headers.forEach(header => {
            headers[header.name.toLowerCase()] = header.value;
        });

        // Extract body
        let body = '';
        if (message.payload.body.data) {
            body = Buffer.from(message.payload.body.data, 'base64').toString('utf-8');
        } else if (message.payload.parts) {
            // Handle multipart messages
            for (const part of message.payload.parts) {
                if (part.mimeType === 'text/plain' && part.body.data) {
                    body = Buffer.from(part.body.data, 'base64').toString('utf-8');
                    break;
                } else if (part.parts) {
                    // Nested parts
                    for (const nested of part.parts) {
                        if (nested.mimeType === 'text/plain' && nested.body.data) {
                            body = Buffer.from(nested.body.data, 'base64').toString('utf-8');
                            break;
                        }
                    }
                }
            }
        }

        return {
            id: message.id,
            threadId: message.threadId,
            subject: headers['subject'] || '(No Subject)',
            from: headers['from'],
            sender: headers['from'],
            to: headers['to'],
            date: headers['date'],
            snippet: message.snippet,
            body: body,
            labels: message.labelIds,
            headers: headers
        };
    }

    /**
     * Mark email as read
     */
    async markAsRead(friendId, messageId) {
        const gmail = await this.getGmailClient(friendId);
        
        await gmail.users.messages.modify({
            userId: 'me',
            id: messageId,
            removeLabelIds: ['UNREAD']
        });

        return { success: true, messageId };
    }

    /**
     * Delete email (move to trash)
     */
    async deleteEmail(friendId, messageId) {
        const gmail = await this.getGmailClient(friendId);
        
        await gmail.users.messages.trash({
            userId: 'me',
            id: messageId
        });

        return { success: true, messageId };
    }

    /**
     * Send a reply to an email
     */
    async sendReply(friendId, messageId, body) {
        const gmail = await this.getGmailClient(friendId);
        
        // Get original message to get reply-to info
        const original = await this.getEmailDetails(friendId, messageId);
        
        // Create reply
        const replyMessage = {
            threadId: original.threadId,
            message: {
                raw: this.createRawMessage({
                    to: original.sender,
                    subject: original.subject.startsWith('Re:') ? original.subject : `Re: ${original.subject}`,
                    body: body,
                    references: messageId,
                    inReplyTo: messageId
                })
            }
        };

        await gmail.users.messages.send(replyMessage);
        
        // Mark original as read
        await this.markAsRead(friendId, messageId);

        return { success: true, messageId };
    }

    /**
     * Forward an email
     */
    async forwardEmail(friendId, messageId, forwardTo, additionalMessage = '') {
        const gmail = await this.getGmailClient(friendId);
        
        // Get original message
        const original = await this.getEmailDetails(friendId, messageId);
        
        // Create forward message body
        const forwardBody = additionalMessage
            ? `${additionalMessage}\n\n---------- Forwarded message ----------\nFrom: ${original.from}\nDate: ${original.date}\nSubject: ${original.subject}\n\n${original.body}`
            : `---------- Forwarded message ----------\nFrom: ${original.from}\nDate: ${original.date}\nSubject: ${original.subject}\n\n${original.body}`;

        const forwardMessage = {
            raw: this.createRawMessage({
                to: forwardTo,
                subject: `Fwd: ${original.subject}`,
                body: forwardBody
            })
        };

        await gmail.users.messages.send(forwardMessage);
        
        // Mark original as read
        await this.markAsRead(friendId, messageId);

        return { success: true, messageId, forwardedTo: forwardTo };
    }

    /**
     * Create raw email message for Gmail API
     */
    createRawMessage({ to, subject, body, references, inReplyTo }) {
        const messageParts = [
            `To: ${to}`,
            `Subject: ${subject}`,
            body
        ];

        if (references) {
            messageParts.splice(1, 0, `References: ${references}`);
        }
        if (inReplyTo) {
            messageParts.splice(1, 0, `In-Reply-To: ${inReplyTo}`);
        }

        const message = messageParts.join('\n');
        return Buffer.from(message).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    }

    /**
     * Store processed email in database
     */
    async storeProcessedEmail(friendId, emailData, summary) {
        return new Promise((resolve, reject) => {
            this.db.run(
                `INSERT OR IGNORE INTO processed_emails 
                 (friend_id, gmail_id, thread_id, subject, sender, sender_email, snippet, summary, processed_at)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, strftime('%s', 'now'))`,
                [
                    friendId,
                    emailData.id,
                    emailData.threadId,
                    emailData.subject,
                    emailData.sender,
                    this.extractEmail(emailData.sender),
                    emailData.snippet,
                    summary
                ],
                function(err) {
                    if (err) reject(err);
                    else resolve({ id: this.lastID });
                }
            );
        });
    }

    /**
     * Extract email address from "Name <email>" format
     */
    extractEmail(fromHeader) {
        const match = fromHeader.match(/<([^>]+)>/);
        return match ? match[1] : fromHeader;
    }

    /**
     * Update action taken on email
     */
    async updateEmailAction(friendId, gmailId, action) {
        return new Promise((resolve, reject) => {
            this.db.run(
                `UPDATE processed_emails SET action_taken = ? WHERE friend_id = ? AND gmail_id = ?`,
                [action, friendId, gmailId],
                function(err) {
                    if (err) reject(err);
                    else resolve({ success: true });
                }
            );
        });
    }

    /**
     * Get polling configuration
     */
    async getPollingConfig(friendId) {
        return new Promise((resolve, reject) => {
            this.db.get(
                'SELECT * FROM email_polling_config WHERE friend_id = ?',
                [friendId],
                (err, row) => {
                    if (err) reject(err);
                    else resolve(row);
                }
            );
        });
    }

    /**
     * Create or update polling configuration
     */
    async setPollingConfig(friendId, enabled = true, intervalSeconds = 60) {
        return new Promise((resolve, reject) => {
            this.db.run(
                `INSERT OR REPLACE INTO email_polling_config 
                 (friend_id, enabled, interval_seconds, updated_at)
                 VALUES (?, ?, ?, strftime('%s', 'now'))`,
                [friendId, enabled ? 1 : 0, intervalSeconds],
                function(err) {
                    if (err) reject(err);
                    else resolve({ success: true });
                }
            );
        });
    }

    /**
     * Get all processed emails for a friend
     */
    async getProcessedEmails(friendId, limit = 50, offset = 0) {
        return new Promise((resolve, reject) => {
            this.db.all(
                `SELECT * FROM processed_emails 
                 WHERE friend_id = ? 
                 ORDER BY processed_at DESC 
                 LIMIT ? OFFSET ?`,
                [friendId, limit, offset],
                (err, rows) => {
                    if (err) reject(err);
                    else resolve(rows);
                }
            );
        });
    }

    /**
     * Get single processed email
     */
    async getProcessedEmail(friendId, emailId) {
        return new Promise((resolve, reject) => {
            this.db.get(
                'SELECT * FROM processed_emails WHERE friend_id = ? AND id = ?',
                [friendId, emailId],
                (err, row) => {
                    if (err) reject(err);
                    else resolve(row);
                }
            );
        });
    }
}

module.exports = GmailService;
