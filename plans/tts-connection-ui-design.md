# TTS Connection Management UI Design for config.html

## Overview
This document outlines the architectural design for adding Text-to-Speech (TTS) connection management to the config.html page. The design will mirror the existing LLM connection management UI but with TTS-specific fields and functionality.

## Current State Analysis
- **config.html**: Currently only manages LLM connections
- **Backend API**: TTS connection endpoints already implemented (`/api/tts-connections/*`)
- **Database**: `tts_connections` table already exists with appropriate schema
- **Providers**: OpenAI and Browser TTS providers already implemented

## Design Goals
1. **Consistent UI**: Match the look and feel of existing LLM connection management
2. **Provider-Specific Fields**: Dynamic form fields based on selected TTS provider
3. **Voice Management**: Ability to fetch and manage available voices for each provider
4. **Connection Testing**: Test functionality for TTS connections
5. **Seamless Integration**: Work with existing TTS system architecture

## UI Component Design

### 1. Page Layout Structure
```
config.html
├── Existing LLM Connection Section
└── NEW: TTS Connection Section
    ├── Add/Edit Form
    │   ├── Connection Name
    │   ├── Provider Selection (dropdown)
    │   ├── Dynamic Fields (based on provider)
    │   ├── Voice List Management
    │   └── Action Buttons
    └── Connection List
        ├── Connection Cards
        │   ├── Connection Details
        │   ├── Provider Badge
        │   ├── Voice Count
        │   └── Action Buttons (Edit, Delete, Test, Fetch Voices)
        └── Empty State
```

### 2. Form Field Specifications

#### Common Fields (All Providers):
- **Connection Name**: Text input (required)
- **Provider**: Dropdown with options:
  - `openai` - OpenAI TTS
  - `browser` - Browser TTS (Web Speech API)
  - `elevenlabs` - ElevenLabs TTS (future)
  - `google` - Google Cloud TTS (future)
  - `azure` - Azure Cognitive Services TTS (future)

#### Provider-Specific Fields:

##### OpenAI TTS:
- **Model**: Dropdown with `tts-1` and `tts-1-hd`
- **API URL**: Text input (default: `https://api.openai.com/v1/audio/speech`)
- **API Key**: Password input (required)
- **Voice List**: Auto-fetched or manual JSON input

##### Browser TTS:
- **Model**: Read-only field showing `browser-default`
- **API URL**: Hidden/disabled (not applicable)
- **API Key**: Hidden/disabled (not applicable)
- **Voice List**: Auto-populated with browser defaults

##### ElevenLabs TTS (Future):
- **Model**: Dropdown with available models
- **API URL**: Text input (default: `https://api.elevenlabs.io/v1/text-to-speech`)
- **API Key**: Password input (required)
- **Voice ID**: Text input or dropdown
- **Stability**: Slider (0.0 - 1.0)
- **Similarity Boost**: Slider (0.0 - 1.0)

##### Google TTS (Future):
- **Language Code**: Dropdown (e.g., `en-US`, `en-GB`)
- **Voice Name**: Dropdown or text input
- **API Key**: Password input (required)
- **Speaking Rate**: Slider (0.25 - 4.0)
- **Pitch**: Slider (-20.0 - 20.0)

### 3. Dynamic Form Behavior

```mermaid
graph TD
    A[User selects provider] --> B{Provider Type}
    B --> C[OpenAI]
    B --> D[Browser]
    B --> E[ElevenLabs]
    B --> F[Google]
    
    C --> G[Show API URL field]
    C --> H[Show API Key field]
    C --> I[Show Model dropdown]
    C --> J[Show Fetch Voices button]
    
    D --> K[Hide API fields]
    D --> L[Show browser info message]
    
    E --> M[Show ElevenLabs-specific fields]
    F --> N[Show Google-specific fields]
    
    J --> O[Fetch voices from API]
    O --> P[Populate voice list]
    P --> Q[Enable voice selection]
```

### 4. Voice List Management

#### Display Format:
```json
{
  "voices": [
    {
      "id": "alloy",
      "name": "Alloy",
      "description": "Neutral, balanced voice",
      "gender": "neutral",
      "language": "en-US"
    }
  ]
}
```

