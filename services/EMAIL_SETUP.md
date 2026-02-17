# Email Integration Setup Guide

This document explains how to set up Gmail OAuth for the email integration feature.

## Prerequisites

1. A Google Cloud Platform (GCP) project
2. Gmail API enabled in your GCP project

## Step 1: Create Google Cloud Project

1. Go to [Google Cloud Console](https://console.cloud.google.com/)
2. Create a new project or select an existing one
3. Enable the Gmail API:
   - Go to "APIs & Services" > "Library"
   - Search for "Gmail API"
   - Click "Enable"

## Step 2: Create OAuth Credentials

1. Go to "APIs & Services" > "Credentials"
2. Click "Create Credentials" > "OAuth client ID"
3. Configure the OAuth consent screen (if not done):
   - Choose "External" user type
   - Fill in required fields (app name, email)
   - Add the following scopes:
     - `https://www.googleapis.com/auth/gmail.readonly`
     - `https://www.googleapis.com/auth/gmail.modify`
     - `https://www.googleapis.com/auth/gmail.send`
   - Add your email as a test user
4. After consent screen is configured, create OAuth credentials:
   - Application type: "Web application"
   - Name: "Aeli Email"
   - Authorized redirect URIs: `http://localhost:3001/api/email/callback`
5. Note down the **Client ID** and **Client Secret**

## Step 3: Configure Environment Variables

Set the following environment variables before starting the server:

```bash
export GMAIL_CLIENT_ID="your-client-id.apps.googleusercontent.com"
export GMAIL_CLIENT_SECRET="your-client-secret"
export GMAIL_REDIRECT_URI="http://localhost:3001/api/email/callback"
```

For production, update the redirect URI to match your deployment URL.

## Step 4: Install Dependencies

```bash
npm install googleapis
```

## Step 5: Connect Gmail in the App

1. Open the Aeli web app
2. Navigate to a friend's settings
3. Click "Connect Gmail"
4. Complete the OAuth consent flow
5. The friend will now check for new emails

## How It Works

### OAuth Flow
1. User clicks "Connect Gmail"
2. Server generates OAuth URL with appropriate scopes
3. User grants permission in Google's OAuth screen
4. Google redirects back with authorization code
5. Server exchanges code for access/refresh tokens
6. Tokens are encrypted and stored in database

### Email Polling
- The email polling service checks for new emails every 60 seconds (configurable)
- For each new email:
  1. Fetch full email content
  2. Generate summary using LLM
  3. Store in database
  4. Notify user via TTS

### User Interaction
When a new email arrives, the friend will:
1. Read the summary via TTS
2. Ask "What would you like me to do with this email?"
3. User can respond with:
   - "Delete it" - Moves email to trash
   - "Leave it" - Marks as read, does nothing
   - "Reply with [message]" - Sends a reply
   - "Forward to [email]" - Forwards the email

## Security Considerations

- OAuth tokens are encrypted using AES-256-GCM before storage
- Refresh tokens automatically refresh access tokens
- User must re-authenticate if tokens are revoked

## Troubleshooting

### "Gmail OAuth not configured"
Make sure `GMAIL_CLIENT_ID` and `GMAIL_CLIENT_SECRET` environment variables are set.

### "No email connection found"
The Gmail OAuth flow hasn't been completed for this friend. Click "Connect Gmail" in the friend settings.

### Emails not being processed
Check that:
1. Polling is enabled in friend settings
2. The LLM connection is configured for the friend
3. TTS is enabled for notifications

## API Endpoints

- `POST /api/friends/:friendId/email/connect` - Start OAuth flow
- `GET /api/email/callback` - OAuth callback
- `DELETE /api/friends/:friendId/email/disconnect` - Disconnect Gmail
- `GET /api/friends/:friendId/email/status` - Get connection status
- `GET /api/friends/:friendId/email/config` - Get polling config
- `PUT /api/friends/:friendId/email/config` - Update polling config
- `GET /api/friends/:friendId/emails` - List processed emails
- `POST /api/friends/:friendId/emails/:gmailId/action` - Execute action
