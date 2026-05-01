const { ActivityType, Events } = require('discord.js');
const { client } = require('../index.js');

// Global error handlers
const readyEvent = {
    name: 'ready',
    once: true,
    
    async execute() {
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
        
        // Sync commands after login
        const { Routes } = require('discord.js');
        const { REST } = require('discord.js');
        const fs = require('fs');
        const path = require('path');
        const TOKEN = process.env.BOT_TOKEN?.trim();
        const DEV_GUILD_ID = process.env.DEV_GUILD_ID?.trim();
        
        const rest = new REST({ version: '10' }).setToken(TOKEN);
        
        const commands = [];
        client.commands.forEach((command) => {
            if (command.data) {
                commands.push(command.data.toJSON());
            }
        });
        
        try {
            let syncedCommands;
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
};

// Command error handler
const commandErrorEvent = {
    name: 'interactionCreate',
    async execute(interaction) {
        // Handle command errors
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
    }
};

// Message event for progress tracking
const messageEvent = {
    name: 'messageCreate',
    async execute(message) {
        // Ignore bots
        if (message.author.bot) return;
        
        // This will be handled by progress.js command
    }
};

module.exports = [readyEvent, commandErrorEvent];
