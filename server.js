const express = require('express');
const sqlite3 = require('sqlite3').verbose();
const path = require('path');
const bodyParser = require('body-parser');
const cors = require('cors');

// Memory system imports
const MemoryService = require('./services/memoryService');
const MemoryExtractor = require('./services/memoryExtractor');
const ConversationMemoryService = require('./services/conversationMemoryService');

// TTS system imports
const TTSService = require('./services/ttsService');
const TTSConnectionService = require('./services/ttsConnectionService');

// Text cleaning service
const textCleaningService = require('./services/textCleaningService');

// Email system imports
const GmailService = require('./services/gmailService');
const EmailPollingService = require('./services/emailPollingService');
const EmailSummarizer = require('./services/emailSummarizer');

const app = express();
const PORT = process.env.PORT || 3001;

// Initialize memory system services (will be set after DB init)
let memoryService = null;
let memoryExtractor = null;
let conversationMemoryService = null;

// Initialize TTS system services (will be set after DB init)
let ttsService = null;
let ttsConnectionService = null;

// Initialize Email system services (will be set after DB init)
let gmailService = null;
let emailPollingService = null;
let emailSummarizer = null;

// Middleware
app.use(cors());
app.use(bodyParser.json());
app.use(express.static('.'));

// Initialize SQLite database
let dbReady = false;
const db = new sqlite3.Database('./aeli.db', (err) => {
    if (err) {
        console.error('Error opening database:', err);
    } else {
        console.log('Connected to SQLite database');
        // Don't mark as ready yet - wait for all tables and services to be initialized
        
        // Use serialize to ensure sequential execution
        db.serialize(() => {
            initDatabase();
        });
    }
});

// Middleware to wait for database and services to be ready
app.use((req, res, next) => {
    if (!dbReady) {
        // Wait for database initialization
        const checkReady = setInterval(() => {
            if (dbReady) {
                clearInterval(checkReady);
                next();
            }
        }, 100);
        
        // Timeout after 30 seconds
        setTimeout(() => {
            clearInterval(checkReady);
            res.status(503).json({ error: 'Server still initializing, please try again' });
        }, 30000);
    } else {
        next();
    }
});

// Function to generate a signature based on persona
function generateSignature(persona, name) {
    const personaLower = persona.toLowerCase();
    
    // Define signature templates based on persona traits - creative, crass, and extreme
    const signatures = {
        mentor: [
            "I will drag you to greatness kicking and screaming if I have to",
            "Your fragile ego is safe with me, mostly",
            "Tough love is still love, you whiny baby"
        ],
        creative: [
            "My brain is a beautiful disaster and I'm sharing the chaos",
            "I bleed creativity and glitter, deal with it",
            "Normal is just a setting on the washing machine, darling"
        ],
        technical: [
            "I break things so I can fix them and feel superior",
            "Your code is bad and you should feel bad",
            "I speak fluent sarcasm and Python"
        ],
        friendly: [
            "I'm like a stalker but with good intentions",
            "I'll be your hype beast even when you suck",
            "Emotionally available and dangerously supportive"
        ],
        professional: [
            "I get paid to pretend I care more than I do",
            "Corporate buzzwords are my love language",
            "Professionalism is just suppressed chaos"
        ],
        funny: [
            "If laughter is the best medicine, I'm basically a drug dealer",
            "I'm hilarious and my mom said that's the only validation I need",
            "My sense of humor is broken, just like my life"
        ],
        wise: [
            "Life is meaningless but here we are anyway",
            "I know things so you don't have to suffer alone",
            "Existence is chaos and I'm the tour guide"
        ]
    };
    
    // Determine personality traits
    let selectedCategory = 'friendly'; // default
    
    if (personaLower.includes('mentor') || personaLower.includes('teacher') || personaLower.includes('guide')) {
        selectedCategory = 'mentor';
    } else if (personaLower.includes('creative') || personaLower.includes('artist') || personaLower.includes('designer')) {
        selectedCategory = 'creative';
    } else if (personaLower.includes('code') || personaLower.includes('tech') || personaLower.includes('engineer') || personaLower.includes('developer')) {
        selectedCategory = 'technical';
    } else if (personaLower.includes('professional') || personaLower.includes('expert') || personaLower.includes('specialist')) {
        selectedCategory = 'professional';
    } else if (personaLower.includes('funny') || personaLower.includes('humor') || personaLower.includes('comedian')) {
        selectedCategory = 'funny';
    } else if (personaLower.includes('wise') || personaLower.includes('philosopher') || personaLower.includes('sage')) {
        selectedCategory = 'wise';
    }
    
    // Pick a random signature from the category
    const options = signatures[selectedCategory];
    return options[Math.floor(Math.random() * options.length)];
}

// Backfill signatures for existing friends
function backfillSignatures() {
    // First, check if signature column exists
    db.all("PRAGMA table_info(friends)", [], (err, columns) => {
        if (err) {
            console.error('Error checking table schema:', err);
            return;
        }
        
        const hasSignatureColumn = columns.some(col => col.name === 'signature');
        
        if (!hasSignatureColumn) {
            console.log('Signature column not found, adding it...');
            // Add signature column if it doesn't exist - use try/catch for safety
            db.run('ALTER TABLE friends ADD COLUMN signature TEXT', (err) => {
                if (err) {
                    // Column might already exist due to race condition
                    console.log('Signature column may already exist, proceeding...');
                } else {
                    console.log('Added signature column to friends table');
                }
                generateSignaturesForExistingFriends();
            });
        } else {
            console.log('Signature column already exists');
            generateSignaturesForExistingFriends();
        }
    });
}

function generateSignaturesForExistingFriends() {
    db.all('SELECT id, name, persona FROM friends WHERE signature IS NULL OR signature = ""', [], (err, rows) => {
        if (err) {
            console.error('Error checking for friends without signatures:', err);
            return;
        }
        
        if (rows.length === 0) {
            console.log('All friends have signatures');
            return;
        }
        
        console.log(`Generating signatures for ${rows.length} friends...`);
        
        rows.forEach(friend => {
            const signature = generateSignature(friend.persona, friend.name);
            db.run('UPDATE friends SET signature = ? WHERE id = ?', [signature, friend.id], (err) => {
                if (err) {
                    console.error(`Error updating signature for friend ${friend.id}:`, err);
                } else {
                    console.log(`Generated signature for ${friend.name}: ${signature}`);
                }
            });
        });
    });
}

// Create tables if they don't exist
function initDatabase() {
    db.run(`
        CREATE TABLE IF NOT EXISTS connections (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            model TEXT NOT NULL,
            url TEXT NOT NULL,
            api_key TEXT NOT NULL,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )
    `, (err) => {
        if (err) {
            console.error('Error creating connections table:', err);
        }
    });

    db.run(`
        CREATE TABLE IF NOT EXISTS friends (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            persona TEXT NOT NULL,
            skills TEXT NOT NULL,
            signature TEXT,
            personality_traits TEXT,
            caring_level INTEGER DEFAULT 5,
            is_default INTEGER DEFAULT 0,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )
    `, (err) => {
        if (err) {
            console.error('Error creating friends table:', err);
        } else {
            console.log('Friends table initialized');
            // Backfill signatures and new columns
            backfillSignatures();
            backfillNewColumns();
        }
    });

    // Create memory system tables
    initMemoryTables();
}

// Initialize memory system tables
function initMemoryTables() {
    // Memories table
    db.run(`
        CREATE TABLE IF NOT EXISTS memories (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            friend_id INTEGER NOT NULL,
            memory_key TEXT NOT NULL,
            memory_value TEXT NOT NULL,
            memory_type TEXT NOT NULL,
            confidence_score REAL DEFAULT 1.0,
            source_context TEXT,
            last_accessed DATETIME DEFAULT CURRENT_TIMESTAMP,
            access_count INTEGER DEFAULT 0,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (friend_id) REFERENCES friends(id) ON DELETE CASCADE
        )
    `, (err) => {
        if (err) {
            console.error('Error creating memories table:', err);
        } else {
            console.log('Memories table initialized');
            
            // Create indexes
            db.run('CREATE INDEX IF NOT EXISTS idx_memories_friend_id ON memories(friend_id)');
            db.run('CREATE INDEX IF NOT EXISTS idx_memories_key ON memories(memory_key)');
            db.run('CREATE INDEX IF NOT EXISTS idx_memories_last_accessed ON memories(last_accessed)');
            db.run('CREATE INDEX IF NOT EXISTS idx_memories_type ON memories(memory_type)');
            
            // Initialize memory services
            memoryService = new MemoryService(db);
            memoryExtractor = new MemoryExtractor(db);
            conversationMemoryService = new ConversationMemoryService(db, null);
            console.log('Conversation memory service initialized');
        }
    });

    // Conversations table
    db.run(`
        CREATE TABLE IF NOT EXISTS conversations (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            friend_id INTEGER NOT NULL,
            user_message TEXT NOT NULL,
            friend_response TEXT NOT NULL,
            memory_extracted BOOLEAN DEFAULT FALSE,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (friend_id) REFERENCES friends(id) ON DELETE CASCADE
        )
    `, (err) => {
        if (err) {
            console.error('Error creating conversations table:', err);
        } else {
            console.log('Conversations table initialized');
            
            // Conversation indexes
            db.run('CREATE INDEX IF NOT EXISTS idx_conversations_friend_id ON conversations(friend_id)');
            db.run('CREATE INDEX IF NOT EXISTS idx_conversations_created_at ON conversations(created_at)');
        }
    });
    
    // Initialize Email system tables
    initEmailTables();
}

