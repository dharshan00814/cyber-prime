const { SlashCommandBuilder, EmbedBuilder } = require('discord.js');
const { getSupabase } = require('../database/supabase.js');

// --- Member Database Functions ---

class MemberDatabase {
    constructor() {
        this.supabase = getSupabase();
    }

    async addOrUpdateMember(guildId, userId, username, displayName, bio = null) {
        try {
            const now = new Date().toISOString();
            
            // Check if member exists
            const { data: existing } = await this.supabase
                .from('member_details')
                .select('id')
                .eq('guild_id', guildId)
                .eq('user_id', userId)
                .limit(1);
            
            if (existing && existing.length > 0) {
                await this.supabase
                    .from('member_details')
                    .update({
                        username: username,
                        display_name: displayName,
                        bio: bio,
                        updated_at: now
                    })
                    .eq('guild_id', guildId)
                    .eq('user_id', userId);
            } else {
                await this.supabase
                    .from('member_details')
                    .insert({
                        guild_id: guildId,
                        user_id: userId,
                        username: username,
                        display_name: displayName,
                        bio: bio,
                        created_at: now,
                        updated_at: now
                    });
            }
            
            return true;
        } catch (error) {
            console.log('Error adding/updating member:', error.message);
            return false;
        }
    }

    async getMemberDetails(guildId, userId) {
        try {
            const { data } = await this.supabase
                .from('member_details')
                .select('*')
                .eq('guild_id', guildId)
                .eq('user_id', userId)
                .limit(1);
            
            return data && data.length > 0 ? data[0] : null;
        } catch (error) {
            console.log('Error getting member details:', error.message);
            return null;
        }
    }

    async getAllMembers(guildId, limit = 50) {
        try {
            const { data } = await this.supabase
                .from('member_details')
                .select('*')
                .eq('guild_id', guildId)
                .order('created_at', { ascending: false })
                .limit(limit);
            
            return data || [];
        } catch (error) {
            console.log('Error getting members:', error.message);
            return [];
        }
    }
}

// Initialize database
let memberDb = null;
function getMemberDb() {
    if (!memberDb) {
        try {
            memberDb = new MemberDatabase();
        } catch (e) {
            console.log('MemberDatabase not initialized:', e.message);
        }
    }
    return memberDb;
}

// --- Commands ---

const profileCommand = {
    data: new SlashCommandBuilder()
        .setName('profile')
        .setDescription("View a member's profile")
        .addUserOption(option =>
            option.setName('member')
                .setDescription('The member to view (optional, defaults to you)')
                .setRequired(false)),
    
    async execute(interaction) {
        if (!interaction.guildId) {
            await interaction.reply({ content: '❌ This command can only be used in a server.', ephemeral: true });
            return;
        }
        
        const targetMember = interaction.options.getMember('member') || interaction.member;
        await interaction.deferReply();
        
        const db = getMemberDb();
        if (!db) {
            await interaction.followUp({ content: '❌ Database not configured.', ephemeral: true });
            return;
        }
        
        const memberData = await db.getMemberDetails(interaction.guildId, targetMember.id);
        
        if (!memberData) {
            await interaction.followUp({ content: `❌ No profile found for ${targetMember}.`, ephemeral: true });
            return;
        }
        
        const embed = new EmbedBuilder()
            .setTitle(`👤 ${memberData.display_name || targetMember.displayName}`)
            .setColor(0x3498db);
        
        embed.addFields({
            name: 'Username',
            value: memberData.username || 'N/A',
            inline: false
        });
        
        if (memberData.bio) {
            embed.addFields({
                name: 'Bio',
                value: memberData.bio,
                inline: false
            });
        }
        
        embed.setThumbnail(targetMember.displayAvatarURL());
        embed.setFooter({ text: `Member since ${memberData.created_at || 'Unknown'}` });
        
        await interaction.followUp({ embeds: [embed] });
    }
};

const setprofileCommand = {
    data: new SlashCommandBuilder()
        .setName('setprofile')
        .setDescription('Update your profile')
        .addStringOption(option =>
            option.setName('username')
                .setDescription('Your username')
                .setRequired(true))
        .addStringOption(option =>
            option.setName('bio')
                .setDescription('Your bio/about me (optional)')
                .setRequired(false)),
    
    async execute(interaction) {
        if (!interaction.guildId) {
            await interaction.reply({ content: '❌ This command can only be used in a server.', ephemeral: true });
            return;
        }
        
        const username = interaction.options.getString('username');
        const bio = interaction.options.getString('bio');
        
        await interaction.deferReply({ ephemeral: true });
        
        const db = getMemberDb();
        if (!db) {
            await interaction.followUp({ content: '❌ Database not configured.', ephemeral: true });
            return;
        }
        
        const success = await db.addOrUpdateMember(
            interaction.guildId,
            interaction.user.id,
            username,
            interaction.member.displayName,
            bio
        );
        
        if (success) {
            let message = `✅ Profile updated!\n📝 Username: ${username}`;
            if (bio) {
                message += `\n📄 Bio: ${bio}`;
            }
            await interaction.followUp({ content: message, ephemeral: true });
        } else {
            await interaction.followUp({ content: '❌ Failed to update profile.', ephemeral: true });
        }
    }
};

