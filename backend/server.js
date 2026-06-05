import express from 'express';
import cors from 'cors';
import multer from 'multer';
import qrcode from 'qrcode';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import pkg from 'whatsapp-web.js';

const { Client, LocalAuth, MessageMedia } = pkg;

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = process.env.PORT || 5000;

// Ensure uploads and sessions folders exist
const UPLOADS_DIR = path.join(__dirname, 'uploads');
const SESSIONS_DIR = path.join(__dirname, 'sessions');
if (!fs.existsSync(UPLOADS_DIR)) fs.mkdirSync(UPLOADS_DIR);
if (!fs.existsSync(SESSIONS_DIR)) fs.mkdirSync(SESSIONS_DIR);

app.use(cors());
app.use(express.json());
app.use('/uploads', express.static(UPLOADS_DIR));

// Configure Multer for attachments
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, UPLOADS_DIR);
  },
  filename: (req, file, cb) => {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1e9);
    cb(null, uniqueSuffix + path.extname(file.originalname));
  }
});
const upload = multer({ storage });

// Application State
let client = null;
let clientStatus = 'DISCONNECTED'; // DISCONNECTED, CONNECTING, QR_CODE, AUTHENTICATING, READY
let qrCodeData = '';
let activeBroadcast = null; // Holds status of currently running broadcast
let sseClients = []; // SSE connections to push live logs and status changes

// Broadcast Control Flag
let stopBroadcastRequested = false;

// Spintax Variation Engine: Parser for {Hi|Hello|Hey}
function parseSpintax(text) {
  const spintaxPattern = /\{([^{}]+)\}/g;
  let matches;
  let result = text;
  while ((matches = spintaxPattern.exec(result)) !== null) {
    const options = matches[1].split('|');
    const randomOption = options[Math.floor(Math.random() * options.length)];
    result = result.replace(matches[0], randomOption);
    // Reset regex cursor since string size modified
    spintaxPattern.lastIndex = 0;
  }
  return result;
}

// Render dynamic templates: Replace {Name} or other CSV fields
function renderTemplate(template, data) {
  let rendered = template;
  Object.keys(data).forEach(key => {
    const pattern = new RegExp(`{${key}}`, 'gi');
    rendered = rendered.replace(pattern, data[key]);
  });
  // Execute Spintax parser on the final rendered template
  return parseSpintax(rendered);
}

// Broadcaster Helper to Notify all SSE Clients
function broadcastState(type, data) {
  const payload = JSON.stringify({ type, data });
  sseClients.forEach(res => {
    res.write(`data: ${payload}\n\n`);
  });
}

// Smart Executable Path Resolver for Puppeteer on Windows
function getExecutablePath() {
  const standardPaths = [
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Users\\User\\AppData\\Local\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'
  ];
  for (const p of standardPaths) {
    if (fs.existsSync(p)) {
      console.log(`[INIT] Found system browser at: ${p}. Utilizing local instance.`);
      return p;
    }
  }
  console.log(`[INIT] No local Chrome/Edge path detected. Using default Puppeteer browser.`);
  return undefined;
}

// Initialize WhatsApp Web Client
function initializeWhatsAppClient() {
  if (client) {
    try {
      client.destroy();
    } catch (e) {
      console.error('Error destroying old client:', e);
    }
  }

  clientStatus = 'CONNECTING';
  qrCodeData = '';
  broadcastState('status', { status: clientStatus });

  const executablePath = getExecutablePath();

  client = new Client({
    authStrategy: new LocalAuth({
      dataPath: SESSIONS_DIR
    }),
    puppeteer: {
      headless: true,
      executablePath,
      args: [
        '--no-sandbox',
        '--disable-setuid-sandbox',
        '--disable-dev-shm-usage',
        '--disable-accelerated-2d-canvas',
        '--no-first-run',
        '--no-zygote',
        '--disable-gpu'
      ]
    }
  });

  client.on('qr', async (qr) => {
    clientStatus = 'QR_CODE';
    try {
      qrCodeData = await qrcode.toDataURL(qr);
      broadcastState('qr', { qr: qrCodeData, status: clientStatus });
    } catch (err) {
      console.error('Error generating QR code data URL:', err);
    }
  });

  client.on('authenticating', () => {
    clientStatus = 'AUTHENTICATING';
    qrCodeData = '';
    broadcastState('status', { status: clientStatus });
  });

  client.on('ready', () => {
    clientStatus = 'READY';
    qrCodeData = '';
    broadcastState('status', { status: clientStatus });
    console.log('WhatsApp Client is Ready!');
  });

  client.on('auth_failure', (msg) => {
    clientStatus = 'DISCONNECTED';
    qrCodeData = '';
    broadcastState('status', { status: clientStatus, error: 'Authentication failed: ' + msg });
  });

  client.on('disconnected', (reason) => {
    clientStatus = 'DISCONNECTED';
    qrCodeData = '';
    broadcastState('status', { status: clientStatus, reason });
  });

  client.initialize().catch(err => {
    console.error('Error initializing WhatsApp client:', err);
    clientStatus = 'DISCONNECTED';
    broadcastState('status', { status: clientStatus, error: err.message });
  });
}

