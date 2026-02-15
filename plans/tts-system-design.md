# Text-to-Speech (TTS) System Design for Aeli.AI

## Overview
This document outlines the architectural design for integrating Text-to-Speech (TTS) capabilities into the Aeli.AI web application. The system will enable AI friends to speak their responses using configurable voices and settings.

## Design Goals
1. **Friend-specific TTS Configuration**: Each friend can have unique TTS settings (enabled/disabled, voice, speed, pitch)
2. **Multi-provider Support**: Primary support for OpenAI TTS with browser Web Speech API fallback
3. **Server-side Synthesis**: Audio generation on backend for API key security and consistency
4. **Seamless Integration**: Minimal disruption to existing chat and configuration systems
5. **Extensible Architecture**: Support for additional TTS providers in the future

## System Architecture

### Database Schema Updates

#### 1. Friends Table Additions
```sql
ALTER TABLE friends ADD COLUMN tts_enabled BOOLEAN DEFAULT FALSE;
ALTER TABLE friends ADD COLUMN tts_voice TEXT DEFAULT 'alloy';
ALTER TABLE friends ADD COLUMN tts_speed REAL DEFAULT 1.0;
ALTER TABLE friends ADD COLUMN tts_pitch REAL DEFAULT 1.0;
ALTER TABLE friends ADD COLUMN tts_provider TEXT DEFAULT 'openai';
```

#### 2. TTS Connections Table (similar to LLM connections)
```sql
CREATE TABLE tts_connections (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    provider TEXT NOT NULL,  -- 'openai', 'elevenlabs', 'google', 'browser'
    model TEXT NOT NULL,     -- 'tts-1', 'tts-1-hd', etc.
    url TEXT,                -- API URL (nullable for browser)
    api_key TEXT,            -- API key (nullable for browser)
    voice_list TEXT,         -- JSON array of available voices
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);
```

#### 3. TTS Audio Cache Table (optional optimization)
```sql
CREATE TABLE tts_audio_cache (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    friend_id INTEGER NOT NULL,
    text_hash TEXT NOT NULL,  -- SHA256 of text + voice + speed + pitch
    audio_data BLOB,          -- Binary audio data (optional)
    audio_url TEXT,           -- URL to stored audio file
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    expires_at DATETIME,
    FOREIGN KEY (friend_id) REFERENCES friends(id) ON DELETE CASCADE,
    UNIQUE(text_hash, friend_id)
);
```

### API Endpoints

#### 1. TTS Connection Management (similar to LLM connections)
- `GET /api/tts-connections` - List all TTS connections
- `GET /api/tts-connections/:id` - Get specific TTS connection
- `POST /api/tts-connections` - Create new TTS connection
- `PUT /api/tts-connections/:id` - Update TTS connection
- `DELETE /api/tts-connections/:id` - Delete TTS connection

#### 2. Friend TTS Configuration
- `GET /api/friends/:id/tts-config` - Get friend's TTS configuration
- `PUT /api/friends/:id/tts-config` - Update friend's TTS configuration
- `POST /api/friends/:id/test-tts` - Test TTS with sample text

#### 3. TTS Synthesis
- `POST /api/tts/synthesize` - Synthesize text to speech
  ```json
  {
    "text": "Hello, how are you?",
    "friendId": 1,
    "connectionId": 1
  }
  ```
- Returns: `{ "audioUrl": "/api/tts/audio/:audioId", "duration": 3.5 }`

#### 4. Audio Streaming
- `GET /api/tts/audio/:audioId` - Stream audio file (MP3/WAV)
- `GET /api/tts/voices` - List available voices for provider

### Frontend Updates

#### 1. Friends.html - TTS Configuration Section
Add TTS controls to friend creation/edit form:
- Toggle switch: Enable/disable TTS
- Voice selection dropdown (dynamic based on provider)
- Speed slider (0.5x - 2.0x)
- Pitch slider (0.5x - 2.0x)
- Provider selection (OpenAI, Browser)
- Test button to preview voice

#### 2. Config.html - TTS Connection Management
Add new section for TTS connections:
- Similar UI to LLM connections
- Provider selection with dynamic fields
- Voice list fetching/management
- Test connection functionality

#### 3. Chat.html - TTS Playback Controls
- Speaker icon toggle in chat header
- Play/pause controls for each message
- Volume control
- Visual indicator when TTS is playing
- Auto-play next message option