#### UI Components:
- **Voice Count Badge**: Shows number of available voices
- **Fetch Voices Button**: Calls `/api/tts-connections/:id/voices` endpoint
- **Voice Preview**: Optional play button for voice samples
- **Manual JSON Editor**: Advanced users can edit voice list directly

### 5. Connection Card Design

Each connection card will display:
- **Provider Icon**: Visual indicator of provider type
- **Connection Name**: Primary identifier
- **Provider Badge**: Colored tag showing provider name
- **Voice Count**: Number of available voices
- **Last Tested**: Timestamp of last successful test
- **Action Buttons**:
  - **Edit**: Open edit form
  - **Delete**: Confirm and delete
  - **Test**: Test connection functionality
  - **Fetch Voices**: Refresh voice list

## Implementation Details

### 1. HTML Structure Updates

Add to config.html after LLM connections section:

```html
<!-- TTS Connections Section -->
<div class="card">
    <h2 id="tts-form-title">🔊 Add New TTS Connection</h2>
    <form id="tts-connection-form">
        <input type="hidden" id="tts-edit-id" value="">
        
        <div class="form-row">
            <div class="form-group">
                <label for="tts-name">Connection Name *</label>
                <input type="text" id="tts-name" placeholder="e.g., OpenAI TTS" required>
            </div>
            <div class="form-group">
                <label for="tts-provider">Provider *</label>
                <select id="tts-provider" required>
                    <option value="">Select provider...</option>
                    <option value="openai">OpenAI TTS</option>
                    <option value="browser">Browser TTS (Built-in)</option>
                    <option value="elevenlabs">ElevenLabs (Future)</option>
                    <option value="google">Google TTS (Future)</option>
                </select>
            </div>
        </div>

        <!-- Dynamic fields container -->
        <div id="tts-provider-fields">
            <!-- Fields will be injected here based on provider selection -->
        </div>

        <!-- Voice list management -->
        <div id="tts-voice-management" class="hidden">
            <div class="form-group">
                <label>Voice List</label>
                <div id="tts-voice-list-info">
                    <p>No voices loaded. Click "Fetch Voices" to load available voices.</p>
                </div>
                <div style="display: flex; gap: 1rem; margin-top: 1rem;">
                    <button type="button" class="btn btn-info" id="fetch-voices-btn">
                        🔄 Fetch Voices
                    </button>
                    <button type="button" class="btn btn-secondary" id="edit-voices-json-btn">
                        { } Edit JSON
                    </button>
                </div>
                <textarea id="tts-voice-list-json" class="hidden" rows="6" placeholder='[{"id": "voice1", "name": "Voice 1"}]'></textarea>
            </div>
        </div>

        <div style="display: flex; gap: 1rem; margin-top: 1.5rem;">
            <button type="submit" class="btn btn-primary" id="tts-submit-btn">
                💾 Save TTS Connection
                <span class="loading hidden" id="tts-submit-loading"></span>
            </button>
            <button type="button" class="btn btn-secondary hidden" id="tts-cancel-btn">❌ Cancel</button>
            <button type="button" class="btn btn-info" id="tts-test-btn">
                🧪 Test Connection
            </button>
        </div>
    </form>
</div>

<!-- TTS Connections List -->
<div class="card">
    <h2>🔊 TTS Connections</h2>
    <div id="tts-connections-list" class="connections-list">
        <!-- TTS connections will be loaded here -->
    </div>
</div>
```

### 2. JavaScript Architecture

#### Core Functions:
1. **`loadTTSConnections()`** - Fetch and display TTS connections
2. **`renderTTSConnections(connections)`** - Render connection cards
3. **`setupProviderFields(provider)`** - Dynamic form field injection
4. **`fetchVoices(connectionId)`** - Fetch voices from API
5. **`testTTSConnection(connectionId)`** - Test connection functionality
6. **`saveTTSConnection()`** - Save/update TTS connection