// REST Endpoints
app.get('/api/status', (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders();

  // Add client to active SSE list
  sseClients.push(res);

  // Send current state instantly
  res.write(`data: ${JSON.stringify({ 
    type: 'init', 
    data: { 
      status: clientStatus, 
      qr: qrCodeData,
      activeBroadcast: activeBroadcast ? {
        total: activeBroadcast.total,
        sent: activeBroadcast.sent,
        failed: activeBroadcast.failed,
        logs: activeBroadcast.logs.slice(-20) // send last 20 logs
      } : null
    } 
  })}\n\n`);

  req.on('close', () => {
    sseClients = sseClients.filter(c => c !== res);
  });
});

app.post('/api/connect', (req, res) => {
  if (clientStatus === 'READY') {
    return res.json({ success: true, message: 'WhatsApp client is already connected!' });
  }
  initializeWhatsAppClient();
  res.json({ success: true, message: 'Initializing connection. Scan QR code once generated.' });
});

app.post('/api/disconnect', async (req, res) => {
  if (client) {
    try {
      await client.destroy();
      clientStatus = 'DISCONNECTED';
      qrCodeData = '';
      broadcastState('status', { status: clientStatus });
      return res.json({ success: true, message: 'Disconnected successfully.' });
    } catch (err) {
      return res.status(500).json({ success: false, error: err.message });
    }
  }
  res.json({ success: true, message: 'Already disconnected.' });
});

// File Upload endpoint
app.post('/api/upload', upload.single('file'), (req, res) => {
  if (!req.file) {
    return res.status(400).json({ success: false, error: 'No file uploaded.' });
  }
  res.json({
    success: true,
    file: {
      path: req.file.path,
      name: req.file.originalname,
      mimeType: req.file.mimetype
    }
  });
});

// Broadcast Controller
app.post('/api/broadcast', async (req, res) => {
  if (clientStatus !== 'READY') {
    return res.status(400).json({ success: false, error: 'WhatsApp client is not ready. Please scan the QR code first.' });
  }
  if (activeBroadcast && activeBroadcast.inProgress) {
    return res.status(400).json({ success: false, error: 'A broadcast is already in progress.' });
  }

  const { 
    contacts, 
    template, 
    attachment, // { path, name, mimeType }
    safetySettings // { minDelay, maxDelay, batchSize, batchCooldown }
  } = req.body;

  if (!contacts || !Array.isArray(contacts) || contacts.length === 0) {
    return res.status(400).json({ success: false, error: 'No contacts provided.' });
  }
  if (!template) {
    return res.status(400).json({ success: false, error: 'Message template is empty.' });
  }

  const minDelay = safetySettings?.minDelay || 10;
  const maxDelay = safetySettings?.maxDelay || 25;
  const batchSize = safetySettings?.batchSize || 10;
  const batchCooldown = safetySettings?.batchCooldown || 60; // in seconds

  stopBroadcastRequested = false;
  activeBroadcast = {
    inProgress: true,
    total: contacts.length,
    sent: 0,
    failed: 0,
    logs: []
  };

  res.json({ success: true, message: 'Broadcast queued successfully.' });

  // Run broadcast in background
  runBroadcastQueue(contacts, template, attachment, { minDelay, maxDelay, batchSize, batchCooldown });
});

app.post('/api/broadcast/stop', (req, res) => {
  if (activeBroadcast && activeBroadcast.inProgress) {
    stopBroadcastRequested = true;
    return res.json({ success: true, message: 'Stop request registered. Broadcast will stop shortly.' });
  }
  res.json({ success: true, message: 'No active broadcast to stop.' });
});

