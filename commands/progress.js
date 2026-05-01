const { SlashCommandBuilder, EmbedBuilder, AttachmentBuilder } = require('discord.js');
const { getSupabase } = require('../database/supabase.js');

const POINTS_PER_DAILY_PROGRESS = 5;

// --- Progress Database Functions ---

class ProgressDatabase {
    constructor() {
        this.supabase = getSupabase();
    }

    async addDailyProgress(guildId, userId, note, pointsAwarded) {
        const progressDay = new Date().toISOString().split('T')[0];
        const now = new Date().toISOString();

        try {
            // Check if already submitted today
            const { data: existingUpdate } = await this.supabase
                .from('discord_progress_updates')
                .select('id')
                .eq('guild_id', guildId)
                .eq('user_id', userId)
                .eq('progress_date', progressDay)
                .limit(1);

            if (existingUpdate && existingUpdate.length > 0) {
                // Already submitted today
                const { data: userData } = await this.supabase
                    .from('discord_user_points')
                    .select('points')
                    .eq('guild_id', guildId)
                    .eq('user_id', userId)
                    .limit(1);
                
                const totalPoints = userData && userData.length > 0 ? userData[0].points : 0;
                return { success: false, totalPoints };
            }

            // Insert progress update
            await this.supabase
                .from('discord_progress_updates')
                .insert({
                    guild_id: guildId,
                    user_id: userId,
                    progress_date: progressDay,
                    note: note,
                    points: pointsAwarded,
                    created_at: now
                });

            // Get current points
            const totalPoints = await this.getPoints(guildId, userId);

            if (pointsAwarded > 0) {
                // Check if user exists in points table
                const { data: existingUser } = await this.supabase
                    .from('discord_user_points')
                    .select('*')
                    .eq('guild_id', guildId)
                    .eq('user_id', userId)
                    .limit(1);

                if (existingUser && existingUser.length > 0) {
                    // Update points
                    const currentPoints = existingUser[0].points;
                    const newPoints = currentPoints + pointsAwarded;
                    
                    await this.supabase
                        .from('discord_user_points')
                        .update({
                            points: newPoints,
                            updated_at: now
                        })
                        .eq('guild_id', guildId)
                        .eq('user_id', userId);
                } else {
                    // Insert new user points
                    await this.supabase
                        .from('discord_user_points')
                        .insert({
                            guild_id: guildId,
                            user_id: userId,
                            points: pointsAwarded,
                            updated_at: now
                        });
                }

                return { success: true, totalPoints: newPoints || pointsAwarded };
            }

            return { success: true, totalPoints };
        } catch (error) {
            console.log('Error adding daily progress:', error.message);
            return { success: false, totalPoints: 0 };
        }
    }

    async getPoints(guildId, userId) {
        try {
            const { data } = await this.supabase
                .from('discord_user_points')
                .select('points')
                .eq('guild_id', guildId)
                .eq('user_id', userId)
                .limit(1);

            return data && data.length > 0 ? data[0].points : 0;
        } catch (error) {
            console.log('Error getting points:', error.message);
            return 0;
        }
    }

    async getLeaderboard(guildId, limit = 10) {
        try {
            const { data } = await this.supabase
                .from('discord_user_points')
                .select('user_id, points')
                .eq('guild_id', guildId)
                .order('points', { ascending: false })
                .limit(limit);

            return data ? data.map(row => [parseInt(row.user_id), parseInt(row.points)]) : [];
        } catch (error) {
            console.log('Error getting leaderboard:', error.message);
            return [];
        }
    }

    async getDailyProgressLog(guildId, progressDate = null) {
        if (!progressDate) {
            progressDate = new Date().toISOString().split('T')[0];
        }

        try {
            const { data } = await this.supabase
                .from('discord_progress_updates')
                .select('user_id, note')
                .eq('guild_id', guildId)
                .eq('progress_date', progressDate)
                .order('created_at');

            return data ? data.map(row => [parseInt(row.user_id), row.note]) : [];
        } catch (error) {
            console.log('Error getting daily progress log:', error.message);
            return [];
        }
    }
}

// Initialize database
let progressDb = null;
function getProgressDb() {
    if (!progressDb) {
        try {
            progressDb = new ProgressDatabase();
        } catch (e) {
            console.log('ProgressDatabase not initialized:', e.message);
        }
    }
    return progressDb;
}

// Helper functions
function countWords(text) {
    if (!text) return 0;
    return text.split(/\s+/).filter(word => word.trim()).length;
}

function hasScreenshot(message) {
    for (const attachment of message.attachments.values()) {
        const contentType = attachment.contentType || '';
        const filename = attachment.filename.toLowerCase();
        if (contentType.startsWith('image/')) return true;
        if (filename.endsWith('.png') || filename.endsWith('.jpg') || filename.endsWith('.jpeg') || 
            filename.endsWith('.webp') || filename.endsWith('.gif') || filename.endsWith('.bmp')) {
            return true;
        }
    }
    return false;
}

