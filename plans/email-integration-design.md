# Email Integration Design

## Overview
This document outlines the design for giving AI friends agency through Gmail integration. The friend will be able to:
1. Access user's Gmail (with OAuth2 authentication during registration)
2. Read and summarize NEW emails
3. Notify the user via TTS about new emails
4. Execute actions on emails based on user commands (delete, leave, reply, forward)

---

## Architecture

### Components
1. **Gmail OAuth2 Service** - Handles Gmail authentication flow
2. **Email Polling Service** - Checks for new emails at configurable intervals
3. **Email Summarizer** - Uses LLM to summarize email content
4. **Email Action Handler** - Executes user commands on emails
5. **Notification Service** - Uses TTS to notify user about new emails

### Data Model

#### New Database Tables

**email_connections**
| Column | Type | Description |
|--------|------|-------------|
| id | INTEGER PRIMARY KEY | Auto-increment ID |
| friend_id | INTEGER | Foreign key to friends |
| access_token | TEXT | Gmail OAuth access token |
| refresh_token | TEXT | Gmail OAuth refresh token |
| token_expiry | INTEGER | Unix timestamp of token expiry |
| email_address | TEXT | User's Gmail address |
| created_at | INTEGER | Unix timestamp |
| updated_at | INTEGER | Unix timestamp |

**email_polling_config**
| Column | Type | Description |
|--------|------|-------------|
| id | INTEGER PRIMARY KEY | Auto-increment ID |
| friend_id | INTEGER UNIQUE | Foreign key to friends (one per friend) |
| enabled | INTEGER | 0 or 1 - is polling active |
| interval_seconds | INTEGER | Polling interval (default 60) |
| last_checked | INTEGER | Unix timestamp of last check |

**processed_emails**
| Column | Type | Description |
|--------|------|-------------|
| id | INTEGER PRIMARY KEY | Auto-increment ID |
| friend_id | INTEGER | Foreign key to friends |
| gmail_id | TEXT | Gmail message ID |
| subject | TEXT | Email subject |
| sender | TEXT | Email sender |
| summary | TEXT | LLM-generated summary |
| processed_at | INTEGER | Unix timestamp when processed |
| action_taken | TEXT | Action taken (none/replied/deleted/forwarded) |

---

## User Flow

### 1. Registration / Setup
- User visits friend settings in UI
- Clicks "Connect Gmail" button
- System redirects to Google OAuth consent screen
- User grants Gmail read/write permissions
- System stores tokens in database (encrypted)
- Friend is now "email-enabled"

### 2. New Email Detection
- Polling service runs every N seconds (configurable)
- Checks Gmail for new unread emails since last check
- For each new email:
  1. Mark as processed (don't reprocess)
  2. Generate summary using LLM
  3. Store in database
  4. Trigger TTS notification

### 3. Notification & Interaction
- TTS reads summary to user
- Friend asks user "What would you like me to do with this email?"
- User responds with command:
  - "Delete it" → Delete from Gmail
  - "Leave it" → Mark as read, do nothing
  - "Reply with [message]" → Send reply
  - "Forward to [email]" → Forward email
- Friend executes action and confirms

---

## API Endpoints

### Email Connection Management
```
POST /api/friends/:friendId/email/connect
- Initiates OAuth flow
- Redirects to Google OAuth

GET /api/friends/:friendId/email/callback
- OAuth callback handler
- Stores tokens

DELETE /api/friends/:friendId/email/disconnect
- Revokes tokens
- Removes email connection
```

### Email Operations
```
GET /api/friends/:friendId/emails
- List processed emails for friend
- Query params: limit, offset

GET /api/friends/:friendId/emails/:id
- Get single email details and summary

POST /api/friends/:friendId/emails/:id/actions
- Body: { action: "delete" | "reply" | "forward", message?: string, forwardTo?: string }
- Executes action on email
```

### Polling Configuration
```
GET /api/friends/:friendId/email/config
- Get polling configuration

PUT /api/friends/:friendId/email/config
- Body: { enabled: boolean, intervalSeconds: number }
- Update polling settings
```

---

## Security Considerations

1. **Token Storage**: OAuth tokens encrypted at rest using a server-side key
2. **Token Refresh**: Automatically refresh tokens before expiry
3. **Scopes**: Request minimal scopes (gmail.readonly initially, then gmail.modify for actions)
4. **User Consent**: Clear consent screen explaining what the friend can do
5. **Rate Limiting**: Implement rate limiting on email actions

---

## Implementation Phases

### Phase 1: OAuth Setup
- Create Gmail OAuth credentials
- Implement OAuth flow
- Token storage and refresh

### Phase 2: Email Reading
- Implement polling service
- Gmail API integration for listing emails
- Summary generation using LLM

### Phase 3: TTS Integration
- Integrate with existing TTS service
- Create notification pipeline
- Handle user responses

### Phase 4: Actions
- Implement delete, mark read
- Implement reply with message
- Implement forward

---

## External Dependencies

1. **Google Gmail API** - `googleapis` npm package
2. **Existing LLM** - Already integrated for chat
3. **Existing TTS** - Already integrated

---

## UI Changes

### Friend Settings Page
- "Email Integration" section
- "Connect Gmail" button (or "Disconnect" if connected)
- Current Gmail address display
- Polling interval slider
- Enable/disable toggle

### Email Activity Panel
- List of processed emails with summaries
- Quick action buttons
- Filter by action taken
