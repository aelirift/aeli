-- Migration 009: Add Memory Attributes Table for Flexible Metadata
-- Created: 2026-02-18
-- Purpose: Add flexible attribute storage for memories to support versioning, importance, source, etc.

-- Create memory_attributes table for storing flexible metadata per memory
-- This allows LLM to add any relevant attributes when creating memories
CREATE TABLE IF NOT EXISTS memory_attributes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    memory_id INTEGER NOT NULL,
    attr_key TEXT NOT NULL,             -- e.g., "importance", "version", "source", "contradicts_previous"
    attr_value TEXT NOT NULL,           -- The value (stored as text, can be JSON for complex values)
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (memory_id) REFERENCES memories(id) ON DELETE CASCADE
);

-- Create indexes for efficient attribute lookups
CREATE INDEX idx_memory_attributes_memory_id ON memory_attributes(memory_id);
CREATE INDEX idx_memory_attributes_key ON memory_attributes(attr_key);

-- Create view to easily retrieve memories with their attributes
-- This provides a consolidated view like the original key-value structure
CREATE VIEW IF NOT EXISTS memories_with_attributes AS
SELECT 
    m.id,
    m.friend_id,
    m.memory_key,
    m.memory_value,
    m.memory_type,
    m.confidence_score,
    m.source_context,
    m.previous_version_key,
    m.contradicts_previous,
    m.is_correction,
    m.last_accessed,
    m.access_count,
    m.created_at,
    m.updated_at,
    -- Pivot common attributes for easy access
    MAX(CASE WHEN ma.attr_key = 'importance' THEN ma.attr_value END) as importance,
    MAX(CASE WHEN ma.attr_key = 'version' THEN ma.attr_value END) as version,
    MAX(CASE WHEN ma.attr_key = 'source' THEN ma.attr_value END) as source,
    MAX(CASE WHEN ma.attr_key = 'contradicts_previous' THEN ma.attr_value END) as attr_contradicts_previous,
    MAX(CASE WHEN ma.attr_key = 'is_correction' THEN ma.attr_value END) as attr_is_correction
FROM memories m
LEFT JOIN memory_attributes ma ON m.id = ma.memory_id
GROUP BY m.id;

-- Migration metadata table for tracking applied migrations
CREATE TABLE IF NOT EXISTS migrations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    version TEXT NOT NULL UNIQUE,
    applied_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    description TEXT
);

-- Record this migration
INSERT OR IGNORE INTO migrations (version, description) VALUES ('009', 'Add memory attributes table for flexible metadata');