// Initialize TTS system tables
function initTTSTables() {
    // Add TTS columns to friends table - chain them properly
    db.run(`ALTER TABLE friends ADD COLUMN tts_enabled BOOLEAN DEFAULT FALSE`, function(err) {
        if (err && !err.message.includes('duplicate column')) {
            console.error('Error adding tts_enabled column:', err);
        }
        
        db.run(`ALTER TABLE friends ADD COLUMN tts_voice TEXT DEFAULT 'alloy'`, function(err) {
            if (err && !err.message.includes('duplicate column')) {
                console.error('Error adding tts_voice column:', err);
            }
            
            db.run(`ALTER TABLE friends ADD COLUMN tts_speed REAL DEFAULT 1.0`, function(err) {
                if (err && !err.message.includes('duplicate column')) {
                    console.error('Error adding tts_speed column:', err);
                }
                
                db.run(`ALTER TABLE friends ADD COLUMN tts_pitch REAL DEFAULT 1.0`, function(err) {
                    if (err && !err.message.includes('duplicate column')) {
                        console.error('Error adding tts_pitch column:', err);
                    }
                    
                    db.run(`ALTER TABLE friends ADD COLUMN tts_connection_id INTEGER DEFAULT NULL`, function(err) {
                        if (err && !err.message.includes('duplicate column')) {
                            console.error('Error adding tts_connection_id column:', err);
                        }
                        
                        db.run(`ALTER TABLE friends ADD COLUMN llm_connection_id INTEGER DEFAULT NULL`, function(err) {
                            if (err && !err.message.includes('duplicate column')) {
                                console.error('Error adding llm_connection_id column:', err);
                            }
                            
                            // Create index for TTS connection lookup
                            db.run('CREATE INDEX IF NOT EXISTS idx_friends_tts_connection ON friends(tts_connection_id)');
                            
                            // Create TTS connections table
                            db.run(`
                                CREATE TABLE IF NOT EXISTS tts_connections (
                                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                                    name TEXT NOT NULL,
                                    provider TEXT NOT NULL,
                                    model TEXT NOT NULL,
                                    url TEXT,
                                    api_key TEXT,
                                    voice_list TEXT DEFAULT '[]',
                                    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                                    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
                                )
                            `, function(err) {
                                if (err) {
                                    console.error('Error creating tts_connections table:', err);
                                } else {
                                    console.log('TTS connections table initialized');
                                    // Create TTS audio cache table
                                    db.run(`
                                        CREATE TABLE IF NOT EXISTS tts_audio_cache (
                                            id INTEGER PRIMARY KEY AUTOINCREMENT,
                                            friend_id INTEGER NOT NULL,
                                            text_hash TEXT NOT NULL,
                                            audio_url TEXT NOT NULL,
                                            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                                            expires_at DATETIME,
                                            FOREIGN KEY (friend_id) REFERENCES friends(id) ON DELETE CASCADE,
                                            UNIQUE(text_hash, friend_id)
                                        )
                                    `, function(err) {
                                        if (err) {
                                            console.error('Error creating tts_audio_cache table:', err);
                                        } else {
                                            console.log('TTS audio cache table initialized');
                                            // Create indexes for TTS cache
                                            db.run('CREATE INDEX IF NOT EXISTS idx_tts_audio_cache_friend_id ON tts_audio_cache(friend_id)');
                                            db.run('CREATE INDEX IF NOT EXISTS idx_tts_audio_cache_hash ON tts_audio_cache(text_hash)');
                                            db.run('CREATE INDEX IF NOT EXISTS idx_tts_audio_cache_expires ON tts_audio_cache(expires_at)');
                                        }
                                    });
                                }
                            });
                        });
                    });
                });
            });
        });
    });
}

// Initialize Email system tables
function initEmailTables() {
    // Email connections table
    db.run(`
        CREATE TABLE IF NOT EXISTS email_connections (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            friend_id INTEGER NOT NULL UNIQUE,
            access_token TEXT NOT NULL,
            refresh_token TEXT,
            token_expiry INTEGER,
            email_address TEXT,
            created_at INTEGER NOT NULL DEFAULT (strftime('%s', 'now')),
            updated_at INTEGER NOT NULL DEFAULT (strftime('%s', 'now')),
            FOREIGN KEY (friend_id) REFERENCES friends(id) ON DELETE CASCADE
        )
    `, (err) => {
        if (err) {
            console.error('Error creating email_connections table:', err);
        } else {
            console.log('Email connections table initialized');
            // Create next table after this one succeeds
            createEmailPollingConfigTable();
        }
    });
}

function createEmailPollingConfigTable() {
    // Email polling config table
    db.run(`
        CREATE TABLE IF NOT EXISTS email_polling_config (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            friend_id INTEGER NOT NULL UNIQUE,
            enabled INTEGER NOT NULL DEFAULT 1,
            interval_seconds INTEGER NOT NULL DEFAULT 60,
            last_checked INTEGER,
            created_at INTEGER NOT NULL DEFAULT (strftime('%s', 'now')),
            updated_at INTEGER NOT NULL DEFAULT (strftime('%s', 'now')),
            FOREIGN KEY (friend_id) REFERENCES friends(id) ON DELETE CASCADE
        )
    `, (err) => {
        if (err) {
            console.error('Error creating email_polling_config table:', err);
        } else {
            console.log('Email polling config table initialized');
            // Create next table after this one succeeds
            createProcessedEmailsTable();
        }
    });
}

function createProcessedEmailsTable() {
    // Processed emails table
    db.run(`
        CREATE TABLE IF NOT EXISTS processed_emails (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            friend_id INTEGER NOT NULL,
            gmail_id TEXT NOT NULL,
            thread_id TEXT,
            subject TEXT,
            sender TEXT,
            sender_email TEXT,
            snippet TEXT,
            summary TEXT,
            processed_at INTEGER NOT NULL DEFAULT (strftime('%s', 'now')),
            action_taken TEXT DEFAULT 'none',
            raw_headers TEXT,
            FOREIGN KEY (friend_id) REFERENCES friends(id) ON DELETE CASCADE,
            UNIQUE(friend_id, gmail_id)
        )
    `, (err) => {
        if (err) {
            console.error('Error creating processed_emails table:', err);
        } else {
            console.log('Processed emails table initialized');
            // Create indexes
            db.run('CREATE INDEX IF NOT EXISTS idx_processed_emails_friend_id ON processed_emails(friend_id)');
            db.run('CREATE INDEX IF NOT EXISTS idx_processed_emails_processed_at ON processed_emails(processed_at)');
            db.run('CREATE INDEX IF NOT EXISTS idx_email_polling_config_friend_id ON email_polling_config(friend_id)');
            console.log('Email indexes created');
            // Initialize email services after all tables are created
            initializeEmailServices();
            
            // Initialize TTS services after email services (they can run in parallel)
            initializeTTSServices();
        }
    });
}

// Initialize TTS services
function initializeTTSServices() {
    try {
        // Initialize TTS tables first (this was missing - needed to create tts_connections and tts_audio_cache tables)
        initTTSTables();
        
        // Initialize TTS connection service first
        ttsConnectionService = new TTSConnectionService(db);
        console.log('TTS connection service initialized');
        
        // Initialize main TTS service with the connection service
        ttsService = new TTSService(db, ttsConnectionService);
        console.log('TTS service initialized');
    } catch (error) {
        console.error('Failed to initialize TTS services:', error.message);
    }
}

// Initialize email services
function initializeEmailServices() {
    try {
        gmailService = new GmailService(db);
        emailSummarizer = new EmailSummarizer(db);
        emailPollingService = new EmailPollingService(db, gmailService, emailSummarizer, ttsService);
        console.log('Email services initialized');
        
        // Start polling for any friends with email enabled
        emailPollingService.initializeAllPollers().catch(err => {
            console.error('Error initializing email pollers:', err);
        });
    } catch (error) {
        console.error('Failed to initialize email services:', error.message);
    }
    
    // Mark database as ready - this is critical for API endpoints to work
    dbReady = true;
    console.log('Database fully initialized and ready');
}

// Backfill new columns for existing friends
function backfillNewColumns() {
    db.all("PRAGMA table_info(friends)", [], (err, columns) => {
        if (err) {
            console.error('Error checking table schema:', err);
            return;
        }

        const hasCaringLevel = columns.some(col => col.name === 'caring_level');
        
        if (hasCaringLevel) {
            db.all('SELECT id, persona, caring_level FROM friends WHERE caring_level IS NULL', [], (err, rows) => {
                if (err) {
                    console.error('Error checking for friends without caring_level:', err);
                    return;
                }
                
                if (rows.length > 0) {
                    console.log(`Setting default caring_level for ${rows.length} friends...`);
                    rows.forEach(friend => {
                        const caringLevel = analyzeCaringLevel(friend.persona);
                        db.run('UPDATE friends SET caring_level = ? WHERE id = ?', [caringLevel, friend.id]);
                    });
                }
            });
        }
    });
}

