# TTS System Implementation Todo List

## Phase 1: Database Schema & Backend Foundation

### 1.1 Database Migrations
- [ ] Create migration file: `migrations/002_add_tts_tables.sql`
- [ ] Add TTS columns to friends table:
  - `tts_enabled BOOLEAN DEFAULT FALSE`
  - `tts_voice TEXT DEFAULT 'alloy'`
  - `tts_speed REAL DEFAULT 1.0`
  - `tts_pitch REAL DEFAULT 1.0`
  - `tts_provider TEXT DEFAULT 'openai'`
- [ ] Create `tts_connections` table:
  - `id`, `name`, `provider`, `model`, `url`, `api_key`, `voice_list`, `created_at`, `updated_at`
- [ ] Create `tts_audio_cache` table (optional):
  - `id`, `friend_id`, `text_hash`, `audio_data`, `audio_url`, `created_at`, `expires_at`
- [ ] Update migration runner to apply new migration

### 1.2 Backend Service Layer
- [ ] Create `services/ttsService.js`:
  - TTS provider abstraction layer
  - OpenAI TTS implementation
  - Browser TTS fallback implementation
  - Audio file management
  - Caching logic
- [ ] Create `services/ttsConnectionService.js`:
  - TTS connection CRUD operations
  - Voice list management
  - Provider validation
- [ ] Update `server.js` to initialize TTS services

### 1.3 API Endpoints Implementation
- [ ] TTS Connection Management:
  - [ ] `GET /api/tts-connections` - List all TTS connections
  - [ ] `GET /api/tts-connections/:id` - Get specific connection
  - [ ] `POST /api/tts-connections` - Create new connection
  - [ ] `PUT /api/tts-connections/:id` - Update connection
  - [ ] `DELETE /api/tts-connections/:id` - Delete connection
- [ ] Friend TTS Configuration:
  - [ ] `GET /api/friends/:id/tts-config` - Get TTS config
  - [ ] `PUT /api/friends/:id/tts-config` - Update TTS config
  - [ ] `POST /api/friends/:id/test-tts` - Test TTS with sample
- [ ] TTS Synthesis:
  - [ ] `POST /api/tts/synthesize` - Synthesize text to speech
  - [ ] `GET /api/tts/audio/:audioId` - Stream audio file
  - [ ] `GET /api/tts/voices` - List available voices

## Phase 2: Frontend Updates

### 2.1 Friends.html TTS Configuration
- [ ] Add TTS section to friend form:
  - [ ] Toggle switch for "Enable TTS"
  - [ ] Voice selection dropdown (dynamic)
  - [ ] Speed slider (0.5x - 2.0x) with value display
  - [ ] Pitch slider (0.5x - 2.0x) with value display
  - [ ] Provider selection dropdown
  - [ ] "Test Voice" button with sample text
- [ ] Update friend display to show TTS status
- [ ] Add TTS configuration to friend edit modal
- [ ] Implement JavaScript for TTS controls:
  - [ ] Load available voices from API
  - [ ] Update sliders with real-time values
  - [ ] Test button functionality
  - [ ] Save TTS configuration with friend data

### 2.2 Config.html TTS Connection Management
- [ ] Add new section "TTS Connections" after LLM connections
- [ ] Replicate LLM connection UI for TTS:
  - [ ] Add/edit form with provider-specific fields
  - [ ] Connection list with actions (edit, delete, test)
  - [ ] Provider dropdown (OpenAI, Browser, ElevenLabs, Google)
  - [ ] Dynamic form fields based on provider
  - [ ] "Fetch Voices" button for providers that support it
- [ ] Implement JavaScript for TTS connections:
  - [ ] Load and display TTS connections
  - [ ] Handle provider-specific form logic
  - [ ] Test connection functionality
  - [ ] Voice list management

### 2.3 Chat.html TTS Playback Integration
- [ ] Add TTS controls to chat header:
  - [ ] Speaker icon toggle (enable/disable TTS)
  - [ ] Volume slider
  - [ ] Play/pause button
  - [ ] Current voice indicator
- [ ] Update message display for TTS:
  - [ ] Add play button to each assistant message
  - [ ] Visual indicator when TTS is playing
  - [ ] Progress bar for audio playback
  - [ ] Skip/next controls for multi-message conversations
- [ ] Implement TTS playback logic:
  - [ ] Auto-play TTS when friend responds (if enabled)
  - [ ] Queue management for multiple messages
  - [ ] Error handling and fallback
  - [ ] Browser compatibility checks

## Phase 3: Integration & Advanced Features

### 3.1 Chat System Integration
- [ ] Modify `/api/chat` endpoint to include TTS data in response:
  - [ ] Add `ttsAudioUrl` field to chat response
  - [ ] Include voice metadata
  - [ ] Add synthesis duration
- [ ] Update chat frontend to handle TTS responses:
  - [ ] Auto-play TTS audio when received
  - [ ] Handle TTS errors gracefully
  - [ ] Show loading state during synthesis
