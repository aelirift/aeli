# Memory System Implementation Todo List

## Phase 1: Database Schema Migration

### 1.1 Create Migration Script
- [ ] Create `migrations/001_add_memory_tables.sql`
- [ ] Add `memories` table with proper indexes
- [ ] Add `conversations` table (optional)
- [ ] Add `personality_traits` column to `friends` table
- [ ] Add `caring_level` column to `friends` table (default: 5)

### 1.2 Update Database Initialization
- [ ] Modify `initDatabase()` in `server.js` to create new tables
- [ ] Add migration version tracking
- [ ] Implement rollback capability

### 1.3 Data Migration
- [ ] Create script to extract personality traits from existing persona
- [ ] Set default caring_level based on persona analysis
- [ ] Test migration with backup database

## Phase 2: Core Memory Storage API

### 2.1 Memory CRUD Endpoints
- [ ] `POST /api/friends/:id/memories` - Create memory
- [ ] `GET /api/friends/:id/memories` - List memories
- [ ] `GET /api/friends/:id/memories/:memoryId` - Get single memory
- [ ] `PUT /api/friends/:id/memories/:memoryId` - Update memory
- [ ] `DELETE /api/friends/:id/memories/:memoryId` - Delete memory

### 2.2 Memory Search Endpoint
- [ ] `GET /api/friends/:id/memories/search` - Search by keywords
- [ ] Implement keyword extraction from query
- [ ] Add relevance scoring algorithm
- [ ] Add pagination support

### 2.3 Database Helper Functions
- [ ] Create `memoryService.js` module
- [ ] Implement memory storage with deduplication
- [ ] Implement memory retrieval with recency weighting
- [ ] Add memory access tracking (last_accessed, access_count)

## Phase 3: Memory Extraction System

### 3.1 LLM Integration for Extraction
- [ ] Create `memoryExtractor.js` module
- [ ] Design extraction prompt template
- [ ] Implement confidence scoring
- [ ] Add extraction result validation

### 3.2 Extraction Trigger Logic
- [ ] Determine when to trigger extraction (every N messages, on specific triggers)
- [ ] Implement async extraction to not block responses
- [ ] Add extraction result caching

### 3.3 Memory Types Classification
- [ ] Implement memory type categorization (factual, emotional, preference)
- [ ] Add type-specific storage rules
- [ ] Create type-based retrieval filters

## Phase 4: Enhanced Chat Integration

### 4.1 Memory-Enhanced Chat Endpoint
- [ ] Create `POST /api/chat/enhanced` endpoint
- [ ] Integrate memory retrieval before LLM call
- [ ] Format memories for system prompt
- [ ] Maintain backward compatibility with existing `/api/chat`

### 4.2 Context Integration
- [ ] Design enhanced system prompt template
- [ ] Implement persona-first ordering for cache optimization
- [ ] Add memory context formatting
- [ ] Integrate caring behavior based on caring_level

### 4.3 Conversation Tracking
- [ ] Store conversation history (optional)
- [ ] Link memories to source conversations
- [ ] Add conversation cleanup policy

## Phase 5: Personality Focus Enhancement

### 5.1 Personality Traits Management
- [ ] Update friends API to handle personality_traits
- [ ] Create personality traits extraction from persona
- [ ] Add personality traits to UI (friends.html)

### 5.2 Skills Deprecation
- [ ] Mark skills as deprecated in UI
- [ ] Keep skills column for backward compatibility
- [ ] Update documentation

### 5.3 Caring Behavior Implementation
- [ ] Implement caring_level influence on responses
- [ ] Add caring response patterns
- [ ] Create caring behavior configuration

## Phase 6: Performance Optimization

### 6.1 Database Optimization
- [ ] Review and optimize all memory-related queries
- [ ] Implement connection pooling
- [ ] Add query performance monitoring

### 6.2 Caching Strategy
- [ ] Implement memory cache for frequently accessed memories
- [ ] Add cache invalidation logic
- [ ] Monitor cache hit rates

### 6.3 Async Processing
- [ ] Implement message queue for memory extraction
- [ ] Add batch processing for efficiency
- [ ] Monitor async task completion

## Phase 7: Testing & Validation

### 7.1 Unit Tests
- [ ] Test memory storage/retrieval functions
- [ ] Test extraction algorithm
- [ ] Test relevance scoring

### 7.2 Integration Tests
- [ ] Test enhanced chat endpoint
- [ ] Test memory extraction integration
- [ ] Test database migrations

### 7.3 Performance Tests
- [ ] Test with simulated load
- [ ] Measure response time impact
- [ ] Monitor memory usage

## Phase 8: Deployment & Monitoring

### 8.1 Feature Flags
- [ ] Add feature flag for memory system
- [ ] Implement gradual rollout
- [ ] Add kill switch

### 8.2 Monitoring
- [ ] Add metrics for memory operations
- [ ] Monitor extraction success rate
- [ ] Track user satisfaction

### 8.3 Documentation
- [ ] Update API documentation
- [ ] Create user guide for memory features
- [ ] Document migration procedures

## Immediate Next Actions

1. **Review Design**: Get approval on architectural design
2. **Start Phase 1**: Begin database migration implementation
3. **Create Test Data**: Set up test environment with sample conversations
4. **Implement Core APIs**: Build memory storage and retrieval first

## Dependencies

- **Node.js**: Already in use
- **SQLite**: Already in use  
- **LLM API**: Existing connection system
- **No new external dependencies required**

## Risk Areas

1. **LLM Extraction Cost**: Implement usage limits and monitoring
2. **Database Growth**: Add archiving strategy for old memories
3. **Response Latency**: Optimize with caching and async processing
4. **Memory Accuracy**: Implement user correction mechanism

## Success Criteria

- Memory system operational without breaking existing chat
- Memories successfully extracted and retrieved
- Response time increase < 100ms
- User satisfaction with caring behavior improvement