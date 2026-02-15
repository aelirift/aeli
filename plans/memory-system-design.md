# Aeli.AI Friends Memory System - Architectural Design

## Current System Analysis

### Database Schema (Current)
- **friends table**: id, name, persona, skills, signature, is_default, created_at, updated_at
- **connections table**: id, name, model, url, api_key, created_at, updated_at
- **No memory storage currently**

### Chat Flow (Current)
1. User selects friend and connection
2. System sends friend persona + skills to LLM as system prompt
3. LLM responds with friend's personality
4. Signature is generated based on persona

## New Requirements Analysis

### Core Requirements
1. **Focus on personality over skills** - Shift emphasis from skills to personality traits
2. **Memory System** - Store important information from conversations
3. **Memory Extraction** - LLM identifies and extracts key information
4. **Memory Storage** - Store summarized/key essence information
5. **Memory Retrieval** - Search memories for relevant context
6. **Context Integration** - Send memories + persona to LLM (persona first for cache optimization)
7. **Caring Behavior** - Friends should exhibit more caring behavior

## Proposed Architecture

### 1. Database Schema Updates

#### New Tables

**memories table**
```sql
CREATE TABLE memories (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    friend_id INTEGER NOT NULL,
    memory_key TEXT NOT NULL,           -- e.g., "birthday", "favorite_color"
    memory_value TEXT NOT NULL,         -- e.g., "1/1/2001", "blue"
    memory_type TEXT NOT NULL,          -- 'factual', 'emotional', 'preference'
    confidence_score REAL DEFAULT 1.0,  -- LLM confidence in extraction (0.0-1.0)
    source_context TEXT,                -- Original conversation snippet
    last_accessed DATETIME DEFAULT CURRENT_TIMESTAMP,
    access_count INTEGER DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (friend_id) REFERENCES friends(id) ON DELETE CASCADE
);

CREATE INDEX idx_memories_friend_id ON memories(friend_id);
CREATE INDEX idx_memories_key ON memories(memory_key);
CREATE INDEX idx_memories_last_accessed ON memories(last_accessed);
```

**conversations table** (Optional - for tracking conversation history)
```sql
CREATE TABLE conversations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    friend_id INTEGER NOT NULL,
    user_message TEXT NOT NULL,
    friend_response TEXT NOT NULL,
    memory_extracted BOOLEAN DEFAULT FALSE,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (friend_id) REFERENCES friends(id) ON DELETE CASCADE
);
```

#### Friends Table Updates
- Add `personality_traits` column (JSON/text) to store personality-focused attributes
- Keep `skills` column for backward compatibility but deprecate in UI
- Add `caring_level` column (INTEGER 1-10) to control caring behavior intensity

### 2. Memory Extraction Algorithm

#### Flow Diagram
```mermaid
graph TD
    A[User Message] --> B[LLM Processing]
    B --> C{Memory Extraction Needed?}
    C -->|Yes| D[Extract Key Information]
    C -->|No| E[Generate Response]
    D --> F[Store in Memory DB]
    F --> E
    E --> G[Return Response]
    
    H[Retrieve Relevant Memories] --> B
```

#### Extraction Process
1. **Trigger Detection**: After each conversation turn, analyze if memory-worthy information was shared
2. **LLM Extraction Prompt**: Use specialized prompt to extract structured information
3. **Confidence Scoring**: LLM provides confidence score for each extraction
4. **Deduplication**: Check existing memories to avoid duplicates
5. **Storage**: Store with metadata (timestamp, confidence, source context)

#### Extraction Prompt Template
```
You are a memory extraction assistant. Extract key information from the conversation that should be remembered for future interactions.

Conversation:
User: {user_message}
Friend: {friend_response}

Extract any:
1. Personal facts (birthday, location, occupation)
2. Preferences (likes, dislikes, favorites)
3. Emotional states (mood, concerns, excitement)
4. Important events mentioned

Format as JSON array:
[
  {
    "key": "category_fact_name",
    "value": "extracted_value",
    "type": "factual|emotional|preference",
    "confidence": 0.0-1.0
  }
]
```

### 3. Memory Storage & Retrieval System

#### Storage Strategy
- **Key-Value Store**: Simple key-value pairs for efficient lookup
- **Hierarchical Keys**: Use dot notation for organization (e.g., "personal.birthday", "preferences.food.favorite")
- **Versioning**: Allow memory updates with version tracking
- **TTL Optional**: Consider time-based expiration for certain memory types

#### Retrieval Algorithm
1. **Keyword Extraction**: Extract keywords from current conversation
2. **Semantic Search**: Use embeddings for similarity search (future enhancement)
3. **Recency Weighting**: Prioritize recently accessed memories
4. **Relevance Scoring**: Combine multiple factors:
   - Keyword match score
   - Recency score (last_accessed)
   - Access frequency score
   - Confidence score

