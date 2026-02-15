-- Migration 002: Add Text-to-Speech (TTS) System Tables and Columns
-- Created: 2026-02-15
-- Purpose: Implement TTS capabilities for friends

-- Add TTS columns to friends table
ALTER TABLE friends ADD COLUMN tts_enabled BOOLEAN DEFAULT FALSE;
ALTER TABLE friends ADD COLUMN tts_voice TEXT DEFAULT 'alloy';
ALTER TABLE friends ADD COLUMN tts_speed REAL DEFAULT 1.0;
ALTER TABLE friends ADD COLUMN tts_pitch REAL DEFAULT 1.0;

-- Create TTS connections table (similar to LLM connections)
CREATE TABLE tts_connections (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    provider TEXT NOT NULL,  -- 'openai', 'browser', 'elevenlabs', 'google'
    model TEXT NOT NULL,     -- 'tts-1', 'tts-1-hd', etc.
    url TEXT,                -- API URL (nullable for browser)
    api_key TEXT,            -- API key (nullable for browser)
    voice_list TEXT,         -- JSON array of available voices
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- Create TTS audio cache table for performance optimization
CREATE TABLE tts_audio_cache (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    friend_id INTEGER NOT NULL,
    text_hash TEXT NOT NULL,  -- SHA256 of text + voice + speed + pitch
    audio_url TEXT NOT NULL,  -- URL to stored audio file
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    expires_at DATETIME,
    FOREIGN KEY (friend_id) REFERENCES friends(id) ON DELETE CASCADE,
    UNIQUE(text_hash, friend_id)
);

-- Create indexes for efficient TTS lookups
CREATE INDEX idx_tts_connections_provider ON tts_connections(provider);
CREATE INDEX idx_tts_audio_cache_friend_id ON tts_audio_cache(friend_id);
CREATE INDEX idx_tts_audio_cache_hash ON tts_audio_cache(text_hash);
CREATE INDEX idx_tts_audio_cache_expires ON tts_audio_cache(expires_at);

-- Insert default browser TTS connection (no API key required)
INSERT INTO tts_connections (name, provider, model, url, api_key, voice_list) VALUES (
    'Browser TTS (Built-in)',
    'browser',
    'browser-default',
    NULL,
    NULL,
    '[]'
);

-- Record this migration
INSERT INTO migrations (version, description) VALUES ('002', 'Add TTS system tables and columns');