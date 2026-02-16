-- Migration: Add llm_connection_id to friends table
-- Allows each friend to have a preferred LLM connection

ALTER TABLE friends ADD COLUMN llm_connection_id INTEGER DEFAULT NULL;

-- Create index for faster lookups
CREATE INDEX IF NOT EXISTS idx_friends_llm_connection ON friends(llm_connection_id);