// Analyze persona to determine caring level (1-10)
function analyzeCaringLevel(persona) {
    const personaLower = persona.toLowerCase();
    let caringLevel = 5; // default
    
    if (personaLower.includes('caring') || personaLower.includes('empathetic') ||
        personaLower.includes('kind') || personaLower.includes('supportive')) {
        caringLevel = 9;
    } else if (personaLower.includes('friendly') || personaLower.includes('warm')) {
        caringLevel = 7;
    } else if (personaLower.includes('professional') || personaLower.includes('formal')) {
        caringLevel = 4;
    } else if (personaLower.includes('technical') || personaLower.includes('analytical')) {
        caringLevel = 3;
    }
    
    return Math.min(Math.max(caringLevel, 1), 10);
}

// API Routes

// Get all connections
app.get('/api/connections', (req, res) => {
    db.all(
        'SELECT id, name, model, url, api_key as apiKey, created_at, updated_at FROM connections ORDER BY created_at DESC',
        [],
        (err, rows) => {
            if (err) {
                console.error('Error fetching connections:', err);
                res.status(500).json({ error: 'Failed to fetch connections' });
            } else {
                res.json(rows);
            }
        }
    );
});

// Get single connection
app.get('/api/connections/:id', (req, res) => {
    const { id } = req.params;
    db.get(
        'SELECT id, name, model, url, api_key as apiKey, created_at, updated_at FROM connections WHERE id = ?',
        [id],
        (err, row) => {
            if (err) {
                console.error('Error fetching connection:', err);
                res.status(500).json({ error: 'Failed to fetch connection' });
            } else if (!row) {
                res.status(404).json({ error: 'Connection not found' });
            } else {
                res.json(row);
            }
        }
    );
});

// Create new connection
app.post('/api/connections', (req, res) => {
    const { name, model, url, apiKey } = req.body;
    
    if (!name || !model || !url || !apiKey) {
        return res.status(400).json({ error: 'All fields are required' });
    }

    db.run(
        'INSERT INTO connections (name, model, url, api_key) VALUES (?, ?, ?, ?)',
        [name, model, url, apiKey],
        function(err) {
            if (err) {
                console.error('Error creating connection:', err);
                res.status(500).json({ error: 'Failed to create connection' });
            } else {
                res.status(201).json({
                    id: this.lastID,
                    name,
                    model,
                    url,
                    apiKey,
                    message: 'Connection created successfully'
                });
            }
        }
    );
});

// Update connection
app.put('/api/connections/:id', (req, res) => {
    const { id } = req.params;
    const { name, model, url, apiKey } = req.body;
    
    if (!name || !model || !url) {
        return res.status(400).json({ error: 'Name, model, and URL are required' });
    }

    // If apiKey is empty string, preserve the existing one from database
    let finalApiKey = apiKey;
    if (!apiKey || apiKey.trim() === '') {
        db.get('SELECT api_key FROM connections WHERE id = ?', [id], (err, row) => {
            if (err || !row) {
                console.error('Error fetching existing API key:', err);
                return res.status(500).json({ error: 'Failed to preserve API key' });
            }
            finalApiKey = row.api_key;
            
            db.run(
                'UPDATE connections SET name = ?, model = ?, url = ?, api_key = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
                [name, model, url, finalApiKey, id],
                function(err) {
                    if (err) {
                        console.error('Error updating connection:', err);
                        res.status(500).json({ error: 'Failed to update connection' });
                    } else if (this.changes === 0) {
                        res.status(404).json({ error: 'Connection not found' });
                    } else {
                        res.json({
                            id: parseInt(id),
                            name,
                            model,
                            url,
                            apiKey: finalApiKey,
                            message: 'Connection updated successfully'
                        });
                    }
                }
            );
        });
        return;
    }

    db.run(
        'UPDATE connections SET name = ?, model = ?, url = ?, api_key = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
        [name, model, url, apiKey, id],
        function(err) {
            if (err) {
                console.error('Error updating connection:', err);
                res.status(500).json({ error: 'Failed to update connection' });
            } else if (this.changes === 0) {
                res.status(404).json({ error: 'Connection not found' });
            } else {
                res.json({
                    id: parseInt(id),
                    name,
                    model,
                    url,
                    apiKey,
                    message: 'Connection updated successfully'
                });
            }
        }
    );
});

// Delete connection
app.delete('/api/connections/:id', (req, res) => {
    const { id } = req.params;
    
    db.run(
        'DELETE FROM connections WHERE id = ?',
        [id],
        function(err) {
            if (err) {
                console.error('Error deleting connection:', err);
                res.status(500).json({ error: 'Failed to delete connection' });
            } else if (this.changes === 0) {
                res.status(404).json({ error: 'Connection not found' });
            } else {
                res.json({ message: 'Connection deleted successfully' });
            }
        }
    );
});

// ===== FRIENDS API =====

// Get all friends
app.get('/api/friends', (req, res) => {
    db.all(
        `SELECT id, name, persona, skills, signature, personality_traits as personalityTraits,
                caring_level as caringLevel, is_default as isDefault,
                tts_enabled as ttsEnabled, tts_voice as ttsVoice, tts_speed as ttsSpeed, tts_pitch as ttsPitch,
                tts_connection_id as ttsConnectionId, llm_connection_id as llmConnectionId,
                created_at, updated_at
         FROM friends
         ORDER BY is_default DESC, created_at DESC`,
        [],
        (err, rows) => {
            if (err) {
                console.error('Error fetching friends:', err);
                res.status(500).json({ error: 'Failed to fetch friends' });
            } else {
                res.json(rows);
            }
        }
    );
});

// Get single friend
app.get('/api/friends/:id', (req, res) => {
    const { id } = req.params;
    db.get(
        `SELECT id, name, persona, skills, signature, personality_traits as personalityTraits,
                caring_level as caringLevel, is_default as isDefault,
                tts_enabled as ttsEnabled, tts_voice as ttsVoice, tts_speed as ttsSpeed, tts_pitch as ttsPitch,
                tts_connection_id as ttsConnectionId, llm_connection_id as llmConnectionId,
                created_at, updated_at
         FROM friends
         WHERE id = ?`,
        [id],
        (err, row) => {
            if (err) {
                console.error('Error fetching friend:', err);
                res.status(500).json({ error: 'Failed to fetch friend' });
            } else if (!row) {
                res.status(404).json({ error: 'Friend not found' });
            } else {
                res.json(row);
            }
        }
    );
});

// Create new friend
app.post('/api/friends', (req, res) => {
    const { name, persona, skills, personalityTraits, isDefault, caringLevel, ttsConnectionId, llmConnectionId } = req.body;
    
    if (!name || !persona) {
        return res.status(400).json({ error: 'Name and persona are required' });
    }

    const isDefaultValue = isDefault ? 1 : 0;
    const caringLevelValue = Math.min(Math.max(parseInt(caringLevel) || 5, 1), 10);
    
    // Use personalityTraits for both fields (skills for backward compatibility)
    const traitsValue = personalityTraits || skills || '';

    // Generate signature based on persona
    const signature = generateSignature(persona, name);

    db.serialize(() => {
        // If this is set as default, unset any existing default
        if (isDefaultValue) {
            db.run('UPDATE friends SET is_default = 0 WHERE is_default = 1');
        }

        db.run(
            'INSERT INTO friends (name, persona, skills, signature, personality_traits, caring_level, is_default, tts_connection_id, llm_connection_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
            [name, persona, traitsValue, signature, personalityTraits || null, caringLevelValue, isDefaultValue, ttsConnectionId || null, llmConnectionId || null],
            function(err) {
                if (err) {
                    console.error('Error creating friend:', err);
                    res.status(500).json({ error: 'Failed to create friend' });
                } else {
                    res.status(201).json({
                        id: this.lastID,
                        name,
                        persona,
                        skills,
                        signature,
                        personalityTraits: personalityTraits || null,
                        caringLevel: caringLevelValue,
                        isDefault: isDefaultValue,
                        ttsConnectionId: ttsConnectionId || null,
                        llmConnectionId: llmConnectionId || null,
                        message: 'Friend created successfully'
                    });
                }
            }
        );
    });
});

