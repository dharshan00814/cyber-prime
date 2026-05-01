const { SlashCommandBuilder, EmbedBuilder } = require('discord.js');
const os = require('os');
const { execSync } = require('child_process');
const crypto = require('crypto');

// --- Data Dictionaries ---
const CYBER_TOOLS = {
    'nmap': 'Nmap (Network Mapper) is an open-source tool for network exploration and security auditing. It is used to discover hosts and services on a computer network.',
    'wireshark': 'Wireshark is a widely-used network protocol analyzer that lets you see what\'s happening on your network at a microscopic level.',
    'burp': 'Burp Suite is an integrated platform/graphical tool for performing security testing of web applications.',
    'metasploit': 'The Metasploit Project is a computer security project that provides information about security vulnerabilities and aids in penetration testing and IDS signature development.'
};

const QUIZ_QUESTIONS = [
    {
        question: "Which of the following is considered a type of malware that locks files?",
        options: ["A) Firewall", "B) Router", "C) Ransomware", "D) Switch"],
        answer: "C) Ransomware"
    },
    {
        question: "What does DDoS stand for?",
        options: ["A) Distributed Denial of Service", "B) Direct Data Operating System", "C) Digital Domain off Site", "D) Data Distribution over Server"],
        answer: "A) Distributed Denial of Service"
    },
    {
        question: "Which protocol is used for secure communication over a computer network?",
        options: ["A) HTTP", "B) FTP", "C) HTTPS", "D) Telnet"],
        answer: "C) HTTPS"
    },
    {
        question: "What is the primary purpose of a firewall?",
        options: ["A) To spread viruses", "B) To monitor and control incoming and outgoing network traffic", "C) To boost internet speed", "D) To store passwords"],
        answer: "B) To monitor and control incoming and outgoing network traffic"
    }
];

const CYBER_TIPS = [
    "Always use two-factor authentication (2FA) wherever possible.",
    "Don't reuse passwords across different websites. Consider using a password manager.",
    "Keep your operating systems and software updated to patch known vulnerabilities.",
    "Be wary of phishing emails. Don't click on suspicious links or download unknown attachments.",
    "Regularly back up your important data to multiple locations.",
    "Avoid using public Wi-Fi without a VPN to prevent data interception."
];

// Helper function to get random items
function getRandomItem(array) {
    return array[Math.floor(Math.random() * array.length)];
}

// Tool Info Command
const toolCommand = {
    data: new SlashCommandBuilder()
        .setName('tool')
        .setDescription('Return explanation of cybersecurity tools')
        .addStringOption(option =>
            option.setName('name')
                .setDescription('Tool name: nmap, wireshark, burp, or metasploit')
                .setRequired(true)
                .addChoices(
                    { name: 'nmap', value: 'nmap' },
                    { name: 'wireshark', value: 'wireshark' },
                    { name: 'burp', value: 'burp' },
                    { name: 'metasploit', value: 'metasploit' }
                )),
    
    async execute(interaction) {
        const name = interaction.options.getString('name').toLowerCase();
        
        if (CYBER_TOOLS[name]) {
            const embed = new EmbedBuilder()
                .setTitle(`🛠️ Tool: ${name.charAt(0).toUpperCase() + name.slice(1)}`)
                .setDescription(CYBER_TOOLS[name])
                .setColor(0x3498db);
            
            await interaction.reply({ embeds: [embed] });
        } else {
            await interaction.reply({ content: `❌ Sorry, I don't have information on '${name}'. Available tools: ${Object.keys(CYBER_TOOLS).join(', ')}`, ephemeral: true });
        }
    }
};

