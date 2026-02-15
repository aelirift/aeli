# Comprehensive TTS System Design for Aeli.AI

## Executive Summary

This document provides a complete architectural design for the Text-to-Speech (TTS) system integration into the Aeli.AI web application. The system enables AI friends to speak their responses using configurable voices across multiple TTS providers.

## Current State Assessment

### ✅ Already Implemented
1. **Database Schema**: TTS columns in friends table, tts_connections table, tts_audio_cache table
2. **Backend Services**: 
   - `ttsService.js` - Main TTS orchestration service
   - `ttsConnectionService.js` - TTS connection management
   - Provider implementations (OpenAI, Browser)
3. **API Endpoints**: Full CRUD for TTS connections, friend TTS config, synthesis
4. **Frontend Integration**:
   - `friends.html` - TTS configuration per friend
   - `chat.html` - TTS playback controls and auto-play

### ❌ Missing Components
1. **TTS Connection Management UI** in config.html
2. **Additional TTS Providers** beyond OpenAI and Browser
3. **Comprehensive testing** of end-to-end flow

## System Architecture Overview

```mermaid
graph TB
    subgraph "User Interface"
        A[config.html] --> B[TTS Connection Management]
        C[friends.html] --> D[Friend TTS Configuration]
        E[chat.html] --> F[TTS Playback Controls]
    end
    
    subgraph "Backend API"
        B --> G[POST /api/tts-connections]
        B --> H[GET /api/tts-connections]
        D --> I[PUT /api/friends/:id/tts-config]
        F --> J[POST /api/tts/synthesize]
    end
    
    subgraph "Service Layer"
        G --> K[TTS Connection Service]
        I --> L[TTS Service]
        J --> L
    end
    
    subgraph "TTS Providers"
        L --> M[OpenAI TTS]
        L --> N[Browser TTS]
        L --> O[ElevenLabs - Future]
        L --> P[Google TTS - Future]
    end
    
    subgraph "Data Storage"
        K --> Q[(tts_connections table)]
        L --> R[(friends table)]
        L --> S[tts-audio/ directory]
    end
    
    subgraph "Cache Layer"
        L --> T[tts_audio_cache table]
        L --> U[Browser Local Storage]
    end
```

## Core Design Decisions

### 1. Hybrid TTS Approach
- **Primary**: Server-side synthesis for API key security and consistency
- **Fallback**: Browser TTS (Web Speech API) for reliability
- **Caching**: Both server-side and client-side audio caching

### 2. Provider Abstraction Layer
- Unified interface for all TTS providers
- Easy addition of new providers
- Consistent error handling across providers

### 3. User-Centric Configuration
- Per-friend TTS settings (voice, speed, pitch)
- Connection-level provider configuration
- Graceful degradation when providers fail

## TTS Connection Management UI Design

### Key Features
1. **Provider-Specific Forms**: Dynamic field injection based on selected provider
2. **Voice List Management**: Fetch and manage available voices per provider
3. **Connection Testing**: Validate configuration before saving
4. **Consistent UI**: Matches existing LLM connection management patterns

### UI Components

#### 1. Add/Edit Form
```
Connection Name: [___________________]
Provider: [Dropdown: OpenAI, Browser, ElevenLabs*, Google*]
┌─────────────────────────────────────┐
│ Dynamic Fields (based on provider)  │
│ - Model selection                   │
│ - API URL                           │
│ - API Key                           │
└─────────────────────────────────────┘
Voice List Management:
[🔄 Fetch Voices]  [{ } Edit JSON]
┌─────────────────────────────────────┐
│ • Alloy (Neutral voice)             │
│ • Echo (Male voice)                 │
│ • Fable (Female voice)              │
└─────────────────────────────────────┘
[💾 Save] [🧪 Test] [❌ Cancel]
```

#### 2. Connection List
```
┌─────────────────────────────────────┐
│ OpenAI TTS              [🔄] [🧪] [✏️] [🗑️]│
│ └─ Provider: OpenAI • Voices: 6     │
│ └─ Model: tts-1 • URL: api.openai.com│
└─────────────────────────────────────┘
┌─────────────────────────────────────┐
│ Browser TTS             [🔄] [🧪] [✏️] [🗑️]│
│ └─ Provider: Browser • Voices: 7    │
│ └─ Model: browser-default           │
└─────────────────────────────────────┘
```