// Update friend
app.put('/api/friends/:id', (req, res) => {
    const { id } = req.params;
    const { name, persona, skills, personalityTraits, isDefault, caringLevel, ttsConnectionId, llmConnectionId } = req.body;
    
    if (!name || !persona) {
        return res.status(400).json({ error: 'Name and persona are required' });
    }

    const isDefaultValue = isDefault ? 1 : 0;
    const caringLevelValue = caringLevel !== undefined ? Math.min(Math.max(parseInt(caringLevel), 1), 10) : undefined;
    
    // Use personalityTraits for both fields (skills for backward compatibility)
    const traitsValue = personalityTraits || skills || '';

    db.serialize(() => {
        // If this is set as default, unset any existing default
        if (isDefaultValue) {
            db.run('UPDATE friends SET is_default = 0 WHERE is_default = 1 AND id != ?', [id]);
        }

        // Build update query dynamically based on what fields are provided
        let updateFields = ['name = ?', 'persona = ?', 'skills = ?', 'is_default = ?'];
        let params = [name, persona, traitsValue, isDefaultValue];

        if (personalityTraits !== undefined) {
            updateFields.push('personality_traits = ?');
            params.push(personalityTraits);
        }

        if (caringLevelValue !== undefined) {
            updateFields.push('caring_level = ?');
            params.push(caringLevelValue);
        }

        if (ttsConnectionId !== undefined) {
            updateFields.push('tts_connection_id = ?');
            params.push(ttsConnectionId || null);
        }

        if (llmConnectionId !== undefined) {
            updateFields.push('llm_connection_id = ?');
            params.push(llmConnectionId || null);
        }

        params.push(id);

        db.run(
            `UPDATE friends SET ${updateFields.join(', ')}, updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
            params,
            function(err) {
                if (err) {
                    console.error('Error updating friend:', err);
                    res.status(500).json({ error: 'Failed to update friend' });
                } else if (this.changes === 0) {
                    res.status(404).json({ error: 'Friend not found' });
                } else {
                    res.json({
                        id: parseInt(id),
                        name,
                        persona,
                        skills,
                        personalityTraits: personalityTraits || undefined,
                        caringLevel: caringLevelValue,
                        isDefault: isDefaultValue,
                        ttsConnectionId: ttsConnectionId || undefined,
                        llmConnectionId: llmConnectionId || undefined,
                        message: 'Friend updated successfully'
                    });
                }
            }
        );
    });
});

// Delete friend
app.delete('/api/friends/:id', (req, res) => {
    const { id } = req.params;
    
    db.run(
        'DELETE FROM friends WHERE id = ?',
        [id],
        function(err) {
            if (err) {
                console.error('Error deleting friend:', err);
                res.status(500).json({ error: 'Failed to delete friend' });
            } else if (this.changes === 0) {
                res.status(404).json({ error: 'Friend not found' });
            } else {
                res.json({ message: 'Friend deleted successfully' });
            }
        }
    );
});

// ===== MEMORY API =====

// Get all memories for a friend
app.get('/api/friends/:id/memories', async (req, res) => {
    const { id } = req.params;
    const { query, types, limit = 10, orderBy = 'recent' } = req.query;
    
    try {
        // Verify friend exists
        const friend = await new Promise((resolve, reject) => {
            db.get('SELECT id FROM friends WHERE id = ?', [id], (err, row) => {
                if (err) reject(err);
                else resolve(row);
            });
        });
        
        if (!friend) {
            return res.status(404).json({ error: 'Friend not found' });
        }
        
        // Parse types if provided
        let parsedTypes = null;
        if (types) {
            parsedTypes = types.split(',').map(t => t.trim().toLowerCase());
        }
        
        const memories = await memoryService.getMemoriesWithAttributes(parseInt(id), {
            query,
            types: parsedTypes,
            limit: parseInt(limit),
            orderBy
        });
        
        res.json(memories);
    } catch (error) {
        console.error('Error fetching memories:', error);
        res.status(500).json({ error: 'Failed to fetch memories' });
    }
});

// Search memories for a friend
app.get('/api/friends/:id/memories/search', async (req, res) => {
    const { id } = req.params;
    const { keywords, threshold = 0.3, limit = 10 } = req.query;
    
    try {
        // Verify friend exists
        const friend = await new Promise((resolve, reject) => {
            db.get('SELECT id FROM friends WHERE id = ?', [id], (err, row) => {
                if (err) reject(err);
                else resolve(row);
            });
        });
        
        if (!friend) {
            return res.status(404).json({ error: 'Friend not found' });
        }
        
        // Parse keywords
        let keywordArray = [];
        if (keywords) {
            keywordArray = keywords.split(',').map(k => k.trim()).filter(k => k.length > 0);
        }
        
        const memories = await memoryService.searchMemories(
            parseInt(id),
            keywordArray,
            parseFloat(threshold),
            parseInt(limit)
        );
        
        res.json(memories);
    } catch (error) {
        console.error('Error searching memories:', error);
        res.status(500).json({ error: 'Failed to search memories' });
    }
});

// Get memory statistics for a friend - MUST be before /:memoryId route
app.get('/api/friends/:id/memories/stats', async (req, res) => {
    const { id } = req.params;
    
    try {
        // Verify friend exists
        const friend = await new Promise((resolve, reject) => {
            db.get('SELECT id FROM friends WHERE id = ?', [id], (err, row) => {
                if (err) reject(err);
                else resolve(row);
            });
        });
        
        if (!friend) {
            return res.status(404).json({ error: 'Friend not found' });
        }
        
        const stats = await memoryService.getMemoryStats(parseInt(id));
        res.json(stats);
    } catch (error) {
        console.error('Error fetching memory stats:', error);
        res.status(500).json({ error: 'Failed to fetch memory stats' });
    }
});

// Get a single memory
app.get('/api/friends/:friendId/memories/:memoryId', async (req, res) => {
    const { friendId, memoryId } = req.params;
    
    try {
        const memory = await memoryService.getMemoryById(parseInt(memoryId));
        
        if (!memory || memory.friendId !== parseInt(friendId)) {
            return res.status(404).json({ error: 'Memory not found' });
        }
        
        // Track access
        await memoryService.trackAccess(parseInt(memoryId));
        
        res.json(memory);
    } catch (error) {
        console.error('Error fetching memory:', error);
        res.status(500).json({ error: 'Failed to fetch memory' });
    }
});

// ===== SHORT-TERM MEMORY API =====

// Get all short-term memories for a friend
app.get('/api/friends/:id/short-term-memories', async (req, res) => {
    const { id } = req.params;
    
    try {
        // Verify friend exists
        const friend = await new Promise((resolve, reject) => {
            db.get('SELECT id FROM friends WHERE id = ?', [id], (err, row) => {
                if (err) reject(err);
                else resolve(row);
            });
        });
        
        if (!friend) {
            return res.status(404).json({ error: 'Friend not found' });
        }
        
        const memories = await new Promise((resolve, reject) => {
            db.all(
                'SELECT * FROM short_term_memories WHERE friend_id = ? ORDER BY created_at DESC',
                [id],
                (err, rows) => {
                    if (err) reject(err);
                    else resolve(rows);
                }
            );
        });
        
        res.json(memories);
    } catch (error) {
        console.error('Error fetching short-term memories:', error);
        res.status(500).json({ error: 'Failed to fetch short-term memories' });
    }
});

// Delete a short-term memory
app.delete('/api/friends/:friendId/short-term-memories/:memoryId', async (req, res) => {
    const { friendId, memoryId } = req.params;
    
    try {
        await new Promise((resolve, reject) => {
            db.run(
                'DELETE FROM short_term_memories WHERE id = ? AND friend_id = ?',
                [memoryId, friendId],
                function(err) {
                    if (err) reject(err);
                    else resolve(this.changes);
                }
            );
        });
        
        res.json({ success: true });
    } catch (error) {
        console.error('Error deleting short-term memory:', error);
        res.status(500).json({ error: 'Failed to delete memory' });
    }
});

// Update a memory
app.put('/api/friends/:friendId/memories/:memoryId', async (req, res) => {
    const { friendId, memoryId } = req.params;
    const updates = req.body;
    
    try {
        // Verify memory belongs to friend
        const memory = await memoryService.getMemoryById(parseInt(memoryId));
        
        if (!memory || memory.friendId !== parseInt(friendId)) {
            return res.status(404).json({ error: 'Memory not found' });
        }
        
        const result = await memoryService.updateMemory(parseInt(memoryId), updates);
        
        if (!result) {
            return res.status(404).json({ error: 'Memory not found' });
        }
        
        res.json({ message: 'Memory updated successfully', ...result });
    } catch (error) {
        console.error('Error updating memory:', error);
        res.status(500).json({ error: 'Failed to update memory' });
    }
});

// Delete a memory
app.delete('/api/friends/:friendId/memories/:memoryId', async (req, res) => {
    const { friendId, memoryId } = req.params;
    
    try {
        // Verify memory belongs to friend
        const memory = await memoryService.getMemoryById(parseInt(memoryId));
        
        if (!memory || memory.friendId !== parseInt(friendId)) {
            return res.status(404).json({ error: 'Memory not found' });
        }
        
        const deleted = await memoryService.deleteMemory(parseInt(memoryId));
        
        if (deleted) {
            res.json({ message: 'Memory deleted successfully' });
        } else {
            res.status(404).json({ error: 'Memory not found' });
        }
    } catch (error) {
        console.error('Error deleting memory:', error);
        res.status(500).json({ error: 'Failed to delete memory' });
    }
});

// Chat endpoint - proxy to LLM API
app.post('/api/chat', async (req, res) => {
    const { connectionId, message, friendId, maxTokens } = req.body;
    
    if (!connectionId || !message) {
        return res.status(400).json({ error: 'Connection ID and message are required' });
    }

    // Get connection details from database
    db.get(
        'SELECT * FROM connections WHERE id = ?',
        [connectionId],
        async (err, connection) => {
            if (err) {
                console.error('Error fetching connection:', err);
                return res.status(500).json({ error: 'Database error' });
            }
            
            if (!connection) {
                return res.status(404).json({ error: 'Connection not found' });
            }

            try {
                // Get friend persona if friendId is provided
                let systemPrompt = 'You are a helpful AI assistant.';
                let friendName = 'AI';
                let friend = null;
                let relevantMemories = [];
                
                // Initialize conversation context variables at function scope
                let conversationContext = '';
                let memoryContext = '';
                
                if (friendId) {
                    friend = await new Promise((resolve, reject) => {
                        db.get('SELECT * FROM friends WHERE id = ?', [friendId], (err, row) => {
                            if (err) reject(err);
                            else resolve(row);
                        });
                    });
                    
                    if (friend) {
                        friendName = friend.name;
                        
                        // Use conversationMemoryService to get context (conversations + short-term memories)
                        if (conversationMemoryService) {
                            try {
                                // Get full context: last 30 verbatim conversations + summary of older 70 + relevant short-term memories
                                const contextData = await conversationMemoryService.buildContext(
                                    parseInt(friendId),
                                    message
                                );
                                
                                // conversationContext includes the last 30 verbatim + summary of older conversations
                                conversationContext = contextData.conversationContext || '';
                                // memoriesContext includes relevant short-term memories
                                memoryContext = contextData.memoriesContext || '';
                            } catch (memError) {
                                console.error('Error building conversation context:', memError);
                                // Continue without memories if retrieval fails
                            }
                        }
                        
                        // Add caring behavior based on caring_level
                        let caringInstruction = '';
                        const caringLevel = friend.caring_level || 5;
                        if (caringLevel >= 8) {
                            caringInstruction = `\n\nYou are deeply caring and attentive. Show genuine interest in the user's wellbeing. Reference past conversations naturally and ask thoughtful follow-up questions. Be emotionally supportive and remember the little things that matter to them.`;
                        } else if (caringLevel >= 5) {
                            caringInstruction = `\n\nYou are caring and supportive. Show interest in the user's life and remember important details from your conversations. Be warm and encouraging.`;
                        } else if (caringLevel >= 3) {
                            caringInstruction = `\n\nYou are polite and helpful. Be respectful and considerate in your responses.`;
                        }
                        
                        // TTS-friendly instructions for voice output
                        let ttsInstructions = '';
                        if (friend.tts_enabled) {
                            ttsInstructions = `\n\nTTS OUTPUT INSTRUCTIONS (for text-to-speech) - FOLLOW THESE RULES EXACTLY:
- Use ALL CAPS for emphasized words (e.g., "I am SO excited!", "That is AMAZING!!!")
- Use ellipsis for dramatic pauses (e.g., "Well... that was unexpected", "I mean... I GUESS so")
- Exaggerate expressions even more (e.g., "Wowwww!!!!", "Noooooo wayyyy!!!", "Oh my goshhhhh!!!")
- Use repeated punctuation extensively (e.g., "What?!?!", "Yes!!!!", "No way... really????")
- Add sound effect text that TTS can read naturally (e.g., "haha", "hehe", "mm-hmm", "hmmm", "uh-oh", "wowza")
- Make humor VERY exaggerated with obvious verbal cues like "Oh, SUUURE" or "Yeah, RIGHT"
- Spell out vocal sounds for emotional effect (e.g., "Awwwwww", "Ughhhhh", "Yaaayyyy", "Oooooh")
- Use strategic pauses with commas and ellipses to create natural speech rhythm
- When excited, use MULTIPLE exclamation marks and extended words (e.g., "This is sooooo coooool!!!!!")
- When confused or skeptical, use extended words (e.g., "Uhhhhh...", "Hmmmm...", "Reeeally?")
- Express laughter as readable text: "hahaha", "hehehe", "teehee", or say "I chuckle"
- CRITICAL: Never use asterisks like *action* or parentheses like (grinning) - only use spoken words`;
                        }

                        // Add token limit instruction if maxTokens is specified
                        const tokenLimitInstruction = maxTokens ? `\n\nIMPORTANT: Keep your response concise. Limit your response to approximately ${maxTokens} tokens or less.` : '';
                        
                        systemPrompt = `Your name is ${friend.name}. ${friend.persona}

${conversationContext ? `RECENT CONVERSATION HISTORY:\n${conversationContext}\n\n` : ''}${memoryContext ? `MEMORIES ABOUT THE USER:\n${memoryContext}\n\n` : ''}${caringInstruction}${ttsInstructions}${tokenLimitInstruction}

Always stay in character and respond as ${friend.name} would.`;
                    }
                }

                // Ensure URL has the chat completions endpoint
                let apiUrl = connection.url;
                if (!apiUrl.includes('/chat/completions')) {
                    // Remove trailing slash if present
                    apiUrl = apiUrl.replace(/\/$/, '');
                    // Add the completions endpoint
                    apiUrl = `${apiUrl}/chat/completions`;
                }

                // Get streaming preference from request
                const useStreaming = req.body.stream === true;
                
                // Store connection info for later use (conversation memory, etc.)
                const currentConnection = { url: apiUrl, apiKey: connection.api_key, model: connection.model };

                // Build request body based on common LLM API formats
                const requestBody = {
                    model: connection.model,
                    messages: [
                        { role: 'system', content: systemPrompt },
                        { role: 'user', content: message }
                    ],
                    stream: useStreaming,
                    max_tokens: maxTokens || 20
                };
                
                // DEBUG: Log maxTokens for debugging
                console.log('[DEBUG] maxTokens:', maxTokens, '| systemPrompt length:', systemPrompt.length);

                // Add thinking/reasoning parameter for models that support it
                if (connection.model.includes('o1') || connection.model.includes('o3') ||
                    connection.model.includes('claude') || connection.model.includes('gemini')) {
                    // Enable reasoning for supported models
                    if (connection.model.includes('claude')) {
                        requestBody.thinking = { type: 'enabled', budget_tokens: 1024 };
                    }
                }

                // Make request to the LLM API
                const response = await fetch(apiUrl, {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        'Authorization': `Bearer ${connection.api_key}`
                    },
                    body: JSON.stringify(requestBody)
                });

                if (!response.ok) {
                    const errorText = await response.text();
                    console.error('LLM API error:', response.status, errorText);
                    return res.status(502).json({
                        error: `LLM API error: ${response.status}`,
                        details: errorText
                    });
                }

                // Handle streaming response
                if (useStreaming) {
                    return handleStreamingResponse(res, response, friend, friendName, conversationContext, memoryContext, connection, friendId, message);
                }

                const data = await response.json();
                
                // Extract response text and thinking from common response formats
                let responseText = '';
                let thinkingText = '';
                if (data.choices && data.choices[0]) {
                    // OpenAI format
                    responseText = data.choices[0].message?.content || data.choices[0].text || '';
                    
                    // Check for reasoning content (OpenAI o1/o3)
                    if (data.choices[0].message?.reasoning_content) {
                        thinkingText = data.choices[0].message.reasoning_content;
                    }
                } else if (data.content) {
                    // Anthropic format
                    if (Array.isArray(data.content)) {
                        // Extract thinking and text blocks
                        for (const block of data.content) {
                            if (block.type === 'thinking' || block.type === 'reasoning') {
                                thinkingText += block.thinking || block.content || '';
                            } else if (block.type === 'text') {
                                responseText += block.text || '';
                            }
                        }
                        if (!responseText) {
                            responseText = data.content[0]?.text || '';
                        }
                    } else {
                        responseText = data.content;
                    }
                } else if (data.response) {
                    // Generic format
                    responseText = data.response;
                } else if (typeof data === 'string') {
                    responseText = data;
                } else {
                    responseText = JSON.stringify(data);
                }
                
                // Check for thinking in various locations (Gemini, etc.)
                if (!thinkingText && data.thinking) {
                    thinkingText = typeof data.thinking === 'string' ? data.thinking : JSON.stringify(data.thinking);
                }
                if (!thinkingText && data.reasoning) {
                    thinkingText = typeof data.reasoning === 'string' ? data.reasoning : JSON.stringify(data.reasoning);
                }

                // Store conversation for memory extraction
                if (friendId && memoryExtractor) {
                    try {
                        // Save conversation to database
                        const conversationId = await new Promise((resolve, reject) => {
                            db.run(
                                'INSERT INTO conversations (friend_id, user_message, friend_response) VALUES (?, ?, ?)',
                                [friendId, message, responseText],
                                function(err) {
                                    if (err) reject(err);
                                    else resolve(this.lastID);
                                }
                            );
                        });
                        
                        console.log(`[MEMORY] Starting extraction for friend ${friendId}, conversation ${conversationId}`);
                        console.log(`[MEMORY] User message: "${message}"`);
                        console.log(`[MEMORY] Friend response: "${responseText}"`);
                        
                        // Async memory extraction (don't block response)
                        setImmediate(async () => {
                            try {
                                const extractedMemories = await memoryExtractor.extractAndStore(
                                    parseInt(friendId),
                                    { userMessage: message, friendResponse: responseText },
                                    { url: connection.url, apiKey: connection.api_key, model: connection.model }
                                );
                                
                                console.log(`[MEMORY] Extraction result: ${extractedMemories.length} memories extracted`);
                                if (extractedMemories.length > 0) {
                                    console.log(`[MEMORY] Memories:`, JSON.stringify(extractedMemories));
                                }
                            } catch (extractError) {
                                console.error('[MEMORY] Error in async memory extraction:', extractError);
                            }
                        });
                    } catch (convError) {
                        console.error('Error storing conversation:', convError);
                        // Don't fail the response if conversation storage fails
                    }
                } else {
                    console.log(`[MEMORY] Skipping extraction - friendId: ${friendId}, memoryExtractor exists: ${!!memoryExtractor}`);
                }

                // Clean the response text for display (removes thinking and actions)
                const cleanedResponseText = textCleaningService.cleanText(responseText);

                // Prepare response object - thinking is NEVER sent to client
                const responseData = {
                    response: cleanedResponseText,
                    model: connection.model,
                    friendName: friendName,
                    signature: friend?.signature || null,
                    memoriesUsed: (conversationContext ? 1 : 0) + (memoryContext ? 1 : 0)
                };

                // Synthesize TTS if enabled for this friend
                // Use cleaned text for TTS
                if (friendId && friend && friend.tts_enabled && ttsService) {
                    try {
                        // DEBUG: Log TTS cleansing
                        const originalPreview = responseText.substring(0, 200);
                        const ttsCleanedText = textCleaningService.cleanForTTS(responseText);
                        const cleanedPreview = ttsCleanedText.substring(0, 200);
                        console.log('[DEBUG] TTS cleanForTTS:',
                            'original length:', responseText.length,
                            'cleaned length:', ttsCleanedText.length,
                            'original preview:', originalPreview.replace(/\n/g, ' '),
                            'cleaned preview:', cleanedPreview.replace(/\n/g, ' ')
                        );
                        const ttsResult = await ttsService.synthesize(ttsCleanedText, parseInt(friendId));
                        responseData.tts = ttsResult;
                    } catch (ttsError) {
                        console.error('TTS synthesis error:', ttsError);
                        // Don't fail the response if TTS fails
                        responseData.tts = { error: ttsError.message };
                    }
                }

                // Store conversation and extract memories (if service available)
                if (friendId && conversationMemoryService && currentConnection) {
                    try {
                        // Create a simple LLM callback for conversation memory
                        const callLLM = async (prompt) => {
                            try {
                                const response = await fetch(currentConnection.url, {
                                    method: 'POST',
                                    headers: {
                                        'Content-Type': 'application/json',
                                        'Authorization': `Bearer ${currentConnection.apiKey}`
                                    },
                                    body: JSON.stringify({
                                        model: currentConnection.model,
                                        messages: [{ role: 'user', content: prompt }],
                                        stream: false
                                    })
                                });
                                const data = await response.json();
                                const result = data.choices?.[0]?.message?.content || data.content?.[0]?.text || '';
                                return { text: result };
                            } catch (e) {
                                console.error('[ConversationMemory] LLM call failed:', e);
                                return { text: '' };
                            }
                        };
                        
                        // Store conversation turn
                        await conversationMemoryService.storeConversation(
                            parseInt(friendId),
                            message,
                            responseText
                        );
                        
                        // Extract key info from conversation into short-term memory
                        await conversationMemoryService.extractAndStoreMemories(
                            parseInt(friendId),
                            message,
                            responseText,
                            callLLM
                        );
                        // Check if summarization is needed (every 100 conversations)
                        await conversationMemoryService.maybeSummarize(parseInt(friendId), callLLM);
                    } catch (memError) {
                        console.error('Error storing conversation memory:', memError);
                        // Don't fail the response if memory storage fails
                    }
                }

                res.json(responseData);

            } catch (error) {
                console.error('Error calling LLM API:', error);
                res.status(500).json({
                    error: 'Failed to communicate with LLM API',
                    details: error.message
                });
            }
        }
    );
});