const memberCommand = {
    data: new SlashCommandBuilder()
        .setName('member')
        .setDescription('View all members in the server'),
    
    async execute(interaction) {
        if (!interaction.guildId || !interaction.guild) {
            await interaction.reply({ content: '❌ This command can only be used in a server.', ephemeral: true });
            return;
        }
        
        await interaction.deferReply();
        
        const guild = interaction.guild;
        
        try {
            // Fetch members from guild
            const fetchedMembers = await guild.members.fetch();
            const liveMembers = [...fetchedMembers.values()].filter(member => !member.bot);
            
            if (liveMembers.length > 0) {
                liveMembers.sort((a, b) => a.displayName.localeCompare(b.displayName));
                
                const lines = liveMembers.map((member, idx) => `${idx + 1}. ${member.displayName}`);
                
                // Split into pages if needed
                const pageSize = 3000;
                const pages = [];
                let currentPage = '';
                
                for (const line of lines) {
                    const candidate = currentPage ? `${currentPage}\n${line}` : line;
                    if (candidate.length > pageSize) {
                        pages.push(currentPage);
                        currentPage = line;
                    } else {
                        currentPage = candidate;
                    }
                }
                if (currentPage) pages.push(currentPage);
                
                for (let i = 0; i < pages.length; i++) {
                    const embed = new EmbedBuilder()
                        .setTitle('👥 Server Members')
                        .setDescription(pages[i])
                        .setColor(0x2ecc71)
                        .setFooter({ text: `Page ${i + 1}/${pages.length} • ${liveMembers.length} member(s) total` });
                    
                    await interaction.followUp({ embeds: [embed] });
                }
                return;
            }
        } catch (e) {
            console.log('Error fetching members:', e.message);
        }
        
        // Fallback to database members
        const db = getMemberDb();
        if (!db) {
            await interaction.followUp({ content: '❌ No member names available yet.', ephemeral: true });
            return;
        }
        
        const membersData = await db.getAllMembers(interaction.guildId, 10);
        
        if (!membersData || membersData.length === 0) {
            await interaction.followUp({ content: '❌ No member names available yet.', ephemeral: true });
            return;
        }
        
        const lines = membersData.map((member, idx) => {
            const displayName = member.display_name || member.username || `User ${member.user_id}`;
            return `${idx + 1}. ${displayName}`;
        });
        
        const embed = new EmbedBuilder()
            .setTitle('👥 Server Members')
            .setDescription(lines.join('\n'))
            .setColor(0x2ecc71)
            .setFooter({ text: `${membersData.length} member(s) registered` });
        
        await interaction.followUp({ embeds: [embed] });
    }
};

const memberdetailsCommand = {
    data: new SlashCommandBuilder()
        .setName('memberdetails')
        .setDescription('View detailed info for a server member')
        .addUserOption(option =>
            option.setName('member')
                .setDescription('The member to inspect (optional, defaults to you)')
                .setRequired(false)),
    
    async execute(interaction) {
        if (!interaction.guildId || !interaction.guild) {
            await interaction.reply({ content: '❌ This command can only be used in a server.', ephemeral: true });
            return;
        }
        
        await interaction.deferReply({ ephemeral: true });
        
        const targetMember = interaction.options.getMember('member') || interaction.member;
        
        const db = getMemberDb();
        const memberData = db ? await db.getMemberDetails(interaction.guildId, targetMember.id) : null;
        
        const embed = new EmbedBuilder()
            .setTitle(`🔎 Member Details: ${targetMember.displayName}`)
            .setColor(0x9b59b6);
        
        embed.addFields({
            name: 'User ID',
            value: String(targetMember.id),
            inline: false
        });
        
        embed.addFields({
            name: 'Username',
            value: String(targetMember.user.username),
            inline: false
        });
        
        const joinedAt = targetMember.joinedAt;
        embed.addFields({
            name: 'Joined Server',
            value: joinedAt ? joinedAt.toISOString().split('T')[0] : 'Unknown',
            inline: false
        });
        
        if (memberData) {
            embed.addFields({
                name: 'Profile Username',
                value: memberData.username || 'N/A',
                inline: false
            });
            embed.addFields({
                name: 'Profile Display Name',
                value: memberData.display_name || 'N/A',
                inline: false
            });
            embed.addFields({
                name: 'Bio',
                value: memberData.bio || 'No bio set',
                inline: false
            });
            embed.addFields({
                name: 'Profile Updated',
                value: memberData.updated_at || 'Unknown',
                inline: false
            });
        } else {
            embed.addFields({
                name: 'Profile',
                value: 'No saved profile in database yet.',
                inline: false
            });
        }
        
        embed.setThumbnail(targetMember.displayAvatarURL());
        
        await interaction.followUp({ embeds: [embed], ephemeral: true });
    }
};

module.exports = [profileCommand, setprofileCommand, memberCommand, memberdetailsCommand];