// Scan Command (simulated)
const scanCommand = {
    data: new SlashCommandBuilder()
        .setName('scan')
        .setDescription('Perform a basic safe simulated port scan on a target')
        .addStringOption(option =>
            option.setName('target')
                .setDescription('Target host or label to scan')
                .setRequired(true)),
    
    async execute(interaction) {
        const target = interaction.options.getString('target');
        
        await interaction.deferReply();
        
        // Simulate scan delay
        await new Promise(resolve => setTimeout(resolve, 2500));
        
        const commonPorts = [21, 22, 53, 80, 443, 3306, 8080];
        const openPortsCount = Math.floor(Math.random() * 4) + 1;
        const openPorts = [];
        
        // Shuffle ports and take random ones as "open"
        const shuffled = [...commonPorts].sort(() => Math.random() - 0.5);
        for (let i = 0; i < openPortsCount; i++) {
            openPorts.push(shuffled[i]);
        }
        
        const embed = new EmbedBuilder()
            .setTitle(`Simulated Scan Results for ${target}`)
            .setColor(0x2ecc71);
        
        for (const port of commonPorts) {
            const isOpen = openPorts.includes(port);
            embed.addFields({
                name: `Port ${port}`,
                value: isOpen ? '🟢 OPEN' : '🔴 CLOSED',
                inline: true
            });
        }
        
        embed.setFooter({ text: 'Note: This is a safe simulated scan for educational purposes. No actual network traffic was sent.' });
        
        await interaction.followUp({ embeds: [embed] });
    }
};

// Quiz Command
const quizCommand = {
    data: new SlashCommandBuilder()
        .setName('quiz')
        .setDescription('Ask a random cybersecurity MCQ question'),
    
    async execute(interaction) {
        const q = getRandomItem(QUIZ_QUESTIONS);
        
        let description = `**${q.question}**\n\n`;
        for (const opt of q.options) {
            description += `${opt}\n`;
        }
        
        // Spoiler the answer
        description += `\n*Answer:* ||${q.answer}|| *(Click to reveal!)*`;
        
        const embed = new EmbedBuilder()
            .setTitle('❓ Cybersecurity Quiz')
            .setDescription(description)
            .setColor(0xf1c40f);
        
        await interaction.reply({ embeds: [embed] });
    }
};

// Tip Command
const tipCommand = {
    data: new SlashCommandBuilder()
        .setName('tip')
        .setDescription('Send a daily cybersecurity tip'),
    
    async execute(interaction) {
        const tip = getRandomItem(CYBER_TIPS);
        
        const embed = new EmbedBuilder()
            .setTitle('💡 Daily Cybersecurity Tip')
            .setDescription(tip)
            .setColor(0x8e44ad);
        
        await interaction.reply({ embeds: [embed] });
    }
};

// LHost Command
const lhostCommand = {
    data: new SlashCommandBuilder()
        .setName('lhost')
        .setDescription('Get localhost (LHOST) IP addresses and hostname'),
    
    async execute(interaction) {
        try {
            const hostname = os.hostname();
            const localhostIp = '127.0.0.1';
            
            const ipv4Addresses = [];
            
            try {
                const networkInterfaces = os.networkInterfaces();
                for (const name of Object.keys(networkInterfaces)) {
                    for (const iface of networkInterfaces[name]) {
                        if (iface.family === 'IPv4' && !iface.internal) {
                            ipv4Addresses.push(iface.address);
                        }
                    }
                }
            } catch (e) {
                // Fallback
            }
            
            const embed = new EmbedBuilder()
                .setTitle('🔗 LHOST Information')
                .setColor(0xe67e22);
            
            embed.addFields({
                name: 'Hostname',
                value: `\`${hostname}\``,
                inline: false
            });
            
            embed.addFields({
                name: 'Localhost (Loopback)',
                value: `\`127.0.0.1\``,
                inline: false
            });
            
            if (ipv4Addresses.length > 0) {
                const ipList = ipv4Addresses.map(ip => `\`${ip}\``).join('\n');
                embed.addFields({
                    name: 'Local Network IPv4 Addresses',
                    value: ipList,
                    inline: false
                });
            }
            
            embed.setFooter({ text: 'LHOST = Local Host (your machine\'s IP addresses)' });
            
            await interaction.reply({ embeds: [embed] });
        } catch (error) {
            await interaction.reply({ content: `❌ Error retrieving LHOST information: ${error.message}`, ephemeral: true });
        }
    }
};

module.exports = [toolCommand, scanCommand, quizCommand, tipCommand, lhostCommand];