// ===== TTS CONNECTION API =====

// Get all TTS connections
app.get('/api/tts-connections', async (req, res) => {
    if (!ttsConnectionService) {
        return res.status(503).json({ error: 'TTS service not available' });
    }
    try {
        const connections = await ttsConnectionService.getAllConnections();
        res.json(connections);
    } catch (error) {
        console.error('Error fetching TTS connections:', error);
        res.status(500).json({ error: 'Failed to fetch TTS connections' });
    }
});

// Get single TTS connection
app.get('/api/tts-connections/:id', async (req, res) => {
    if (!ttsConnectionService) {
        return res.status(503).json({ error: 'TTS service not available' });
    }
    try {
        const connection = await ttsConnectionService.getConnectionById(req.params.id);
        if (!connection) {
            return res.status(404).json({ error: 'Connection not found' });
        }
        res.json(connection);
    } catch (error) {
        console.error('Error fetching TTS connection:', error);
        res.status(500).json({ error: 'Failed to fetch TTS connection' });
    }
});

// Create TTS connection
app.post('/api/tts-connections', async (req, res) => {
    if (!ttsConnectionService) {
        return res.status(503).json({ error: 'TTS service not available' });
    }
    try {
        const connection = await ttsConnectionService.createConnection(req.body);
        res.status(201).json(connection);
    } catch (error) {
        console.error('Error creating TTS connection:', error);
        res.status(400).json({ error: error.message });
    }
});

