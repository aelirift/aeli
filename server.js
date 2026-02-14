const express = require('express');
const sqlite3 = require('sqlite3').verbose();
const path = require('path');
const bodyParser = require('body-parser');
const cors = require('cors');

const app = express();
const PORT = process.env.PORT || 3001;

// Middleware
app.use(cors());
app.use(bodyParser.json());
app.use(express.static('.'));

// Initialize SQLite database
const db = new sqlite3.Database('./aeli.db', (err) => {
    if (err) {
        console.error('Error opening database:', err);
    } else {
        console.log('Connected to SQLite database');
        initDatabase();
    }
});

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
            is_default INTEGER DEFAULT 0,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )
    `, (err) => {
        if (err) {
            console.error('Error creating friends table:', err);
        } else {
            console.log('Database initialized');
        }
    });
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
    
    if (!name || !model || !url || !apiKey) {
        return res.status(400).json({ error: 'All fields are required' });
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
        'SELECT id, name, persona, skills, is_default as isDefault, created_at, updated_at FROM friends ORDER BY is_default DESC, created_at DESC',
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
        'SELECT id, name, persona, skills, is_default as isDefault, created_at, updated_at FROM friends WHERE id = ?',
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
    const { name, persona, skills, isDefault } = req.body;
    
    if (!name || !persona || !skills) {
        return res.status(400).json({ error: 'Name, persona, and skills are required' });
    }

    const isDefaultValue = isDefault ? 1 : 0;

    db.serialize(() => {
        // If this is set as default, unset any existing default
        if (isDefaultValue) {
            db.run('UPDATE friends SET is_default = 0 WHERE is_default = 1');
        }

        db.run(
            'INSERT INTO friends (name, persona, skills, is_default) VALUES (?, ?, ?, ?)',
            [name, persona, skills, isDefaultValue],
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
                        isDefault: isDefaultValue,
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
    const { name, persona, skills, isDefault } = req.body;
    
    if (!name || !persona || !skills) {
        return res.status(400).json({ error: 'Name, persona, and skills are required' });
    }

    const isDefaultValue = isDefault ? 1 : 0;

    db.serialize(() => {
        // If this is set as default, unset any existing default
        if (isDefaultValue) {
            db.run('UPDATE friends SET is_default = 0 WHERE is_default = 1 AND id != ?', [id]);
        }

        db.run(
            'UPDATE friends SET name = ?, persona = ?, skills = ?, is_default = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
            [name, persona, skills, isDefaultValue, id],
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
                        isDefault: isDefaultValue,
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

// Chat endpoint - proxy to LLM API
app.post('/api/chat', async (req, res) => {
    const { connectionId, message, friendId } = req.body;
    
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
                
                if (friendId) {
                    const friend = await new Promise((resolve, reject) => {
                        db.get('SELECT * FROM friends WHERE id = ?', [friendId], (err, row) => {
                            if (err) reject(err);
                            else resolve(row);
                        });
                    });
                    
                    if (friend) {
                        friendName = friend.name;
                        systemPrompt = `Your name is ${friend.name}. ${friend.persona}

Your skills include: ${friend.skills}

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

                // Build request body based on common LLM API formats
                const requestBody = {
                    model: connection.model,
                    messages: [
                        { role: 'system', content: systemPrompt },
                        { role: 'user', content: message }
                    ],
                    stream: false
                };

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

                const data = await response.json();
                
                // Extract response text from common response formats
                let responseText = '';
                if (data.choices && data.choices[0]) {
                    // OpenAI format
                    responseText = data.choices[0].message?.content || data.choices[0].text || '';
                } else if (data.content) {
                    // Anthropic format
                    responseText = data.content[0]?.text || data.content;
                } else if (data.response) {
                    // Generic format
                    responseText = data.response;
                } else if (typeof data === 'string') {
                    responseText = data;
                } else {
                    responseText = JSON.stringify(data);
                }

                res.json({
                    response: responseText,
                    model: connection.model
                });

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
