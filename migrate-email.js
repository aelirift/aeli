/**
 * Migration script to add email tables to an existing database
 * Run with: node migrate-email.js
 */

const sqlite3 = require('sqlite3').verbose();

const db = new sqlite3.Database('./aeli.db', (err) => {
    if (err) {
        console.error('Error opening database:', err);
        process.exit(1);
    }
    console.log('Connected to SQLite database');
    runMigrations();
});

function runMigrations() {
    console.log('Running email migrations...');
    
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
            console.log('Email connections table ready');
        }
        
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
                console.log('Email polling config table ready');
            }
            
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
                    console.log('Processed emails table ready');
                }
                
                // Create indexes
                db.run('CREATE INDEX IF NOT EXISTS idx_processed_emails_friend_id ON processed_emails(friend_id)');
                db.run('CREATE INDEX IF NOT EXISTS idx_processed_emails_processed_at ON processed_emails(processed_at)');
                db.run('CREATE INDEX IF NOT EXISTS idx_email_polling_config_friend_id ON email_polling_config(friend_id)');
                
                console.log('Email indexes ready');
                console.log('Email migrations complete!');
                
                db.close((err) => {
                    if (err) {
                        console.error('Error closing database:', err);
                    } else {
                        console.log('Database connection closed');
                    }
                    process.exit(0);
                });
            });
        });
    });
}
