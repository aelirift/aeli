# Services Module

This directory contains the core services for the Aeli.AI memory system.

## Files

- **memoryService.js** - Core memory storage and retrieval operations
- **memoryExtractor.js** - LLM-based memory extraction from conversations

## Usage

```javascript
const MemoryService = require('./services/memoryService');
const MemoryExtractor = require('./services/memoryExtractor');

// Initialize with database connection
const memoryService = new MemoryService(db);
const memoryExtractor = new MemoryExtractor(db);
```

## Memory Types

- **factual** - Objective facts (birthday, location, occupation)
- **emotional** - Feelings and moods
- **preference** - Likes, dislikes, favorites
- **goal** - Objectives and aspirations

## Memory Extraction

The extractor uses LLM prompts to analyze conversations and extract key information.
See [`memoryExtractor.js`](memoryExtractor.js) for extraction prompt templates.