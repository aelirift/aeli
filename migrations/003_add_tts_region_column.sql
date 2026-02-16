-- Migration 003: Add region column to TTS connections for Azure support
-- Created: 2026-02-15
-- Purpose: Support Azure Cognitive Services TTS which requires region configuration

-- Add region column to tts_connections table
ALTER TABLE tts_connections ADD COLUMN region TEXT;

-- Update existing Azure connections to have a default region if needed
-- (This is a no-op if there are no Azure connections yet)

-- Record this migration
INSERT INTO migrations (version, description) VALUES ('003', 'Add region column to TTS connections for Azure support');