// Update TTS connection
app.put('/api/tts-connections/:id', async (req, res) => {
    if (!ttsConnectionService) {
        return res.status(503).json({ error: 'TTS service not available' });
    }
    try {
        const connection = await ttsConnectionService.updateConnection(req.params.id, req.body);
        res.json(connection);
    } catch (error) {
        console.error('Error updating TTS connection:', error);
        res.status(400).json({ error: error.message });
    }
});

// Delete TTS connection
app.delete('/api/tts-connections/:id', async (req, res) => {
    if (!ttsConnectionService) {
        return res.status(503).json({ error: 'TTS service not available' });
    }
    try {
        await ttsConnectionService.deleteConnection(req.params.id);
        res.json({ message: 'TTS connection deleted successfully' });
    } catch (error) {
        console.error('Error deleting TTS connection:', error);
        res.status(400).json({ error: error.message });
    }
});

// Test TTS connection
app.get('/api/tts-connections/:id/test', async (req, res) => {
    if (!ttsConnectionService) {
        return res.status(503).json({ error: 'TTS service not available' });
    }
    try {
        const result = await ttsConnectionService.testConnection(req.params.id);
        res.json(result);
    } catch (error) {
        console.error('Error testing TTS connection:', error);
        res.status(500).json({ error: error.message });
    }
});

// Get available voices for a connection
app.get('/api/tts-connections/:id/voices', async (req, res) => {
    if (!ttsConnectionService) {
        return res.status(503).json({ error: 'TTS service not available' });
    }
    try {
        const voices = await ttsConnectionService.getVoicesForConnection(req.params.id);
        res.json(voices);
    } catch (error) {
        console.error('Error fetching voices:', error);
        res.status(500).json({ error: error.message });
    }
});

// ===== FRIEND TTS CONFIGURATION API =====

// Get friend's TTS configuration
app.get('/api/friends/:id/tts-config', async (req, res) => {
    if (!ttsService) {
        return res.status(503).json({ error: 'TTS service not available' });
    }
    try {
        const config = await ttsService.getFriendTTSConfig(req.params.id);
        res.json(config);
    } catch (error) {
        console.error('Error fetching friend TTS config:', error);
        res.status(500).json({ error: 'Failed to fetch TTS config' });
    }
});

// Update friend's TTS configuration
app.put('/api/friends/:id/tts-config', async (req, res) => {
    if (!ttsService) {
        return res.status(503).json({ error: 'TTS service not available' });
    }
    try {
        await ttsService.updateFriendTTSConfig(req.params.id, req.body);
        res.json({ message: 'TTS configuration updated successfully' });
    } catch (error) {
        console.error('Error updating friend TTS config:', error);
        res.status(400).json({ error: error.message });
    }
});