function isProgressThread(message) {
    const channel = message.channel;
    if (!channel.isThread()) return false;
    
    const parentName = channel.parent?.name?.toLowerCase() || '';
    const threadName = channel.name.toLowerCase();
    
    return (
        parentName.includes('progress') || threadName.includes('progress')
    ) && (
        parentName.includes('student') || threadName.includes('daily progress') || threadName.includes('progress')
    );
}

function validateProgress(note, hasImage) {
    if (!hasImage) {
        return 'You must attach a screenshot image with your progress submission.';
    }
    return null;
}

// --- Commands ---

const progressCommand = {
    data: new SlashCommandBuilder()
        .setName('progress')
        .setDescription('Submit your daily progress and earn 5 points')
        .addAttachmentOption(option =>
            option.setName('screenshot')
                .setDescription('Attach a screenshot image of your progress')
                .setRequired(true))
        .addStringOption(option =>
            option.setName('note')
                .setDescription('Your progress note (optional)')
                .setRequired(false)),
    
    async execute(interaction) {
        if (!interaction.guildId) {
            await interaction.reply({ content: '❌ This command can only be used in a server.', ephemeral: true });
            return;
        }
        
        const note = interaction.options.getString('note');
        const screenshot = interaction.options.getAttachment('screenshot');
        
        await interaction.deferReply({ ephemeral: false });
        
        // Validate
        let validationError = validateProgress(note, !!screenshot);
        if (screenshot && !screenshot.contentType?.startsWith('image/')) {
            validationError = 'The attached file must be an image screenshot.';
        }

        if (validationError) {
            await interaction.followUp({ content: `❌ ${validationError} No points were awarded.`, ephemeral: true });
            return;
        }
        
        const db = getProgressDb();
        if (!db) {
            await interaction.followUp({ content: '❌ Database not configured.', ephemeral: true });
            return;
        }
        
        const result = await db.addDailyProgress(
            interaction.guildId,
            interaction.user.id,
            note,
            POINTS_PER_DAILY_PROGRESS
        );
        
        if (!result.success) {
            await interaction.followUp({ 
                content: '⚠️ You already submitted progress today. Daily limit is 1 update = 5 points.',
                ephemeral: true 
            });
            return;
        }
        
        let message = `✅ Progress update saved. You earned ${POINTS_PER_DAILY_PROGRESS} points. Total points: ${result.totalPoints}.`;
        if (note) {
            message += ` Note: ${note}`;
        }
        
        await interaction.followUp({ content: message });
    }
};

const pointsCommand = {
    data: new SlashCommandBuilder()
        .setName('points')
        .setDescription('Check your current progress points'),
    
    async execute(interaction) {
        if (!interaction.guildId) {
            await interaction.reply({ content: '❌ This command can only be used in a server.', ephemeral: true });
            return;
        }
        
        await interaction.deferReply({ ephemeral: true });
        
        const db = getProgressDb();
        if (!db) {
            await interaction.followUp({ content: '❌ Database not configured.', ephemeral: true });
            return;
        }
        
        const totalPoints = await db.getPoints(interaction.guildId, interaction.user.id);
        await interaction.followUp({ content: `🏅 You currently have ${totalPoints} points.`, ephemeral: true });
    }
};

const leaderboardCommand = {
    data: new SlashCommandBuilder()
        .setName('leaderboard')
        .setDescription('Show the top members by points'),
    
    async execute(interaction) {
        if (!interaction.guildId || !interaction.guild) {
            await interaction.reply({ content: '❌ This command can only be used in a server.', ephemeral: true });
            return;
        }
        
        await interaction.deferReply();
        
        const db = getProgressDb();
        if (!db) {
            await interaction.followUp({ content: '❌ Database not configured.', ephemeral: true });
            return;
        }
        
        const leaderboardRows = await db.getLeaderboard(interaction.guildId, 10);
        
        if (!leaderboardRows || leaderboardRows.length === 0) {
            await interaction.followUp({ content: 'No points have been recorded yet.' });
            return;
        }
        
        const lines = [];
        let rank = 1;
        for (const [userId, points] of leaderboardRows) {
            const member = interaction.guild.members.cache.get(userId);
            if (member) {
                lines.push(`${rank}. ${member.displayName} - ${points} points`);
                rank++;
            }
        }
        
        if (lines.length === 0) {
            await interaction.followUp({ content: '❌ No server members in leaderboard yet.' });
            return;
        }
        
        const embed = new EmbedBuilder()
            .setTitle('🏆 Points Leaderboard')
            .setDescription(lines.join('\n'))
            .setColor(0xf1c40f)
            .setFooter({ text: 'Points are earned from daily progress submissions.' });
        
        await interaction.followUp({ embeds: [embed] });
    }
};

