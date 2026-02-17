# Email Integration Implementation Todo

## Phase 1: Infrastructure Setup

### Task 1.1: Create Database Migration
- [ ] Create `migrations/007_add_email_integration_tables.sql`
- [ ] Define email_connections table
- [ ] Define email_polling_config table
- [ ] Define processed_emails table

### Task 1.2: Install Dependencies
- [ ] Add `googleapis` package for Gmail API
- [ ] Add `crypto` for token encryption (built-in Node.js)

---

## Phase 2: Email Service Creation

### Task 2.1: Create GmailService
- [ ] Create `services/gmailService.js`
- [ ] Implement OAuth2 flow (generateAuthUrl, getToken, refreshToken)
- [ ] Implement listEmails() - fetch new unread emails
- [ ] Implement getEmailDetails() - fetch full email content
- [ ] Implement markAsRead()
- [ ] Implement deleteEmail()
- [ ] Implement sendReply()
- [ ] Implement forwardEmail()

### Task 2.2: Create Email Polling Service
- [ ] Create `services/emailPollingService.js`
- [ ] Implement start/stop polling for a friend
- [ ] Implement pollNewEmails() with rate limiting
- [ ] Implement interval management

### Task 2.3: Create Email Summarizer
- [ ] Create `services/emailSummarizer.js`
- [ ] Integrate with existing LLM (reuse chat connection)
- [ ] Implement summarizeEmail() - extract key info
- [ ] Handle different email types (promotional, important, etc.)

---

## Phase 3: Server API Endpoints

### Task 3.1: OAuth Endpoints
- [ ] POST `/api/friends/:friendId/email/connect` - initiate OAuth
- [ ] GET `/api/friends/:friendId/email/callback` - OAuth callback
- [ ] DELETE `/api/friends/:friendId/email/disconnect` - disconnect

### Task 3.2: Email API Endpoints
- [ ] GET `/api/friends/:friendId/emails` - list processed emails
- [ ] GET `/api/friends/:friendId/emails/:id` - get email details
- [ ] POST `/api/friends/:friendId/emails/:id/actions` - execute action

### Task 3.3: Polling Config Endpoints
- [ ] GET `/api/friends/:friendId/email/config` - get config
- [ ] PUT `/api/friends/:friendId/email/config` - update config

---

## Phase 4: TTS Notification Integration

### Task 4.1: Email Notification Pipeline
- [ ] Create `services/emailNotificationService.js`
- [ ] Integrate with existing TTSService
- [ ] Implement notifyNewEmail() - speak summary to user
- [ ] Handle response collection (voice input)

### Task 4.2: Action Confirmation
- [ ] Implement confirmAction() - speak confirmation
- [ ] Handle voice commands for email actions

---

## Phase 5: UI Updates

### Task 5.1: Friend Settings Page
- [ ] Update `friends.html` - add email section
- [ ] Add "Connect Gmail" button
- [ ] Display connected email address
- [ ] Add polling interval controls
- [ ] Add enable/disable toggle

### Task 5.2: Email Activity Panel
- [ ] Add processed emails list view
- [ ] Add quick action buttons
- [ ] Show summaries

---

## Phase 6: Testing & Refinement

### Task 6.1: Unit Tests
- [ ] Test GmailService methods
- [ ] Test email summarizer
- [ ] Test polling service

### Task 6.2: Integration Tests
- [ ] Full OAuth flow test
- [ ] End-to-end email processing test
- [ ] Action execution test

---

## Implementation Notes

- Start with Task 1.1 (migration) to establish database schema
- Use existing LLM connection for summarization (reuse code from chat endpoint)
- Reuse existing TTS infrastructure for notifications
- Store OAuth tokens encrypted using crypto module
- Use Gmail's `history` API for efficient change detection