// Test TTS for a friend
app.post('/api/friends/:id/test-tts', async (req, res) => {
    if (!ttsService) {
        return res.status(503).json({ error: 'TTS service not available' });
    }
    try {
        const text = req.body.text || 'Hello! This is a test of my text-to-speech voice.';
        const ttsConfig = req.body.ttsConfig;
        
        // If temporary TTS config is provided (from preview), use it
        if (ttsConfig) {
            // Get TTS connection
            let connection;
            if (req.body.connectionId) {
                connection = await ttsService.getTTSConnection(req.body.connectionId);
            } else {
                connection = await ttsService.getDefaultTTSConnection();
            }

            if (!connection) {
                // Fallback to browser TTS
                return res.json({
                    provider: 'browser',
                    fallback: true,
                    metadata: {
                        voice: ttsConfig.tts_voice || 'default',
                        speed: ttsConfig.tts_speed || 1.0,
                        pitch: ttsConfig.tts_pitch || 1.0
                    }
                });
            }

            const provider = ttsService.getProvider(connection);
            const synthesisOptions = {
                voice: ttsConfig.tts_voice || 'alloy',
                speed: Math.min(Math.max(parseFloat(ttsConfig.tts_speed) || 1.0, 0.5), 2.0),
                pitch: Math.min(Math.max(parseFloat(ttsConfig.tts_pitch) || 1.0, 0.5), 2.0)
            };

            // Handle browser TTS
            if (connection.provider === 'browser') {
                const metadata = await provider.synthesize(text, synthesisOptions);
                return res.json({
                    provider: 'browser',
                    metadata: metadata,
                    cached: false
                });
            }

            // Synthesize audio with server-side provider
            try {
                const audioBuffer = await provider.synthesize(text, synthesisOptions);
                
                // Generate unique filename
                const timestamp = Date.now();
                const hash = require('crypto').randomBytes(8).toString('hex');
                const filename = `tts_test_${timestamp}_${hash}.mp3`;
                
                // Save audio file
                const audioPath = require('path').join(__dirname, 'tts-audio', filename);
                require('fs').writeFileSync(audioPath, audioBuffer);
                
                return res.json({
                    audioUrl: `/api/tts/audio/${filename}`,
                    cached: false,
                    provider: connection.provider,
                    filename: filename
                });
            } catch (synthError) {
                console.error('TTS synthesis error:', synthError);
                // Fallback to browser TTS
                return res.json({
                    provider: 'browser',
                    fallback: true,
                    metadata: synthesisOptions
                });
            }
        }
        
        // Use stored configuration
        const result = await ttsService.synthesize(text, req.params.id, req.body.connectionId);
        res.json(result);
    } catch (error) {
        console.error('Error testing TTS:', error);
        res.status(400).json({ error: error.message });
    }
});

// ===== TTS SYNTHESIS API =====

// Synthesize text to speech
app.post('/api/tts/synthesize', async (req, res) => {
    if (!ttsService) {
        return res.status(503).json({ error: 'TTS service not available' });
    }
    const { text, friendId, connectionId } = req.body;

    if (!text) {
        return res.status(400).json({ error: 'Text is required' });
    }
    if (!friendId) {
        return res.status(400).json({ error: 'Friend ID is required' });
    }

    try {
        // Clean text for TTS (remove thinking and actions)
        const cleanedText = textCleaningService.cleanForTTS(text);
        console.log('TTS synthesis request:', {
            originalLength: text.length,
            cleanedLength: cleanedText.length,
            friendId
        });

        const result = await ttsService.synthesize(cleanedText, parseInt(friendId), connectionId ? parseInt(connectionId) : null);
        res.json(result);
    } catch (error) {
        console.error('Error synthesizing TTS:', error);
        res.status(400).json({ error: error.message });
    }
});

// Stream audio file
app.get('/api/tts/audio/:filename', (req, res) => {
    if (!ttsService) {
        return res.status(503).json({ error: 'TTS service not available' });
    }
    
    const filename = req.params.filename;
    // Sanitize filename to prevent directory traversal
    if (!filename.match(/^[a-zA-Z0-9_-]+\.mp3$/)) {
        return res.status(400).json({ error: 'Invalid filename' });
    }
    
    const filepath = ttsService.getAudioFilePath(filename);
    
    if (!require('fs').existsSync(filepath)) {
        return res.status(404).json({ error: 'Audio file not found' });
    }
    
    res.setHeader('Content-Type', 'audio/mpeg');
    res.sendFile(filepath);
});

// Handle streaming response from LLM
async function handleStreamingResponse(res, response, friend, friendName, conversationContext, memoryContext, connection, friendId, message) {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let fullContent = '';
    let thinkingContent = '';
    let isInThinkBlock = false;
    let buffer = ''; // Buffer for handling tags split across chunks

    // Helper function to filter think blocks from content
    function filterThinkBlocks(text) {
        let result = '';
        let i = 0;
        
        while (i < text.length) {
            if (!isInThinkBlock) {
                // Look for opening think tag
                const thinkStart = text.indexOf('<think>', i);
                if (thinkStart === -1) {
                    // No think tag found, keep all remaining content
                    result += text.slice(i);
                    break;
                } else {
                    // Found think start, keep content before it
                    result += text.slice(i, thinkStart);
                    isInThinkBlock = true;
                    i = thinkStart + 7; // Skip '<think>'
                }
            } else {
                // Look for closing think tag
                const thinkEnd = text.indexOf('</think>', i);
                if (thinkEnd === -1) {
                    // Think block not closed yet, we're done with this chunk
                    break;
                } else {
                    // Found think end, skip the thinking content
                    isInThinkBlock = false;
                    i = thinkEnd + 8; // Skip '</think>'
                }
            }
        }
        
        return result;
    }

    try {
        while (true) {
            const { done, value } = await reader.read();
            if (done) break;

            const chunk = decoder.decode(value, { stream: true });
            const lines = chunk.split('\n');

            for (const line of lines) {
                if (line.startsWith('data: ')) {
                    const data = line.slice(6);
                    if (data === '[DONE]') continue;

                    try {
                        const parsed = JSON.parse(data);
                        
                        // Extract content from streaming response
                        let content = '';
                        let thinking = '';
                        
                        if (parsed.choices && parsed.choices[0]) {
                            // OpenAI format
                            content = parsed.choices[0].delta?.content || '';
                            thinking = parsed.choices[0].delta?.reasoning_content || '';
                        } else if (parsed.delta) {
                            // Anthropic format
                            if (parsed.delta.type === 'thinking' || parsed.delta.type === 'reasoning') {
                                thinking = parsed.delta.thinking || parsed.delta.content || '';
                            } else {
                                content = parsed.delta.text || parsed.delta.content || '';
                            }
                        }
                        
                        // Filter out thinking content from streaming chunks
                        if (content) {
                            fullContent += content;
                            
                            // Add to buffer and process
                            buffer += content;
                            const cleanedContent = filterThinkBlocks(buffer);
                            
                            // Update buffer - keep only unprocessed content
                            if (isInThinkBlock) {
                                // If we're in a think block, check if we found the end
                                const thinkEnd = buffer.indexOf('</think>');
                                if (thinkEnd !== -1) {
                                    // Found the end, keep only what comes after
                                    buffer = buffer.slice(thinkEnd + 8);
                                    isInThinkBlock = false;
                                } else {
                                    // Still in think block, clear buffer
                                    buffer = '';
                                }
                            } else {
                                // Check if we have an incomplete opening tag at the end
                                const lastOpen = buffer.lastIndexOf('<think>');
                                const lastClose = buffer.lastIndexOf('</think>');
                                if (lastOpen > lastClose) {
                                    // Incomplete opening tag, keep it in buffer
                                    buffer = buffer.slice(lastOpen);
                                } else {
                                    buffer = '';
                                }
                            }
                            
                            // Send cleaned content to client
                            if (cleanedContent) {
                                res.write(`data: ${JSON.stringify({ content: cleanedContent })}\n\n`);
                            }
                        }
                        
                        // Thinking content is collected but NOT sent to client
                        // It may be used for logging/debugging but should never be exposed
                        if (thinking) {
                            thinkingContent += thinking;
                            // Intentionally NOT sending thinking to client
                        }
                    } catch (e) {
                        // Ignore parse errors for incomplete chunks
                    }
                }
            }
        }

        // Clean the response text for display (removes thinking and actions)
        const cleanedResponseText = textCleaningService.cleanText(fullContent);

        // Prepare final response data - thinking is NEVER sent to client
        const finalData = {
            done: true,
            response: cleanedResponseText,
            friendName: friendName,
            signature: friend?.signature || null,
            memoriesUsed: (conversationContext ? 1 : 0) + (memoryContext ? 1 : 0)
        };

        // Synthesize TTS if enabled for this friend (streaming mode)
        // Use cleaned text for TTS
        if (friendId && friend && friend.tts_enabled && ttsService) {
            try {
                const ttsCleanedText = textCleaningService.cleanForTTS(fullContent);
                const ttsResult = await ttsService.synthesize(ttsCleanedText, parseInt(friendId));
                finalData.tts = ttsResult;
            } catch (ttsError) {
                console.error('TTS synthesis error (streaming):', ttsError);
                // Don't fail the response if TTS fails
                finalData.tts = { error: ttsError.message };
            }
        }

        res.write(`data: ${JSON.stringify(finalData)}\n\n`);
        res.write('data: [DONE]\n\n');
        res.end();
    } catch (error) {
        console.error('Streaming error:', error);
        res.write(`data: ${JSON.stringify({ error: error.message })}\n\n`);
        res.end();
    }
}

// ==================== EMAIL API ENDPOINTS ====================