### Implementation Details

#### HTML Structure
```html
<!-- TTS Connections Section -->
<div class="card">
    <h2>🔊 TTS Connection Management</h2>
    <!-- Form for add/edit -->
    <!-- Connection list display -->
</div>
```

#### JavaScript Architecture
- **Dynamic Form Rendering**: Provider-specific field templates
- **API Integration**: CRUD operations with backend
- **State Management**: Current connection, voice lists, form state
- **Error Handling**: User-friendly error messages and recovery

#### CSS Styling
- Provider-specific badges and colors
- Responsive design for mobile
- Consistent with existing UI patterns

## Integration Points

### 1. With Friends Configuration
- TTS connections appear as options in friends.html voice selection
- Friend TTS settings reference connection IDs
- Validation ensures selected voice exists in connection

### 2. With Chat System
- Auto-play TTS when friend responds (if enabled)
- Playback controls per message
- Queue management for multiple messages
- Error fallback to browser TTS

### 3. With Existing LLM System
- Similar UI patterns to LLM connection management
- Shared API patterns and error handling
- Consistent user experience

## Data Flow

### 1. Connection Creation
```
User Input → Frontend Validation → API Call → Database Insert → UI Update
    ↓           ↓                   ↓           ↓               ↓
Form Fields → Client-side → POST /api/tts- → Save to → Show in
              Validation   connections     tts_connections   connection list
```

### 2. TTS Synthesis
```
Chat Message → Friend TTS Config → Provider Selection → Audio Synthesis → Playback
    ↓               ↓                   ↓                   ↓               ↓
User sends → Check if TTS → Select appropriate → Call provider → Stream audio
message     enabled for    TTS connection      API or use      to browser
            friend         based on config     browser TTS
```

### 3. Voice Fetching
```
Fetch Request → Provider API Call → Voice List Processing → Storage → Display
    ↓               ↓                   ↓                   ↓           ↓
User clicks → Call provider's → Normalize voice → Save JSON to → Show in
Fetch Voices  voices endpoint  data structure   voice_list     voice list
button
```

## Error Handling Strategy

### 1. Connection Level Errors
- **Invalid API Key**: Clear error message with troubleshooting steps
- **Network Issues**: Retry logic with exponential backoff
- **Provider API Changes**: Graceful degradation to browser TTS

### 2. Synthesis Errors
- **Text Too Long**: Automatic truncation with ellipsis
- **Unsupported Voice**: Fallback to default voice
- **Rate Limiting**: Queue and retry later

### 3. User Interface Errors
- **Form Validation**: Real-time feedback
- **Network Timeouts**: User-friendly retry prompts
- **Browser Compatibility**: Feature detection and fallbacks

## Performance Considerations

### 1. Audio Delivery
- **Streaming**: Progressive audio playback
- **Caching**: Server-side and client-side caching
- **Compression**: Optimal audio format selection

### 2. API Efficiency
- **Connection Pooling**: Reuse provider connections
- **Batch Operations**: Bulk voice fetching
- **Lazy Loading**: Load voices on demand

### 3. Frontend Performance
- **Virtual Scrolling**: For large voice lists
- **Debounced Inputs**: Prevent excessive API calls
- **Optimized Rendering**: Minimal DOM updates

## Security Considerations

### 1. API Key Protection
- Never exposed in client-side code
- Encrypted at rest in database
- Transmitted only over HTTPS

### 2. Input Validation
- Sanitize all text before TTS synthesis
- Validate JSON inputs for voice lists
- Prevent injection attacks

### 3. Access Control
- User-specific connection isolation
- Session-based authentication
- Rate limiting per user

## Testing Strategy

### 1. Unit Tests
- Form validation logic
- Provider abstraction layer
- API response handling

### 2. Integration Tests
- End-to-end connection creation
- TTS synthesis flow
- Error handling scenarios

### 3. User Acceptance Tests
- Complete configuration workflow
- Chat with TTS playback
- Cross-browser compatibility

## Deployment Plan

