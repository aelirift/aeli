/**
 * Email Polling Service Module
 * 
 * Handles periodic checking of Gmail for new emails
 * and triggers notifications for new email processing.
 */

class EmailPollingService {
    constructor(db, gmailService, emailSummarizer, ttsService) {
        this.db = db;
        this.gmailService = gmailService;
        this.emailSummarizer = emailSummarizer;
        this.ttsService = ttsService;
        this.activePollers = new Map(); // friendId -> intervalId
    }

    /**
     * Start polling for a friend's emails
     */
    async startPolling(friendId) {
        // Stop existing poller if any
        this.stopPolling(friendId);

        const config = await this.gmailService.getPollingConfig(friendId);
        
        if (!config || !config.enabled) {
            console.log(`Email polling disabled for friend ${friendId}`);
            return;
        }

        const intervalMs = (config.interval_seconds || 60) * 1000;
        
        // Initial check
        await this.pollNewEmails(friendId);

        // Set up interval
        const intervalId = setInterval(async () => {
            try {
                await this.pollNewEmails(friendId);
            } catch (error) {
                console.error(`Error polling emails for friend ${friendId}:`, error.message);
            }
        }, intervalMs);

        this.activePollers.set(friendId, intervalId);
        console.log(`Started email polling for friend ${friendId} with interval ${config.interval_seconds}s`);
    }

    /**
     * Stop polling for a friend's emails
     */
    stopPolling(friendId) {
        const intervalId = this.activePollers.get(friendId);
        if (intervalId) {
            clearInterval(intervalId);
            this.activePollers.delete(friendId);
            console.log(`Stopped email polling for friend ${friendId}`);
        }
    }

    /**
     * Stop all active pollers
     */
    stopAll() {
        for (const friendId of this.activePollers.keys()) {
            this.stopPolling(friendId);
        }
    }

    /**
     * Poll for new emails
     */
    async pollNewEmails(friendId) {
        try {
            // Check if connection exists
            const connection = await this.gmailService.getEmailConnection(friendId);
            if (!connection) {
                console.log(`No email connection for friend ${friendId}`);
                return;
            }

            // Get new unread emails
            const messages = await this.gmailService.listNewEmails(friendId, 5);
            
            if (!messages || messages.length === 0) {
                // Update last checked time even if no new emails
                await this.gmailService.updateLastCheckedTime(friendId);
                return;
            }

            console.log(`Found ${messages.length} new emails for friend ${friendId}`);

            // Process each new email
            for (const message of messages) {
                await this.processNewEmail(friendId, message.id);
            }

            // Update last checked time
            await this.gmailService.updateLastCheckedTime(friendId);

        } catch (error) {
            console.error(`Error in pollNewEmails for friend ${friendId}:`, error.message);
            throw error;
        }
    }

    /**
     * Process a single new email
     */
    async processNewEmail(friendId, messageId) {
        try {
            // Get full email details
            const emailDetails = await this.gmailService.getEmailDetails(friendId, messageId);
            
            // Generate summary using LLM
            const summary = await this.emailSummarizer.summarizeEmail(friendId, emailDetails);
            
            // Store processed email
            await this.gmailService.storeProcessedEmail(friendId, emailDetails, summary);
            
            // Trigger TTS notification
            if (this.ttsService) {
                await this.notifyUserAboutEmail(friendId, emailDetails, summary);
            }

            console.log(`Processed email: ${emailDetails.subject} from ${emailDetails.sender}`);
            
            return { emailDetails, summary };
            
        } catch (error) {
            console.error(`Error processing email ${messageId}:`, error.message);
            throw error;
        }
    }

    /**
     * Notify user about new email via TTS
     */
    async notifyUserAboutEmail(friendId, emailDetails, summary) {
        try {
            // Get friend details for personalized notification
            const friend = await this.getFriendDetails(friendId);
            
            // Build notification message
            const notificationText = this.buildNotificationMessage(friend, emailDetails, summary);
            
            // Speak via TTS
            await this.ttsService.speak(friendId, notificationText);
            
            console.log(`Notified user about email: ${emailDetails.subject}`);
            
        } catch (error) {
            console.error(`Error notifying user about email:`, error.message);
            // Don't throw - notification failure shouldn't stop processing
        }
    }

    /**
     * Build the notification message
     */
    buildNotificationMessage(friend, emailDetails, summary) {
        const friendName = friend ? friend.name : 'there';
        const subject = emailDetails.subject;
        const sender = this.extractNameFromEmail(emailDetails.sender);
        
        return `${friendName}, you have a new email. From: ${sender}. Subject: ${subject}. Summary: ${summary}. What would you like me to do with this email?`;
    }

    /**
     * Extract name from "Name <email>" format
     */
    extractNameFromEmail(fromHeader) {
        const match = fromHeader.match(/^([^<]+)</);
        if (match) {
            return match[1].trim();
        }
        return fromHeader;
    }

    /**
     * Get friend details
     */
    getFriendDetails(friendId) {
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
     * Initialize pollers for all friends with email connections
     */
    async initializeAllPollers() {
        return new Promise((resolve, reject) => {
            this.db.all(
                'SELECT friend_id FROM email_polling_config WHERE enabled = 1',
                (err, rows) => {
                    if (err) {
                        reject(err);
                        return;
                    }

                    // Use sequential for-loop with async/await properly
                    const startPollers = async () => {
                        try {
                            for (const row of rows) {
                                try {
                                    await this.startPolling(row.friend_id);
                                } catch (pollingError) {
                                    console.error(`Error starting poller for friend ${row.friend_id}:`, pollingError.message);
                                }
                            }
                            resolve();
                        } catch (error) {
                            reject(error);
                        }
                    };
                    
                    startPollers();
                }
            );
        });
    }

    /**
     * Get polling status for a friend
     */
    isPolling(friendId) {
        return this.activePollers.has(friendId);
    }

    /**
     * Get all active pollers
     */
    getActivePollers() {
        return Array.from(this.activePollers.keys());
    }
}

module.exports = EmailPollingService;
