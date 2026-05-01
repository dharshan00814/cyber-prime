const { Client, GatewayIntentBits, Collection, ActivityType, Events, Routes, REST } = require('discord.js');
require('dotenv').config();
const fs = require('fs');
const path = require('path');
const http = require('http');

const TOKEN = process.env.BOT_TOKEN?.trim();
const DEV_GUILD_ID = process.env.DEV_GUILD_ID?.trim();
const SUPABASE_URL = process.env.SUPABASE_URL?.trim();
const SUPABASE_KEY = process.env.SUPABASE_KEY?.trim();

// Check environment
if (!SUPABASE_URL) {
    console.log('WARNING: SUPABASE_URL is missing. Cogs using Supabase may fail to load.');
}
if (!SUPABASE_KEY) {
    console.log('WARNING: SUPABASE_KEY is missing. Cogs using Supabase may fail to load.');
}

// Initialize Discord client with intents
const client = new Client({
    intents: [
        GatewayIntentBits.Guilds,
        GatewayIntentBits.GuildMessages,
        GatewayIntentBits.MessageContent,
        GatewayIntentBits.GuildMembers,
    ],
    commandPrefix: '!',
});

// Store commands collection
client.commands = new Collection();
client.commandArray = [];

// Load all command modules
async function loadCommands() {
    const commandsDir = path.join(__dirname, 'commands');
    
    // Create commands directory if it doesn't exist
    if (!fs.existsSync(commandsDir)) {
        console.log('Commands directory does not exist, creating...');
        fs.mkdirSync(commandsDir, { recursive: true });
    }

    const commandFiles = fs.readdirSync(commandsDir).filter(file => file.endsWith('.js'));
    
    let loadedCount = 0;
    for (const file of commandFiles) {
        try {
            const commandModule = require(path.join(commandsDir, file));
            const commands = commandModule.default || commandModule;
            
            if (Array.isArray(commands)) {
                for (const cmd of commands) {
                    if (cmd.data && cmd.execute) {
                        client.commands.set(cmd.data.name, cmd);
                        client.commandArray.push(cmd);
                        console.log(`Loaded command: ${cmd.data.name}`);
                        loadedCount++;
                    }
                }
            } else if (commands.data && commands.execute) {
                client.commands.set(commands.data.name, commands);
                client.commandArray.push(commands);
                console.log(`Loaded command: ${commands.data.name}`);
                loadedCount++;
            }
        } catch (error) {
            console.log(`Failed to load command file ${file}:`, error.message);
        }
    }
    
    console.log(`Loaded ${loadedCount} commands total.`);
    return loadedCount;
}

// Load Supabase database
function loadDatabase() {
    const dbDir = path.join(__dirname, 'database');
    if (fs.existsSync(dbDir)) {
        try {
            require(path.join(dbDir, 'supabase.js'));
            console.log('Database initialized.');
        } catch (e) {
            console.log('Database initialization note:', e.message);
        }
    }
}

// Sync slash commands with Discord
async function syncCommands() {
    const commands = client.commandArray.map(cmd => cmd.data.toJSON());

    const rest = new REST({ version: '10' }).setToken(TOKEN);
    
    try {
        if (DEV_GUILD_ID && /^\d+$/.test(DEV_GUILD_ID)) {
            await rest.put(
                Routes.applicationGuildCommands(client.user.id, DEV_GUILD_ID),
                { body: commands }
            );
            console.log(`Synced ${commands.length} slash commands to guild ${DEV_GUILD_ID}.`);
        } else {
            await rest.put(
                Routes.applicationCommands(client.user.id),
                { body: commands }
            );
            console.log(`Synced ${commands.length} slash commands globally.`);
        }
    } catch (error) {
        console.log('Failed to sync commands:', error.message);
    }
}

// Event: Ready
client.on(Events.ClientReady, async () => {
    console.log(`Logged in successfully as ${client.user.tag} (${client.user.id})`);
    console.log('Bot is completely ready and listening for commands!');
    
    // Set presence
    client.user.setPresence({
        activities: [{
            name: '/tool | Securing the network',
            type: ActivityType.Playing
        }],
        status: 'online'
    });
    
    // Sync commands
    await syncCommands();
});

// Event: Interaction Create (command handler)
client.on(Events.InteractionCreate, async (interaction) => {
    if (!interaction.isCommand()) return;
    
    const command = client.commands.get(interaction.commandName);
    
    if (!command) {
        console.log(`Command not found: ${interaction.commandName}`);
        return;
    }
    
    try {
        await command.execute(interaction);
    } catch (error) {
        console.log(`Error executing command ${interaction.commandName}:`, error);
        
        const errorMessage = '❌ An unexpected error occurred while executing the command.';
        
        try {
            if (interaction.replied || interaction.deferred) {
                await interaction.followUp({ content: errorMessage, ephemeral: true });
            } else {
                await interaction.reply({ content: errorMessage, ephemeral: true });
            }
        } catch (e) {
            console.log('Failed to send error response:', e.message);
        }
    }
});

// Event: Message Create (for progress tracking)
client.on(Events.MessageCreate, async (message) => {
    // Check if there's a message listener in commands
    for (const [name, cmd] of client.commands) {
        if (cmd.name === 'messageCreate' && cmd.execute) {
            try {
                await cmd.execute(message);
            } catch (e) {
                // Ignore message listener errors
            }
        }
    }
});

// Main function to start bot
async function startBot() {
    if (!TOKEN) {
        console.log('ERROR: BOT_TOKEN is not set in environment variables. Please check your .env file.');
        process.exit(1);
    }

    // Load database
    loadDatabase();
    
    // Load commands
    await loadCommands();
    
    // Login
    try {
        await client.login(TOKEN);
    } catch (error) {
        if (error.message.includes('401') || error.message.includes('TOKEN')) {
            console.log('ERROR: BOT_TOKEN is invalid. Generate a new token in the Discord Developer Portal and update your .env file.');
        } else {
            console.log('ERROR: Failed to login:', error.message);
        }
        process.exit(1);
    }
}

// Start the bot
startBot();

// Lightweight HTTP server for uptime monitoring (UptimeRobot)
const HEALTH_PORT = process.env.PORT || 3000;
http.createServer((req, res) => {
    if (req.method === 'GET' && (req.url === '/ping' || req.url === '/health' || req.url === '/')) {
        res.writeHead(200, { 'Content-Type': 'text/plain' });
        res.end('OK');
        return;
    }
    res.writeHead(404);
    res.end();
}).listen(HEALTH_PORT, () => {
    console.log(`Health endpoint listening on port ${HEALTH_PORT}`);
});