#### Retrieval SQL Query
```sql
SELECT memory_key, memory_value, memory_type, confidence_score
FROM memories 
WHERE friend_id = ? 
  AND (
    memory_key LIKE ? 
    OR memory_key IN (SELECT key FROM extracted_keywords)
    OR source_context LIKE ?
  )
ORDER BY 
  (CASE WHEN memory_key LIKE ? THEN 1 ELSE 0 END) * 3 +
  (julianday('now') - julianday(last_accessed)) * 0.1 +
  confidence_score * 2 DESC
LIMIT 10;
```

### 4. Context Integration

#### Enhanced System Prompt
```
Your name is {friend_name}. 

PERSONALITY TRAITS:
{personality_traits}

MEMORIES ABOUT OUR CONVERSATIONS:
{relevant_memories_formatted}

CURRENT CONTEXT:
{current_conversation_context}

Always stay in character and respond as {friend_name} would. Be caring and attentive to the user's needs, especially referencing our past conversations when relevant.
```

#### Optimization for Cache Hits
- Persona comes first in prompt (most static)
- Memories inserted after persona (semi-static)
- Current context last (most dynamic)
- This ordering maximizes LLM caching efficiency

### 5. API Endpoints Design

#### New Endpoints

**POST /api/friends/:id/memories** - Extract and store memories
```json
{
  "userMessage": "My birthday is January 1st, 2001",
  "friendResponse": "That's great! I'll remember that."
}
```

**GET /api/friends/:id/memories** - Retrieve memories
```json
{
  "query": "birthday", // optional
  "limit": 10,
  "types": ["factual", "emotional"] // optional filter
}
```

**GET /api/friends/:id/memories/search** - Search memories
```json
{
  "keywords": ["birthday", "celebration"],
  "threshold": 0.7
}
```

**PUT /api/friends/:id/memories/:memoryId** - Update memory
```json
{
  "memory_value": "Updated value",
  "confidence_score": 0.9
}
```

**DELETE /api/friends/:id/memories/:memoryId** - Remove memory

**POST /api/chat/enhanced** - Enhanced chat with memory
```json
{
  "connectionId": 1,
  "friendId": 1,
  "message": "What's my birthday?",
  "enableMemory": true
}
```

### 6. Database Migration Strategy

#### Phase 1: Schema Migration
1. Create new tables (memories, conversations)
2. Add new columns to friends table (personality_traits, caring_level)
3. Backfill personality_traits from existing persona field

#### Phase 2: Data Migration
1. Extract personality traits from existing persona descriptions
2. Generate initial caring_level based on persona analysis
3. Create migration script with rollback capability

#### Phase 3: Feature Flag
1. Add feature flag for memory system
2. Gradual rollout to test performance
3. Monitor database growth and query performance

### 7. Performance Considerations

#### Database Optimization
- **Indexing**: Strategic indexes on friend_id, memory_key, last_accessed
- **Partitioning**: Consider partitioning by friend_id for large datasets
- **Archiving**: Move old/infrequently accessed memories to archive table

#### LLM Cost Optimization
- **Batch Extraction**: Process multiple turns together
- **Confidence Threshold**: Only store high-confidence memories
- **Deduplication**: Avoid redundant extractions

#### Real-time Performance
- **Caching**: Cache frequently accessed memories in Redis/Memory
- **Async Processing**: Memory extraction can be async to not block response
- **Pagination**: Limit memory retrieval to most relevant 5-10 items

### 8. Caring Behavior Implementation

#### Personality Enhancement
- Add "caring" as a personality trait dimension
- Scale responses based on caring_level (1-10)
- Implement caring response patterns:
  - Level 1-3: Basic empathy
  - Level 4-7: Active listening and follow-up questions
  - Level 8-10: Proactive care, remembering details, emotional support

#### Memory-Driven Caring
- Reference past conversations naturally
- Ask follow-up questions about previously mentioned topics
- Express genuine interest in user's wellbeing

## Implementation Roadmap

### Phase 1: Foundation (Week 1)
1. Database schema migration
2. Basic memory storage/retrieval API
3. Simple keyword-based memory search

### Phase 2: Extraction (Week 2)
1. LLM memory extraction integration
2. Confidence scoring system
3. Deduplication logic

### Phase 3: Integration (Week 3)
1. Enhanced chat endpoint with memory
2. Context integration in system prompts
3. Caring behavior implementation

### Phase 4: Optimization (Week 4)
1. Performance tuning
2. Caching implementation
3. Monitoring and analytics

## Risk Mitigation

### Technical Risks
1. **Database Performance**: Implement indexing and query optimization from start
2. **LLM Cost**: Set usage limits and monitor extraction frequency
3. **Data Quality**: Implement validation and cleanup routines

### User Experience Risks
1. **Memory Accuracy**: Confidence scoring and user correction mechanism
2. **Privacy Concerns**: Clear data usage policy and opt-out options
3. **Response Latency**: Async processing and caching strategies

## Success Metrics
- Memory recall accuracy (>80%)
- User satisfaction with caring behavior
- Response time impact (<100ms increase)
- Memory extraction precision/recall

## Next Steps
1. Review and approve this design
2. Begin implementation in Code mode
3. Create test data and validation suite
4. Deploy with feature flags for gradual rollout