### Phase 1: Backend Readiness
- [ ] Verify all API endpoints are functional
- [ ] Test with sample provider configurations
- [ ] Ensure database migrations are applied

### Phase 2: Frontend Implementation
- [ ] Add TTS connection UI to config.html
- [ ] Integrate with existing friends.html TTS config
- [ ] Test complete user workflow

### Phase 3: Staging Deployment
- [ ] Deploy to staging environment
- [ ] Conduct thorough testing
- [ ] Gather user feedback

### Phase 4: Production Rollout
- [ ] Deploy during low-traffic period
- [ ] Monitor error rates and performance
- [ ] Provide user documentation

## Success Metrics

### Technical Metrics
- **Latency**: < 2 seconds for TTS synthesis
- **Availability**: 99.5% uptime for TTS services
- **Error Rate**: < 2% of TTS requests fail
- **Cache Hit Rate**: > 60% for common phrases

### Business Metrics
- **Adoption Rate**: > 70% of users enable TTS for at least one friend
- **User Satisfaction**: > 4.0/5.0 in post-implementation survey
- **Support Tickets**: < 5% increase related to TTS features
- **Engagement**: Increased chat duration with TTS-enabled friends

## Future Roadmap

### Q2 2026: Enhanced Providers
- ElevenLabs integration for expressive voices
- Google Cloud TTS for multilingual support
- Azure Cognitive Services for enterprise features

### Q3 2026: Advanced Features
- Voice cloning and custom voices
- Emotion and tone control
- Real-time streaming TTS

### Q4 2026: Platform Expansion
- Mobile app TTS integration
- Offline TTS capability
- Voice activity detection

## Risk Mitigation

### Technical Risks
1. **Provider API Changes**: Abstract provider logic for easy updates
2. **Browser Compatibility**: Progressive enhancement and fallbacks
3. **Performance Issues**: Comprehensive caching strategy

### Operational Risks
1. **API Costs**: Usage monitoring and alerts
2. **User Adoption**: Clear documentation and onboarding
3. **Support Load**: Comprehensive error messages and self-help

### Business Risks
1. **Competitive Features**: Regular updates based on user feedback
2. **Market Changes**: Flexible architecture for new providers
3. **Regulatory Compliance**: Data privacy and usage compliance

## Conclusion

The TTS system design provides a robust, scalable architecture for integrating text-to-speech capabilities into the Aeli.AI platform. By leveraging a provider-agnostic approach with strong fallback mechanisms, the system ensures reliability while maintaining flexibility for future enhancements.

The user experience is designed to be intuitive, with consistent patterns across configuration, friend management, and chat interfaces. The implementation plan provides clear steps for development, testing, and deployment, minimizing risk while maximizing value delivery.

This comprehensive design addresses all aspects of the TTS system, from database schema to user interface, ensuring a cohesive and effective implementation that enhances the overall Aeli.AI experience.

---

*Design Document Version: 2.0*
*Last Updated: 2026-02-15*
*Status: Approved for Implementation*

## Appendices

### Appendix A: API Reference
See `server.js` lines 1091-1284 for complete TTS API documentation.

### Appendix B: Database Schema
See `migrations/002_add_tts_tables.sql` for table definitions.

### Appendix C: File Structure
```
/
├── services/
│   ├── ttsService.js
│   ├── ttsConnectionService.js
│   └── providers/
│       ├── baseProvider.js
│       ├── openaiTTS.js
│       └── browserTTS.js
├── tts-audio/
│   └── .gitignore
├── migrations/
│   └── 002_add_tts_tables.sql
└── plans/
    ├── tts-system-design.md
    ├── tts-system-todo.md
    ├── tts-connection-ui-design.md
    ├── tts-connection-ui-implementation.md
    └── tts-system-comprehensive-design.md
```

### Appendix D: Dependencies
```json
{
  "dependencies": {
    "openai": "^4.0.0"
  }
}
```

### Appendix E: Team Responsibilities
- **Backend Team**: API endpoints, service layer, provider integrations
- **Frontend Team**: UI implementation, user experience, testing
- **DevOps Team**: Deployment, monitoring, performance optimization
- **QA Team**: Testing, validation, user acceptance testing