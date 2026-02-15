-- Migration 001: Add Memory System Tables and Columns
-- Created: 2026-02-15
-- Purpose: Implement memory storage system for friends

-- Add new columns to friends table for personality focus
ALTER TABLE friends ADD COLUMN personality_traits TEXT;
ALTER TABLE friends ADD COLUMN caring_level INTEGER DEFAULT 5;

-- Create memories table for storing friend-user interactions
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

-- Create indexes for efficient memory retrieval
CREATE INDEX idx_memories_friend_id ON memories(friend_id);
CREATE INDEX idx_memories_key ON memories(memory_key);
CREATE INDEX idx_memories_last_accessed ON memories(last_accessed);
CREATE INDEX idx_memories_type ON memories(memory_type);

-- Create conversations table for tracking conversation history
CREATE TABLE conversations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    friend_id INTEGER NOT NULL,
    user_message TEXT NOT NULL,
    friend_response TEXT NOT NULL,
    memory_extracted BOOLEAN DEFAULT FALSE,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (friend_id) REFERENCES friends(id) ON DELETE CASCADE
);

-- Create index for conversation lookups
CREATE INDEX idx_conversations_friend_id ON conversations(friend_id);
CREATE INDEX idx_conversations_created_at ON conversations(created_at);

-- Migration metadata table for tracking applied migrations
CREATE TABLE IF NOT EXISTS migrations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    version TEXT NOT NULL UNIQUE,
    applied_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    description TEXT
);

-- Record this migration
INSERT INTO migrations (version, description) VALUES ('001', 'Add memory system tables and personality columns');