-- Migration 006: Add Conversation Memory and Short-Term Memory System
-- Created: 2026-02-16
-- Purpose: Implement conversation memory (30 verbatim + 70 summary) and short-term memory with context tags

-- Add summary column to conversations table
ALTER TABLE conversations ADD COLUMN summary TEXT;

-- Add turn number and is_summary columns for conversation tracking
ALTER TABLE conversations ADD COLUMN turn_number INTEGER DEFAULT 0;
ALTER TABLE conversations ADD COLUMN is_summary BOOLEAN DEFAULT FALSE;

-- Create short_term_memories table for key-value memories with context tags
CREATE TABLE short_term_memories (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    friend_id INTEGER NOT NULL,
    memory_key TEXT NOT NULL,           -- e.g., "user:name", "user:preference"
    context_tags TEXT NOT NULL,         -- JSON array of context tags: ["user", "name"]
    memory_content TEXT NOT NULL,       -- The actual memory content
    enforce_count INTEGER DEFAULT 0,   -- How many times this was referenced/enforced
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    last_accessed DATETIME DEFAULT CURRENT_TIMESTAMP,
    access_count INTEGER DEFAULT 0,
    FOREIGN KEY (friend_id) REFERENCES friends(id) ON DELETE CASCADE
);

-- Create indexes for short-term memory
CREATE INDEX idx_short_term_memories_friend_id ON short_term_memories(friend_id);
CREATE INDEX idx_short_term_memories_key ON short_term_memories(memory_key);
CREATE INDEX idx_short_term_memories_created_at ON short_term_memories(created_at);

-- Create conversation_summaries table for summarized older conversations
CREATE TABLE conversation_summaries (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    friend_id INTEGER NOT NULL,
    summary TEXT NOT NULL,              -- The summarized content
    start_turn INTEGER NOT NULL,        -- Starting conversation turn
    end_turn INTEGER NOT NULL,         -- Ending conversation turn
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (friend_id) REFERENCES friends(id) ON DELETE CASCADE
);

CREATE INDEX idx_conversation_summaries_friend_id ON conversation_summaries(friend_id);

-- Record this migration
INSERT INTO migrations (version, description) VALUES ('006', 'Add conversation memory and short-term memory system');