#### Provider Field Templates:
```javascript
const providerTemplates = {
    openai: `
        <div class="form-group">
            <label for="tts-model">Model *</label>
            <select id="tts-model" required>
                <option value="tts-1">tts-1 (Standard)</option>
                <option value="tts-1-hd">tts-1-hd (HD Quality)</option>
            </select>
        </div>
        <div class="form-group">
            <label for="tts-url">API URL *</label>
            <input type="url" id="tts-url" value="https://api.openai.com/v1/audio/speech" required>
        </div>
        <div class="form-group">
            <label for="tts-api-key">API Key *</label>
            <input type="password" id="tts-api-key" placeholder="sk-..." required>
        </div>
    `,
    browser: `
        <div class="form-group">
            <label for="tts-model">Model</label>
            <input type="text" id="tts-model" value="browser-default" readonly>
        </div>
        <div class="form-group">
            <div style="background: #f0f9ff; padding: 1rem; border-radius: 8px; border-left: 4px solid #3498db;">
                <p style="margin: 0; color: #2c3e50;">
                    <strong>ℹ️ Browser TTS Information</strong><br>
                    Uses the browser's built-in Web Speech API. No API key required.
                    Voice selection depends on user's system and browser.
                </p>
            </div>
        </div>
    `,
    // Future providers...
};
```

### 3. CSS Additions

Add to existing config.html styles:

```css
/* TTS Connection Specific Styles */
.provider-badge {
    display: inline-block;
    padding: 0.2rem 0.6rem;
    border-radius: 12px;
    font-size: 0.75rem;
    font-weight: 600;
    text-transform: uppercase;
}

.provider-badge.openai {
    background: #74b9ff;
    color: white;
}

.provider-badge.browser {
    background: #00b894;
    color: white;
}

.provider-badge.elevenlabs {
    background: #fd79a8;
    color: white;
}

.provider-badge.google {
    background: #fdcb6e;
    color: #333;
}

.voice-count {
    display: inline-flex;
    align-items: center;
    gap: 0.3rem;
    background: rgba(102, 126, 234, 0.1);
    color: #667eea;
    padding: 0.2rem 0.6rem;
    border-radius: 12px;
    font-size: 0.75rem;
}

.connection-status {
    display: inline-flex;
    align-items: center;
    gap: 0.3rem;
    font-size: 0.75rem;
}

.status-dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    display: inline-block;
}

.status-dot.success {
    background: #27ae60;
}

.status-dot.error {
    background: #e74c3c;
}

.status-dot.unknown {
    background: #95a5a6;
}

/* Voice list styles */
.voice-list {
    max-height: 200px;
    overflow-y: auto;
    border: 1px solid #e0e0e0;
    border-radius: 8px;
    padding: 0.5rem;
    margin-top: 0.5rem;
}

.voice-item {
    padding: 0.5rem;
    border-bottom: 1px solid #f0f0f0;
    display: flex;
    justify-content: space-between;
    align-items: center;
}

.voice-item:last-child {
    border-bottom: none;
}

.voice-info {
    flex: 1;
}

.voice-name {
    font-weight: 600;
    color: #333;
}

.voice-description {
    font-size: 0.8rem;
    color: #666;
}

.voice-preview-btn {
    background: none;
    border: 1px solid #667eea;
    color: #667eea;
    padding: 0.2rem 0.5rem;
    border-radius: 4px;
    cursor: pointer;
    font-size: 0.8rem;
}

.voice-preview-btn:hover {
    background: #667eea;
    color: white;
}
```

## Integration Points

### 1. Backend API Integration
- Use existing `/api/tts-connections/*` endpoints
- Voice fetching: `/api/tts-connections/:id/voices`
- Connection testing: `/api/tts-connections/:id/test`

### 2. Frontend-Backend Data Flow
```
Frontend Event → API Call → Backend Processing → UI Update
1. Form Submit → POST/PUT /api/tts-connections → Save to DB → Reload list
2. Fetch Voices → GET /api/tts-connections/:id/voices → Call provider API → Update voice list
3. Test Connection → GET /api/tts-connections/:id/test → Validate config → Show result
4. Delete → DELETE /api/tts-connections/:id → Remove from DB → Remove card
```