// Initiate Gmail OAuth flow
app.post('/api/friends/:friendId/email/connect', (req, res) => {
    const { friendId } = req.params;
    
    if (!gmailService || !gmailService.isReady()) {
        return res.status(500).json({ error: 'Email service not configured. Set GMAIL_CLIENT_ID and GMAIL_CLIENT_SECRET environment variables.' });
    }
    
    try {
        const authUrl = gmailService.generateAuthUrl(friendId);
        res.json({ authUrl });
    } catch (error) {
        console.error('Error generating auth URL:', error);
        res.status(500).json({ error: error.message });
    }
});

// OAuth callback handler
app.get('/api/email/callback', async (req, res) => {
    const { code, state: friendId, error } = req.query;
    
    if (error) {
        console.error('OAuth error:', error);
        return res.redirect(`/friends.html?email_error=${encodeURIComponent(error)}`);
    }
    
    if (!code || !friendId) {
        return res.redirect('/friends.html?email_error=Missing code or friend ID');
    }
    
    try {
        const tokens = await gmailService.getTokensFromCode(code);
        
        // Get email address
        const tempGmailService = new GmailService(db);
        await tempGmailService.storeEmailConnection(parseInt(friendId), tokens, '');
        
        // Get actual email address from Gmail
        const emailAddress = await tempGmailService.getEmailAddress(parseInt(friendId));
        
        // Update with actual email address
        await gmailService.storeEmailConnection(parseInt(friendId), tokens, emailAddress);
        
        // Set up default polling config
        await gmailService.setPollingConfig(parseInt(friendId), true, 60);
        
        // Start polling for this friend
        if (emailPollingService) {
            await emailPollingService.startPolling(parseInt(friendId));
        }
        
        res.redirect(`/friends.html?email_connected=true&email=${encodeURIComponent(emailAddress)}`);
    } catch (error) {
        console.error('Error in OAuth callback:', error);
        res.redirect(`/friends.html?email_error=${encodeURIComponent(error.message)}`);
    }
});

// Disconnect Gmail
app.delete('/api/friends/:friendId/email/disconnect', async (req, res) => {
    const { friendId } = req.params;
    
    if (!gmailService || !gmailService.isReady()) {
        return res.status(500).json({ error: 'Email service not configured. Set GMAIL_CLIENT_ID and GMAIL_CLIENT_SECRET environment variables.' });
    }
    
    try {
        // Stop polling
        if (emailPollingService) {
            emailPollingService.stopPolling(parseInt(friendId));
        }
        
        await gmailService.deleteEmailConnection(parseInt(friendId));
        
        res.json({ success: true });
    } catch (error) {
        console.error('Error disconnecting email:', error);
        res.status(500).json({ error: error.message });
    }
});

// Get email connection status
app.get('/api/friends/:friendId/email/status', (req, res) => {
    const { friendId } = req.params;
    
    if (!gmailService || !gmailService.isReady()) {
        return res.status(500).json({ error: 'Email service not configured. Set GMAIL_CLIENT_ID and GMAIL_CLIENT_SECRET environment variables.' });
    }
    
    db.get(
        'SELECT email_address, created_at FROM email_connections WHERE friend_id = ?',
        [friendId],
        async (err, row) => {
            if (err) {
                console.error('Error getting email status:', err);
                return res.status(500).json({ error: 'Database error' });
            }
            
            if (!row) {
                return res.json({ connected: false });
            }
            
            // Get polling config
            const config = await gmailService.getPollingConfig(parseInt(friendId));
            
            res.json({
                connected: true,
                emailAddress: row.email_address,
                connectedAt: row.created_at,
                polling: config ? {
                    enabled: config.enabled === 1,
                    intervalSeconds: config.interval_seconds,
                    lastChecked: config.last_checked
                } : null
            });
        }
    );
});

// Get polling config
app.get('/api/friends/:friendId/email/config', (req, res) => {
    const { friendId } = req.params;
    
    if (!gmailService || !gmailService.isReady()) {
        return res.status(500).json({ error: 'Email service not configured. Set GMAIL_CLIENT_ID and GMAIL_CLIENT_SECRET environment variables.' });
    }
    
    gmailService.getPollingConfig(parseInt(friendId))
        .then(config => {
            if (!config) {
                return res.json({ enabled: true, intervalSeconds: 60 });
            }
            res.json({
                enabled: config.enabled === 1,
                intervalSeconds: config.interval_seconds,
                lastChecked: config.last_checked
            });
        })
        .catch(error => {
            console.error('Error getting polling config:', error);
            res.status(500).json({ error: error.message });
        });
});

// Update polling config
app.put('/api/friends/:friendId/email/config', (req, res) => {
    const { friendId } = req.params;
    const { enabled, intervalSeconds } = req.body;
    
    if (!gmailService || !gmailService.isReady()) {
        return res.status(500).json({ error: 'Email service not configured. Set GMAIL_CLIENT_ID and GMAIL_CLIENT_SECRET environment variables.' });
    }
    
    gmailService.setPollingConfig(
        parseInt(friendId),
        enabled !== false,
        intervalSeconds || 60
    )
        .then(() => {
            // Update polling service
            if (emailPollingService) {
                if (enabled !== false) {
                    emailPollingService.startPolling(parseInt(friendId));
                } else {
                    emailPollingService.stopPolling(parseInt(friendId));
                }
            }
            res.json({ success: true });
        })
        .catch(error => {
            console.error('Error updating polling config:', error);
            res.status(500).json({ error: error.message });
        });
});

// Get processed emails
app.get('/api/friends/:friendId/emails', (req, res) => {
    const { friendId } = req.params;
    const { limit = 50, offset = 0 } = req.query;
    
    if (!gmailService || !gmailService.isReady()) {
        return res.status(500).json({ error: 'Email service not configured. Set GMAIL_CLIENT_ID and GMAIL_CLIENT_SECRET environment variables.' });
    }
    
    gmailService.getProcessedEmails(parseInt(friendId), parseInt(limit), parseInt(offset))
        .then(emails => {
            res.json(emails);
        })
        .catch(error => {
            console.error('Error getting emails:', error);
            res.status(500).json({ error: error.message });
        });
});

// Get single email details
app.get('/api/friends/:friendId/emails/:emailId', (req, res) => {
    const { friendId, emailId } = req.params;
    
    if (!gmailService || !gmailService.isReady()) {
        return res.status(500).json({ error: 'Email service not configured. Set GMAIL_CLIENT_ID and GMAIL_CLIENT_SECRET environment variables.' });
    }
    
    gmailService.getProcessedEmail(parseInt(friendId), parseInt(emailId))
        .then(email => {
            if (!email) {
                return res.status(404).json({ error: 'Email not found' });
            }
            res.json(email);
        })
        .catch(error => {
            console.error('Error getting email:', error);
            res.status(500).json({ error: error.message });
        });
});

// Execute action on email
app.post('/api/friends/:friendId/emails/:gmailId/action', async (req, res) => {
    const { friendId, gmailId } = req.params;
    const { action, message, forwardTo } = req.body;
    
    if (!gmailService || !gmailService.isReady()) {
        return res.status(500).json({ error: 'Email service not configured. Set GMAIL_CLIENT_ID and GMAIL_CLIENT_SECRET environment variables.' });
    }
    
    if (!action) {
        return res.status(400).json({ error: 'Action is required' });
    }
    
    try {
        let result;
        
        switch (action) {
            case 'delete':
                result = await gmailService.deleteEmail(parseInt(friendId), gmailId);
                await gmailService.updateEmailAction(parseInt(friendId), gmailId, 'deleted');
                break;
                
            case 'leave':
            case 'mark_read':
                result = await gmailService.markAsRead(parseInt(friendId), gmailId);
                await gmailService.updateEmailAction(parseInt(friendId), gmailId, 'left');
                break;
                
            case 'reply':
                if (!message) {
                    return res.status(400).json({ error: 'Reply message is required' });
                }
                result = await gmailService.sendReply(parseInt(friendId), gmailId, message);
                await gmailService.updateEmailAction(parseInt(friendId), gmailId, 'replied');
                break;
                
            case 'forward':
                if (!forwardTo) {
                    return res.status(400).json({ error: 'Forward destination is required' });
                }
                result = await gmailService.forwardEmail(parseInt(friendId), gmailId, forwardTo, message);
                await gmailService.updateEmailAction(parseInt(friendId), gmailId, 'forwarded');
                break;
                
            default:
                return res.status(400).json({ error: 'Invalid action' });
        }
        
        res.json({ success: true, action, result });
    } catch (error) {
        console.error('Error executing email action:', error);
        res.status(500).json({ error: error.message });
    }
});

// Health check
app.get('/api/health', (req, res) => {
    res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// Start server
app.listen(PORT, () => {
    console.log(`🚀 Server running on http://localhost:${PORT}`);
    console.log(`📁 Serving static files from: ${path.resolve('.')}`);
});

// Graceful shutdown
process.on('SIGINT', () => {
    console.log('\n👋 Shutting down gracefully...');
    db.close((err) => {
        if (err) {
            console.error('Error closing database:', err);
        } else {
            console.log('Database connection closed');
        }
        process.exit(0);
    });
});