const dailyProgressLogCommand = {
    data: new SlashCommandBuilder()
        .setName('daily-progress-log')
        .setDescription('View all daily progress submissions for today'),
    
    async execute(interaction) {
        if (!interaction.guildId || !interaction.guild) {
            await interaction.reply({ content: '❌ This command can only be used in a server.', ephemeral: true });
            return;
        }
        
        await interaction.deferReply({ ephemeral: true });
        
        const db = getProgressDb();
        if (!db) {
            await interaction.followUp({ content: '❌ Database not configured.', ephemeral: true });
            return;
        }
        
        const progressLogs = await db.getDailyProgressLog(interaction.guildId);
        
        if (!progressLogs || progressLogs.length === 0) {
            await interaction.followUp({ content: '📊 No progress submissions yet today.', ephemeral: true });
            return;
        }
        
        const lines = [];
        for (const [userId, note] of progressLogs) {
            const member = interaction.guild.members.cache.get(userId);
            const displayName = member ? member.displayName : `User ${userId}`;
            const noteText = note ? ` — ${note}` : '';
            lines.push(`✅ ${displayName}${noteText}`);
        }
        
        const embed = new EmbedBuilder()
            .setTitle("📊 Today's Progress Submissions")
            .setDescription(lines.join('\n'))
            .setColor(0x3498db)
            .setFooter({ text: `${progressLogs.length} submission(s)` });
        
        await interaction.followUp({ embeds: [embed], ephemeral: true });
    }
};

// Message listener for progress tracking
const messageListener = {
    name: 'messageCreate',
    async execute(message) {
        // Ignore bots
        if (message.author.bot) return;
        
        // Check if it's a progress thread
        if (!isProgressThread(message)) return;
        
        if (!message.guild) return;
        
        const note = message.content.trim() || null;
        const hasImage = hasScreenshot(message);
        
        const validationError = validateProgress(note, hasImage);
        if (validationError) {
            try {
                await message.reply(`❌ ${validationError} No points were awarded.`);
            } catch (e) {
                // Ignore
            }
            return;
        }
        
        const db = getProgressDb();
        if (!db) return;
        
        const result = await db.addDailyProgress(
            message.guild.id,
            message.author.id,
            note,
            POINTS_PER_DAILY_PROGRESS
        );
        
        if (!result.success) {
            try {
                await message.reply('⚠️ You already submitted progress today. Daily limit is 1 update = 5 points.');
            } catch (e) {
                // Ignore
            }
            return;
        }
        
        try {
            await message.reply(`✅ Progress recorded. You earned ${POINTS_PER_DAILY_PROGRESS} points. Total points: ${result.totalPoints}.`);
        } catch (e) {
            // Ignore
        }
    }
};

const awardPointsCommand = {
    data: new SlashCommandBuilder()
        .setName('awardpoints')
        .setDescription('Award points to a member (Admin only)')
        .addUserOption(option =>
            option.setName('member')
                .setDescription('The member to award points to')
                .setRequired(true))
        .addIntegerOption(option =>
            option.setName('points')
                .setDescription('Number of points to award')
                .setRequired(true)),
    
    async execute(interaction) {
        if (!interaction.guildId) {
            await interaction.reply({ content: '❌ This command can only be used in a server.', ephemeral: true });
            return;
        }
        
        const member = interaction.member;
        if (!member) {
            await interaction.reply({ content: '❌ Unable to verify permissions.', ephemeral: true });
            return;
        }
        
        const hasPermission = member.permissions.has('ManageGuild') || member.permissions.has('Administrator');
        if (!hasPermission) {
            await interaction.reply({ content: '❌ You do not have permission to use this command.', ephemeral: true });
            return;
        }
        
        const targetMember = interaction.options.getMember('member');
        const pointsToAward = interaction.options.getInteger('points');
        
        if (pointsToAward <= 0) {
            await interaction.reply({ content: '❌ Points must be a positive number.', ephemeral: true });
            return;
        }
        
        await interaction.deferReply();
        
        const db = getProgressDb();
        if (!db) {
            await interaction.followUp({ content: '❌ Database not configured.', ephemeral: true });
            return;
        }
        
        const now = new Date().toISOString();
        
        const { data: existingUser } = await db.supabase
            .from('discord_user_points')
            .select('*')
            .eq('guild_id', interaction.guildId)
            .eq('user_id', targetMember.id)
            .limit(1);
        
        if (existingUser && existingUser.length > 0) {
            const currentPoints = existingUser[0].points;
            const newPoints = currentPoints + pointsToAward;
            
            await db.supabase
                .from('discord_user_points')
                .update({
                    points: newPoints,
                    updated_at: now
                })
                .eq('guild_id', interaction.guildId)
                .eq('user_id', targetMember.id);
        } else {
            await db.supabase
                .from('discord_user_points')
                .insert({
                    guild_id: interaction.guildId,
                    user_id: targetMember.id,
                    points: pointsToAward,
                    updated_at: now
                });
        }
        
        const newTotal = await db.getPoints(interaction.guildId, targetMember.id);
        
        await interaction.followUp({ content: `✅ Awarded ${pointsToAward} points to ${targetMember.displayName}. Total points: ${newTotal}.` });
    }
};

module.exports = [progressCommand, pointsCommand, leaderboardCommand, dailyProgressLogCommand, messageListener, awardPointsCommand];