### Integration Points

#### 1. Chat System Integration
When a friend response is received:
```javascript
if (friend.tts_enabled && ttsConnection) {
    const audioUrl = await synthesizeTTS(response.text, friend.id);
    playAudio(audioUrl);
}
```

#### 2. TTS Provider Abstraction Layer
```javascript
class TTSProvider {
    async synthesize(text, options) {
        // Provider-specific implementation
    }
    
    async getVoices() {
        // Fetch available voices
    }
}

class OpenAITTSProvider extends TTSProvider { }
class BrowserTTSProvider extends TTSProvider { }
class ElevenLabsTTSProvider extends TTSProvider { }
```

### Technical Implementation Details

#### 1. Server-side TTS Flow
```
Frontend → Backend → TTS API → Audio File → Frontend
    1. Frontend sends text + friendId to /api/tts/synthesize
    2. Backend retrieves friend TTS config and connection
    3. Backend calls appropriate TTS API (OpenAI, etc.)
    4. Backend stores audio file temporarily
    5. Backend returns audio URL to frontend
    6. Frontend plays audio via HTML5 Audio API
```

#### 2. Audio File Management
- Store audio files in `./tts-audio/` directory
- Generate unique filenames: `{friendId}_{timestamp}_{hash}.mp3`
- Implement cleanup job for old audio files
- Consider CDN/object storage for production

#### 3. Caching Strategy
- Cache frequently used phrases (greetings, common responses)
- Use text hash as cache key
- Set appropriate expiration (24 hours)
- Invalidate cache when voice/settings change

#### 4. Error Handling
- Fallback to browser TTS if API fails
- Graceful degradation when TTS unavailable
- User notifications for TTS errors
- Retry logic for transient failures

### Security Considerations
1. **API Key Protection**: TTS API keys stored securely in database
2. **Rate Limiting**: Implement limits on TTS synthesis requests
3. **Content Filtering**: Filter inappropriate content before TTS
4. **Audio File Access Control**: Restrict audio file access to authenticated users

### Performance Considerations
1. **Audio Streaming**: Stream audio while downloading
2. **Connection Pooling**: Reuse TTS API connections
3. **Background Synthesis**: Pre-synthesize common phrases
4. **Client-side Caching**: Cache audio files in browser

### Dependencies to Add
```json
{
  "dependencies": {
    "openai": "^4.0.0",
    "elevenlabs": "^1.0.0",
    "@google-cloud/text-to-speech": "^5.0.0",
    "lame": "^1.2.0",
    "speaker": "^0.5.0"
  }
}
```

### Migration Strategy
1. Add database columns (backward compatible)
2. Implement TTS connection management
3. Add friend TTS configuration
4. Implement TTS synthesis endpoint
5. Update frontend interfaces
6. Test with sample conversations
7. Deploy incrementally

## Mermaid Diagram: TTS System Architecture

```mermaid
graph TB
    subgraph "Frontend"
        A[Chat Interface] --> B[TTS Controls]
        C[Friend Config] --> D[TTS Settings]
        E[Config Page] --> F[TTS Connections]
    end
    
    subgraph "Backend API"
        G[POST /api/tts/synthesize] --> H[TTS Service]
        I[GET /api/tts/connections] --> J[TTS Connection Manager]
        K[PUT /api/friends/:id/tts-config] --> L[Friend TTS Config]
    end
    
    subgraph "TTS Providers"
        H --> M[OpenAI TTS]
        H --> N[Browser TTS]
        H --> O[ElevenLabs]
        H --> P[Google TTS]
    end
    
    subgraph "Storage"
        Q[(SQLite Database)]
        R[Audio Files]
    end
    
    M --> Q
    N --> Q
    O --> Q
    P --> Q
    H --> R
    
    B --> G
    D --> K
    F --> I
```

## Success Metrics
1. **Latency**: < 2 seconds for TTS synthesis
2. **Availability**: 99% uptime for TTS service
3. **User Adoption**: > 60% of friends with TTS enabled
4. **Audio Quality**: Mean Opinion Score > 4.0/5.0

## Next Steps
1. Create detailed implementation plan
2. Develop database migration scripts
3. Implement backend TTS service
4. Update frontend interfaces
5. Test with various TTS providers
6. Deploy and monitor performance

---
*Last Updated: 2026-02-15*
*Design Version: 1.0*