- [ ] Implement TTS queue system:
  - [ ] Queue messages when TTS is busy
  - [ ] Allow user to skip/stop TTS
  - [ ] Persist queue across page navigation

### 3.2 TTS Provider Implementations
- [ ] OpenAI TTS Provider:
  - [ ] Implement API integration
  - [ ] Handle voice selection (alloy, echo, fable, onyx, nova, shimmer)
  - [ ] Support speed parameter
  - [ ] Error handling and rate limiting
- [ ] Browser TTS Provider:
  - [ ] Implement Web Speech API integration
  - [ ] Voice selection from browser voices
  - [ ] Speed and pitch control
  - [ ] Cross-browser compatibility
- [ ] ElevenLabs Provider (future):
  - [ ] API integration structure
  - [ ] Voice cloning support
  - [ ] Emotion and style parameters
- [ ] Google TTS Provider (future):
  - [ ] API integration structure
  - [ ] Voice selection and SSML support

### 3.3 Performance Optimization
- [ ] Implement audio caching:
  - [ ] Cache frequently used phrases
  - [ ] Hash-based cache invalidation
  - [ ] Cache cleanup scheduler
- [ ] Add audio preloading:
  - [ ] Preload next message audio
  - [ ] Background synthesis for common responses
- [ ] Implement connection pooling for TTS APIs
- [ ] Add compression for audio files

## Phase 4: Testing & Deployment

### 4.1 Unit Testing
- [ ] Test TTS service layer
- [ ] Test API endpoints
- [ ] Test frontend TTS controls
- [ ] Test error scenarios and fallbacks

### 4.2 Integration Testing
- [ ] Test complete TTS flow:
  - [ ] Friend creation with TTS settings
  - [ ] TTS connection configuration
  - [ ] Chat with TTS playback
  - [ ] Multiple provider testing
- [ ] Test browser compatibility:
  - [ ] Chrome, Firefox, Safari
  - [ ] Mobile browser testing
- [ ] Test performance under load

### 4.3 User Acceptance Testing
- [ ] Test with sample conversations
- [ ] Gather feedback on voice quality
- [ ] Test configuration usability
- [ ] Verify error messages are helpful

### 4.4 Deployment Preparation
- [ ] Create deployment checklist
- [ ] Prepare database migration rollback plan
- [ ] Set up monitoring for TTS usage
- [ ] Configure production TTS API keys
- [ ] Update documentation

## Phase 5: Documentation & Maintenance

### 5.1 Documentation
- [ ] Update README with TTS features
- [ ] Create user guide for TTS configuration
- [ ] Document API endpoints
- [ ] Create troubleshooting guide

### 5.2 Monitoring & Analytics
- [ ] Add TTS usage tracking
- [ ] Monitor TTS API costs
- [ ] Track error rates and fallbacks
- [ ] Set up alerts for TTS failures

### 5.3 Future Enhancements
- [ ] Voice cloning/custom voices
- [ ] Emotion and tone control
- [ ] Multi-language support
- [ ] Real-time streaming TTS
- [ ] Offline TTS capability

## Implementation Notes

### Priority Order
1. **Phase 1.1 & 1.2** (Database & Backend Foundation) - Critical path
2. **Phase 1.3** (API Endpoints) - Required for frontend
3. **Phase 2.1 & 2.2** (Configuration UI) - User setup
4. **Phase 2.3 & 3.1** (Chat Integration) - Core functionality
5. **Phase 3.2** (Additional Providers) - Enhanced features
6. **Phase 3.3 & 4** (Optimization & Testing) - Polish

### Dependencies to Install
```bash
npm install openai
# Optional for future providers:
# npm install elevenlabs
# npm install @google-cloud/text-to-speech
```

### File Structure Updates
```
/
├── services/
│   ├── ttsService.js          # Main TTS service
│   ├── ttsConnectionService.js # TTS connection management
│   └── providers/             # TTS provider implementations
│       ├── openaiTTS.js
│       ├── browserTTS.js
│       └── baseProvider.js
├── tts-audio/                 # Generated audio files
│   └── .gitignore             # Ignore audio files
├── migrations/
│   └── 002_add_tts_tables.sql
└── plans/
    ├── tts-system-design.md
    └── tts-system-todo.md
```

### Risk Mitigation
1. **API Key Exposure**: Store keys in database, not code
2. **Cost Control**: Implement usage limits and monitoring
3. **Performance**: Cache aggressively, use background jobs
4. **Browser Support**: Graceful degradation for unsupported features
5. **Error Handling**: Comprehensive fallback strategies

## Success Criteria
- [ ] Users can enable/disable TTS per friend
- [ ] TTS configuration persists across sessions
- [ ] Audio plays within 3 seconds of message receipt
- [ ] Multiple TTS providers supported
- [ ] Graceful fallback when primary provider fails
- [ ] No breaking changes to existing functionality

---
*Last Updated: 2026-02-15*
*Todo Version: 1.0*