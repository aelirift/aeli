-- Migration 008: Add Memory Versioning Support
-- Created: 2026-02-18
-- Purpose: Support memory versioning for conflicting facts

-- Add column to track previous version of a memory (for versioning)
ALTER TABLE memories ADD COLUMN previous_version_key TEXT;

-- Add column to mark if a memory contradicts a previous value
ALTER TABLE memories ADD COLUMN contradicts_previous INTEGER DEFAULT 0;

-- Add column to mark if this is a correction
ALTER TABLE memories ADD COLUMN is_correction INTEGER DEFAULT 0;

-- Record this migration
INSERT INTO migrations (version, description) VALUES ('008', 'Add memory versioning support for conflicting facts');
