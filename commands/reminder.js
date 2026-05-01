const { client } = require('../index.js');

// Reminder state
let lastSentDate = null;
let reminderInterval = null;

// Daily reminder function
async function sendDailyReminder() {
    const now = new Date();
    
    // Check if it's 7 PM (19:00)
    if (now.getHours() !== 19 || now.getMinutes() !== 0) {
        return;
    }
    
    // Check if already sent today
    if (lastSentDate === now.toISOString().split('T')[0]) {
        return;
    }
    
    lastSentDate = now.toISOString().split('T')[0];
    
    // Send reminder to all guilds
    for (const guild of client.guilds.cache.values()) {
        for (const channel of guild.channels.cache.values()) {
            if (channel.isTextBased() && !channel.isThread()) {
                try {
                    await channel.send('📢 Reminder: Daily progress update time is rolling around!');
                    break;
                } catch (e) {
                    // Try next channel
                }
            }
        }
    }
}

// Start reminder scheduler
function startReminderScheduler() {
    // Check every minute
    reminderInterval = setInterval(sendDailyReminder, 60000);
    console.log('Reminder scheduler started.');
}

// Stop reminder scheduler
function stopReminderScheduler() {
    if (reminderInterval) {
        clearInterval(reminderInterval);
        reminderInterval = null;
        console.log('Reminder scheduler stopped.');
    }
}

module.exports = {
    startReminderScheduler,
    stopReminderScheduler
};
