/**
 * Database Migration Script
 * Adds missing tables and columns for the memory system
 */

const sqlite3 = require('sqlite3').verbose();
const path = require('path');

const dbPath = path.join(__dirname, 'aeli.db');
const db = new sqlite3.Database(dbPath);

console.log('Running migrations...\n');

db.serialize(() => {
    try {
        // Migration 8: Add memory versioning columns
        console.log('Adding memory versioning columns...');
        
        db.run(`ALTER TABLE memories ADD COLUMN previous_version_key TEXT`, function(err) {
            if (err && !err.message.includes('duplicate column')) {
                console.error('  ✗ Error adding previous_version_key column:', err.message);
            } else {
                console.log('  ✓ Added previous_version_key column');
            }
        });
        
        db.run(`ALTER TABLE memories ADD COLUMN contradicts_previous INTEGER DEFAULT 0`, function(err) {
            if (err && !err.message.includes('duplicate column')) {
                console.error('  ✗ Error adding contradicts_previous column:', err.message);
            } else {
                console.log('  ✓ Added contradicts_previous column');
            }
        });
        
        db.run(`ALTER TABLE memories ADD COLUMN is_correction INTEGER DEFAULT 0`, function(err) {
            if (err && !err.message.includes('duplicate column')) {
                console.error('  ✗ Error adding is_correction column:', err.message);
            } else {
                console.log('  ✓ Added is_correction column');
            }
        });
        
        // Migration 1: Add columns to conversations table
        console.log('\nAdding columns to conversations table...');
        
        db.run(`ALTER TABLE conversations ADD COLUMN summary TEXT`, function(err) {
            if (err && !err.message.includes('duplicate column')) {
                console.error('  ✗ Error adding summary column:', err.message);
            } else {
                console.log('  ✓ Added summary column');
            }
        });
        
        db.run(`ALTER TABLE conversations ADD COLUMN turn_number INTEGER DEFAULT 0`, function(err) {
            if (err && !err.message.includes('duplicate column')) {
                console.error('  ✗ Error adding turn_number column:', err.message);
            } else {
                console.log('  ✓ Added turn_number column');
            }
        });
        
        db.run(`ALTER TABLE conversations ADD COLUMN is_summary BOOLEAN DEFAULT FALSE`, function(err) {
            if (err && !err.message.includes('duplicate column')) {
                console.error('  ✗ Error adding is_summary column:', err.message);
            } else {
                console.log('  ✓ Added is_summary column');
            }
        });

        // Migration 2: Create short_term_memories table
        console.log('\nCreating short_term_memories table...');
        db.run(`
            CREATE TABLE IF NOT EXISTS short_term_memories (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                friend_id INTEGER NOT NULL,
                memory_key TEXT NOT NULL,
                context_tags TEXT NOT NULL,
                memory_content TEXT NOT NULL,
                enforce_count INTEGER DEFAULT 0,
                created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                last_accessed DATETIME DEFAULT CURRENT_TIMESTAMP,
                access_count INTEGER DEFAULT 0,
                FOREIGN KEY (friend_id) REFERENCES friends(id) ON DELETE CASCADE
            )
        `, function(err) {
            if (err) {
                console.error('  ✗ Error creating short_term_memories table:', err.message);
            } else {
                console.log('  ✓ Created short_term_memories table');
            }
        });

        // Create indexes for short_term_memories
        db.run(`CREATE INDEX IF NOT EXISTS idx_short_term_memories_friend_id ON short_term_memories(friend_id)`, function(err) {
            if (!err) console.log('  ✓ Created index idx_short_term_memories_friend_id');
        });
        db.run(`CREATE INDEX IF NOT EXISTS idx_short_term_memories_key ON short_term_memories(memory_key)`, function(err) {
            if (!err) console.log('  ✓ Created index idx_short_term_memories_key');
        });
        db.run(`CREATE INDEX IF NOT EXISTS idx_short_term_memories_created_at ON short_term_memories(created_at)`, function(err) {
            if (!err) console.log('  ✓ Created index idx_short_term_memories_created_at');
        });

        // Migration 3: Create conversation_summaries table
        console.log('\nCreating conversation_summaries table...');
        db.run(`
            CREATE TABLE IF NOT EXISTS conversation_summaries (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                friend_id INTEGER NOT NULL,
                summary TEXT NOT NULL,
                start_turn INTEGER NOT NULL,
                end_turn INTEGER NOT NULL,
                created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (friend_id) REFERENCES friends(id) ON DELETE CASCADE
            )
        `, function(err) {
            if (err) {
                console.error('  ✗ Error creating conversation_summaries table:', err.message);
            } else {
                console.log('  ✓ Created conversation_summaries table');
            }
        });
        
        db.run(`CREATE INDEX IF NOT EXISTS idx_conversation_summaries_friend_id ON conversation_summaries(friend_id)`, function(err) {
            if (!err) console.log('  ✓ Created index idx_conversation_summaries_friend_id');
        });

        // Migration 4: Create migrations metadata table
        console.log('\nCreating migrations table...');
        db.run(`
            CREATE TABLE IF NOT EXISTS migrations (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                version TEXT NOT NULL UNIQUE,
                applied_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                description TEXT
            )
        `, function(err) {
            if (err) {
                console.error('  ✗ Error creating migrations table:', err.message);
            } else {
                console.log('  ✓ Created migrations table');
            }
        });

        // Record this migration
        db.run(`INSERT OR IGNORE INTO migrations (version, description) VALUES ('fix-001', 'Add missing memory tables and columns')`, function(err) {
            // Ignore if already exists
        });

        // Check current state of database after all migrations
        console.log('\n=== Database State ===');
        
        db.all("SELECT name FROM sqlite_master WHERE type='table'", [], function(err, tables) {
            console.log('\nTables:');
            tables.forEach(t => console.log(`  - ${t.name}`));
        });

        db.all("SELECT id, name, model, url, api_key FROM connections", [], function(err, connections) {
            console.log('\nConnections:');
            if (connections && connections.length > 0) {
                connections.forEach(c => {
                    const keyPreview = c.api_key ? c.api_key.substring(0, 4) + '****' : 'EMPTY';
                    console.log(`  ID ${c.id}: ${c.name} (${c.model})`);
                    console.log(`    URL: ${c.url}`);
                    console.log(`    API Key: ${keyPreview}`);
                });
            } else {
                console.log('  No connections found');
            }
        });

        db.all(`
            SELECT f.id, f.name, f.llm_connection_id, c.name as connection_name, c.model, c.api_key
            FROM friends f 
            LEFT JOIN connections c ON f.llm_connection_id = c.id
        `, [], function(err, friends) {
            console.log('\nFriends with their LLM connections:');
            if (friends && friends.length > 0) {
                friends.forEach(f => {
                    const keyPreview = f.api_key ? f.api_key.substring(0, 4) + '****' : 'EMPTY';
                    console.log(`  ID ${f.id}: ${f.name}`);
                    console.log(`    LLM Connection ID: ${f.llm_connection_id || 'NONE'}`);
                    console.log(`    Connection Name: ${f.connection_name || 'N/A'}`);
                    console.log(`    API Key: ${keyPreview}`);
                });
            }
            
            console.log('\n=== Migration Complete ===');
            db.close();
        });

    } catch (error) {
        console.error('Migration failed:', error);
        db.close();
    }
});