// Broadcast Queue Core Engine
async function runBroadcastQueue(contacts, template, attachment, safety) {
  const addLog = (text, statusType = 'info') => {
    const logEntry = {
      timestamp: new Date().toLocaleTimeString(),
      text,
      status: statusType
    };
    activeBroadcast.logs.push(logEntry);
    broadcastState('broadcast_log', {
      log: logEntry,
      progress: {
        sent: activeBroadcast.sent,
        failed: activeBroadcast.failed,
        total: activeBroadcast.total,
        inProgress: activeBroadcast.inProgress
      }
    });
    console.log(`[LOG] [${statusType}] ${text}`);
  };

  addLog(`Starting broadcast to ${contacts.length} recipients...`, 'info');

  let media = null;
  if (attachment && fs.existsSync(attachment.path)) {
    try {
      media = MessageMedia.fromFilePath(attachment.path);
      media.filename = attachment.name; // Preserve original filename
      addLog(`Attachment loaded successfully: ${attachment.name}`, 'info');
    } catch (e) {
      addLog(`Failed to load attachment ${attachment.name}: ${e.message}. Broadcast will proceed without file.`, 'warning');
    }
  }

  let batchCount = 0;

  for (let i = 0; i < contacts.length; i++) {
    if (stopBroadcastRequested) {
      addLog('Broadcast stopped by user request.', 'warning');
      break;
    }

    const contact = contacts[i];
    let phone = contact.phone ? contact.phone.toString().replace(/[^0-9]/g, '') : '';
    const recipientName = contact.name || 'Recipient';

    if (!phone) {
      activeBroadcast.failed++;
      addLog(`Row ${i + 1}: Skipped due to missing phone number.`, 'error');
      continue;
    }

    // Auto-formatting (Append country code if missing, assume country code prefix is handled or append)
    // Most users provide international formats. Let's make sure it has no prefixing '+'
    const chatId = `${phone}@c.us`;

    try {
      // 1. Double check if phone number is registered on WhatsApp (Anti-Ban safety #4)
      addLog(`Verifying WhatsApp registration for ${recipientName} (${phone})...`, 'info');
      const isRegistered = await client.getNumberId(phone);

      if (!isRegistered) {
        activeBroadcast.failed++;
        addLog(`Number ${phone} (${recipientName}) is not registered on WhatsApp. Skipping.`, 'error');
        continue;
      }

      const formattedChatId = isRegistered._serialized;

      // 2. Personalize Template & Parse Spintax (Anti-Ban safety #3)
      const customizedMessage = renderTemplate(template, contact);

      // 3. Simulate Human Typing State (Anti-Ban safety #1)
      const chat = await client.getChatById(formattedChatId);
      const typingTime = Math.floor(Math.random() * 3000) + 2000; // 2 to 5 seconds dynamic typing
      addLog(`Simulating typing to ${recipientName}...`, 'info');
      await chat.sendStateTyping();
      await new Promise(resolve => setTimeout(resolve, typingTime));

      // 4. Send Message & Files
      if (media) {
        // Send file with caption
        await client.sendMessage(formattedChatId, media, { caption: customizedMessage });
        addLog(`Sent custom message + media to ${recipientName} (${phone}) successfully!`, 'success');
      } else {
        await client.sendMessage(formattedChatId, customizedMessage);
        addLog(`Sent custom message to ${recipientName} (${phone}) successfully!`, 'success');
      }

      activeBroadcast.sent++;
      batchCount++;

    } catch (error) {
      activeBroadcast.failed++;
      addLog(`Failed to send to ${recipientName} (${phone}): ${error.message}`, 'error');
    }

    // 5. Post-Message randomized human cooldown delay (Anti-Ban safety #2 - Tier 1)
    if (i < contacts.length - 1) {
      // Check if we hit a batch size pause (Anti-Ban safety #2 - Tier 2)
      if (batchCount >= safety.batchSize) {
        addLog(`Batch limit (${safety.batchSize}) reached. Initiating safety cooldown for ${safety.batchCooldown} seconds...`, 'warning');
        batchCount = 0;
        
        let timeLeft = safety.batchCooldown;
        while (timeLeft > 0) {
          if (stopBroadcastRequested) break;
          // Count down in chunks so user sees timer updates
          await new Promise(r => setTimeout(r, 5000));
          timeLeft -= 5;
          if (timeLeft > 0) {
            addLog(`Cooldown countdown: ${timeLeft}s remaining...`, 'info');
          }
        }
      } else {
        const nextDelay = Math.floor(Math.random() * (safety.maxDelay - safety.minDelay + 1)) + safety.minDelay;
        addLog(`Waiting safety interval of ${nextDelay}s before next contact...`, 'info');
        
        let delayTimer = nextDelay;
        while (delayTimer > 0) {
          if (stopBroadcastRequested) break;
          // Await 1s intervals to remain responsive to stop commands
          await new Promise(r => setTimeout(r, 1000));
          delayTimer--;
        }
      }
    }
  }

  // Cleanup
  activeBroadcast.inProgress = false;
  addLog(`Broadcast complete! Total successfully sent: ${activeBroadcast.sent}, Failed: ${activeBroadcast.failed}`, 'success');
  broadcastState('broadcast_complete', {
    progress: {
      sent: activeBroadcast.sent,
      failed: activeBroadcast.failed,
      total: activeBroadcast.total,
      inProgress: false
    }
  });

  // Keep final session cached, clean up temporary media upload
  if (attachment && fs.existsSync(attachment.path)) {
    try {
      fs.unlinkSync(attachment.path);
      console.log('Cleaned up temporary upload file:', attachment.path);
    } catch (err) {
      console.error('Error cleaning up file:', err);
    }
  }
}

// Global server initialization and listening
app.listen(PORT, () => {
  console.log(`==================================================`);
  console.log(`WhatsApp Broadcast Server running on Port ${PORT}`);
  console.log(`Standard Workspace Path: ${__dirname}`);
  console.log(`==================================================`);
});
