const sqlite3 = require('sqlite3').verbose();
const db = new sqlite3.Database('aeli.db');

db.serialize(() => {
    // Create memory_attributes table
    db.run(`CREATE TABLE IF NOT EXISTS memory_attributes (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        memory_id INTEGER NOT NULL,
        attr_key TEXT NOT NULL,
        attr_value TEXT,
        FOREIGN KEY (memory_id) REFERENCES memories(id) ON DELETE CASCADE
    )`);
    
    // Create indexes
    db.run(`CREATE INDEX IF NOT EXISTS idx_memory_attributes_memory_id ON memory_attributes(memory_id)`);
    db.run(`CREATE INDEX IF NOT EXISTS idx_memory_attributes_key ON memory_attributes(attr_key)`);
    
    console.log('memory_attributes table and indexes created');
});

db.close(() => {
    console.log('Done');
    process.exit(0);
});