### 3. Error Handling Strategy
- **Form Validation**: Client-side validation before submission
- **API Error Handling**: Graceful error messages for failed API calls
- **Provider Errors**: Specific error messages for provider API failures
- **Fallback Behavior**: Default to browser TTS if configured provider fails

## User Experience Flow

### 1. Adding a New TTS Connection
```
1. User navigates to Config page
2. Scrolls to TTS Connections section
3. Clicks "Add New TTS Connection"
4. Selects provider from dropdown
5. Form dynamically shows provider-specific fields
6. User fills in required information
7. (Optional) Clicks "Fetch Voices" to load available voices
8. Clicks "Test Connection" to verify configuration
9. Clicks "Save TTS Connection"
10. New connection appears in the list
```

### 2. Editing an Existing Connection
```
1. User clicks "Edit" on a connection card
2. Form populates with existing data
3. User makes changes
4. (Optional) Re-fetches voices if provider/credentials changed
5. Tests connection
6. Saves changes
```

### 3. Testing a Connection
```
1. User clicks "Test" on connection card
2. UI shows "Testing..." state
3. Backend calls provider API with test request
4. Result displayed:
   - Success: "Connection successful" with voice count
   - Failure: Error message with troubleshooting tips
```

## Accessibility Considerations

1. **Keyboard Navigation**: All interactive elements should be keyboard accessible
2. **Screen Readers**: Proper ARIA labels for dynamic form fields
3. **Color Contrast**: Meet WCAG 2.1 AA standards
4. **Focus Management**: Logical tab order and focus indicators
5. **Error Announcements**: ARIA live regions for dynamic error messages

## Performance Considerations

1. **Lazy Loading**: Voice lists loaded on demand, not on page load
2. **Caching**: Cache voice lists locally to reduce API calls
3. **Debouncing**: Debounce voice fetching requests
4. **Optimized Rendering**: Virtual scrolling for large voice lists
5. **Bundle Size**: Keep JavaScript minimal and focused

## Testing Strategy

### 1. Unit Tests
- Form validation logic
- Dynamic field injection
- API response handling
- Error state management

### 2. Integration Tests
- End-to-end form submission
- Provider switching behavior
- Voice fetching functionality
- Connection testing flow

### 3. Browser Compatibility
- Chrome, Firefox, Safari latest versions
- Mobile browser testing
- Screen reader compatibility

## Success Metrics

1. **Usability**: Users can add TTS connection in < 2 minutes
2. **Reliability**: 95% successful connection tests
3. **Performance**: Voice lists load in < 3 seconds
4. **Adoption**: > 80% of users configure at least one TTS connection
5. **Error Rate**: < 5% form submission failures

## Future Enhancements

1. **Voice Preview**: Play sample of each voice directly in UI
2. **Bulk Operations**: Import/export multiple connections
3. **Connection Templates**: Pre-configured templates for common providers
4. **Usage Analytics**: Track which voices are most popular
5. **Voice Cloning**: UI for custom voice creation/upload

## Implementation Timeline

### Phase 1: Core UI (Week 1)
- HTML structure and basic CSS
- JavaScript framework for dynamic forms
- Integration with existing API endpoints

### Phase 2: Advanced Features (Week 2)
- Voice list management
- Connection testing UI
- Error handling and validation

### Phase 3: Polish & Testing (Week 3)
- Accessibility improvements
- Performance optimizations
- Cross-browser testing
- User acceptance testing

## Dependencies

1. **Existing Backend**: TTS connection API endpoints must be functional
2. **Provider APIs**: OpenAI, Browser TTS APIs must be accessible
3. **Browser Support**: Web Speech API for browser TTS
4. **JavaScript Libraries**: None required (vanilla JS)

## Risk Mitigation

1. **Provider API Changes**: Abstract provider-specific logic for easy updates
2. **Browser Compatibility**: Feature detection and graceful degradation
3. **API Key Security**: Never log or expose API keys in client-side code
4. **Performance Issues**: Implement pagination for large voice lists
5. **User Errors**: Comprehensive validation and helpful error messages

---

*Design Version: 1.0*
*Last Updated: 2026-02-15*
*Status: Ready for Implementation*