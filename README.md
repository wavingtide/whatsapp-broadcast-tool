# AuraCast - Premium WhatsApp Broadcast Suite 🚀

AuraCast is a **100% free, privacy-first, self-hosted bulk WhatsApp messaging suite** equipped with rich customization engines and high-security anti-ban mechanics. It runs completely locally on your computer, eliminating third-party subscription plans and Meta template-access fees.

---

## Key Features

*   **Zero Cost Platform**: Links directly to your existing WhatsApp account via local browser emulation (`whatsapp-web.js` + Puppeteer).
*   **Rich Variable Rendering**: Drag & drop standard `.csv` spreadsheet files, automatically extract column headers, and inject personalized tags like `{Name}` or `{Invoice}` directly into message templates.
*   **Media Attachments**: Seamlessly send images (PNG/JPG) or document files (PDFs) in bulk as native WhatsApp attachments.
*   **Advanced Anti-Ban Safety Suite**:
    1.  **Typing Simulation**: Triggers the realistic "typing..." state in recipient chats for 2–5 seconds before dispatching.
    2.  **Double-Tiered Random Delays**: Enforces randomized wait times (e.g., 10–20s) between consecutive dispatches.
    3.  **Batch Pause Cooldowns**: Pauses execution (e.g., for 1–2 minutes) after sending a defined batch of messages to prevent account flagging.
    4.  **Spintax Wording Enginer**: Compose templates with randomized variations (e.g., `{Hi|Hello|Hey}`) so no two messages are identical.
    5.  **WhatsApp ID Check**: Verifies if the phone number has a registered WhatsApp ID before initiating, avoiding suspicous delivery failures.

---

## Getting Started

### Prerequisites

*   Make sure you have [Node.js](https://nodejs.org/) installed (v18 or higher recommended).
*   A mobile device running WhatsApp with a working camera to scan the session QR code.

### Installation

If you haven't done so, install dependencies in both the backend and frontend folders. (The AI assistant has already performed this for you!)

### Launching the Application

You will need to open **two terminal windows** (or run them in the background):

#### 1. Start the Backend Server (Terminal 1)
```bash
cd backend
npm start
```
*The local Express server will spin up on port `5000`.*

#### 2. Start the Frontend Dashboard (Terminal 2)
```bash
cd frontend
npm run dev
```
*This starts the Vite development server on port `3000` (http://localhost:3000).*

---

## Step-by-Step Campaign Guide

1.  **Boot & Connect**: 
    *   Open your browser to `http://localhost:3000`.
    *   Click **Connect** in the top right corner.
    *   A high-fidelity modal will appear with a QR code. Open WhatsApp on your phone -> Linked Devices -> Scan the QR Code.
    *   Once synced, the header indicator will switch to **Engine: READY**.
2.  **Upload Recipient Directory**:
    *   Drag and drop a `.csv` file containing your recipient details.
    *   Map the **Phone Column** and **Name Column** from your sheet's column headers.
3.  **Draft Message & Attachments**:
    *   Write your template text. Click any of the dynamic tag badges (e.g. `{Name}`) to inject variables.
    *   Use Spintax variations like `{Hi|Hello|Hey}` in your message text for anti-ban randomized wording.
    *   Drag and drop an optional image or PDF in Step 3.
4.  **Verify & Launch**:
    *   Look at the **Live Preview** block. It renders the template using the values of your spreadsheet's very first contact, giving you a 100% accurate visual representation of the final message.
    *   Configure the **Anti-Ban delays** in Step 3 (we recommend a minimum delay of `10s` and a batch size of `10`).
    *   Click **Execute Broadcast Campaign** and watch the real-time monospace terminal log each transmission, delay, and safety cooldown.
