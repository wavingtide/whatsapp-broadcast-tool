import React, { useState, useEffect, useRef } from 'react';
import Papa from 'papaparse';
import { 
  MessageSquare, 
  Users, 
  QrCode, 
  Settings, 
  AlertTriangle, 
  Trash2, 
  Play, 
  Square, 
  CheckCircle2, 
  Image, 
  FileText, 
  FileUp, 
  Sparkles,
  Link,
  Link2Off,
  Terminal,
  Activity,
  UserCheck
} from 'lucide-react';

const API_BASE = 'http://localhost:5000';

export default function App() {
  // WhatsApp connection states
  const [clientStatus, setClientStatus] = useState('DISCONNECTED');
  const [qrCode, setQrCode] = useState('');
  
  // CSV Import States
  const [contacts, setContacts] = useState([]);
  const [csvHeaders, setCsvHeaders] = useState([]);
  const [mappedColumns, setMappedColumns] = useState({ phone: '', name: '' });
  const [dragActive, setDragActive] = useState(false);
  const [fileName, setFileName] = useState('');

  // Message Editor States
  const [templateText, setTemplateText] = useState('Hi {Name},\n\n{Hope you are doing well|Hope you are having a fantastic day}! We wanted to share that your document is ready.\n\nBest regards,\nAutomated Broadcast Team');
  const [spintaxPreview, setSpintaxPreview] = useState('');
  
  // Attachment States
  const [attachment, setAttachment] = useState(null); // { path, name, mimeType }
  const [uploading, setUploading] = useState(false);
  const fileInputRef = useRef(null);

  // Safety & Anti-Ban Config States
  const [safetySettings, setSafetySettings] = useState({
    minDelay: 10,
    maxDelay: 20,
    batchSize: 10,
    batchCooldown: 60
  });

  // Broadcast Running States
  const [progress, setProgress] = useState({ sent: 0, failed: 0, total: 0, inProgress: false });
  const [logs, setLogs] = useState([]);
  const terminalEndRef = useRef(null);

  // Connect to SSE Status updates
  useEffect(() => {
    let eventSource = null;

    const connectSSE = () => {
      console.log('Establishing connection to status stream...');
      eventSource = new EventSource(`${API_BASE}/api/status`);

      eventSource.onmessage = (event) => {
        const payload = JSON.parse(event.data);
        const { type, data } = payload;

        if (type === 'init') {
          setClientStatus(data.status);
          setQrCode(data.qr || '');
          if (data.activeBroadcast) {
            setProgress({
              sent: data.activeBroadcast.sent,
              failed: data.activeBroadcast.failed,
              total: data.activeBroadcast.total,
              inProgress: true
            });
            setLogs(data.activeBroadcast.logs || []);
          }
        } else if (type === 'qr') {
          setClientStatus(data.status);
          setQrCode(data.qr);
        } else if (type === 'status') {
          setClientStatus(data.status);
          if (data.status !== 'QR_CODE') {
            setQrCode('');
          }
          if (data.error) {
            appendLocalLog(`[ERROR] Connection: ${data.error}`, 'error');
          }
        } else if (type === 'broadcast_log') {
          setLogs((prev) => [...prev, data.log]);
          setProgress(data.progress);
        } else if (type === 'broadcast_complete') {
          setProgress(data.progress);
          appendLocalLog('Broadcast task completed.', 'success');
        }
      };

      eventSource.onerror = (err) => {
        console.error('EventSource connection error:', err);
        setClientStatus('DISCONNECTED');
        eventSource.close();
        // Retry connection after 5 seconds
        setTimeout(connectSSE, 5000);
      };
    };

    connectSSE();

    return () => {
      if (eventSource) eventSource.close();
    };
  }, []);

  // Generate real-time Spintax and personalized previews
  useEffect(() => {
    if (!templateText) {
      setSpintaxPreview('');
      return;
    }

    // Resolve spintax logic (e.g. {Hi|Hello})
    const parseSpintaxLocal = (text) => {
      const spintaxPattern = /\{([^{}]+)\}/g;
      let matches;
      let result = text;
      while ((matches = spintaxPattern.exec(result)) !== null) {
        const options = matches[1].split('|');
        // Just pick first option as static preview, or select index
        result = result.replace(matches[0], options[0]);
        spintaxPattern.lastIndex = 0;
      }
      return result;
    };

    // Personalize template with first contact values (if available)
    let sampleData = { Name: 'John Doe', Phone: '123456789' };
    if (contacts.length > 0) {
      const firstRow = contacts[0];
      sampleData = { ...firstRow };
      // Map standard keys
      if (mappedColumns.name && firstRow[mappedColumns.name]) {
        sampleData['Name'] = firstRow[mappedColumns.name];
      }
      if (mappedColumns.phone && firstRow[mappedColumns.phone]) {
        sampleData['Phone'] = firstRow[mappedColumns.phone];
      }
    }

    let preview = templateText;
    Object.keys(sampleData).forEach(key => {
      const pattern = new RegExp(`{${key}}`, 'gi');
      preview = preview.replace(pattern, sampleData[key]);
    });

    setSpintaxPreview(parseSpintaxLocal(preview));

  }, [templateText, contacts, mappedColumns]);

  // Auto-scroll terminal logs to bottom
  useEffect(() => {
    if (terminalEndRef.current) {
      terminalEndRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [logs]);

  // Utility to append local terminal logs (for UI actions)
  const appendLocalLog = (text, status = 'info') => {
    const logEntry = {
      timestamp: new Date().toLocaleTimeString(),
      text,
      status
    };
    setLogs((prev) => [...prev, logEntry]);
  };

  // Trigger Backend WhatsApp Connection
  const handleConnect = async () => {
    try {
      appendLocalLog('Initiating connection to WhatsApp Web engine...', 'info');
      const response = await fetch(`${API_BASE}/api/connect`, { method: 'POST' });
      const data = await response.json();
      if (!data.success) {
        appendLocalLog(`[ERROR] Connection failed: ${data.error}`, 'error');
      }
    } catch (e) {
      appendLocalLog(`[ERROR] Server communication failure: ${e.message}`, 'error');
    }
  };

  // Disconnect session
  const handleDisconnect = async () => {
    if (confirm('Are you sure you want to sign out and clear your WhatsApp session?')) {
      try {
        appendLocalLog('Disconnecting WhatsApp session...', 'warning');
        await fetch(`${API_BASE}/api/disconnect`, { method: 'POST' });
      } catch (e) {
        appendLocalLog(`Failed to disconnect: ${e.message}`, 'error');
      }
    }
  };

  // CSV Drag and Drop Event handlers
  const handleDrag = (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === "dragenter" || e.type === "dragover") {
      setDragActive(true);
    } else if (e.type === "dragleave") {
      setDragActive(false);
    }
  };

  const handleDrop = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      processCSVFile(e.dataTransfer.files[0]);
    }
  };

  const handleFileChange = (e) => {
    if (e.target.files && e.target.files[0]) {
      processCSVFile(e.target.files[0]);
    }
  };

  // Process CSV File with PapaParse
  const processCSVFile = (file) => {
    setFileName(file.name);
    appendLocalLog(`Parsing recipient list file: ${file.name}...`, 'info');
    Papa.parse(file, {
      header: true,
      skipEmptyLines: true,
      complete: (results) => {
        const parsedData = results.data;
        const headers = results.meta.fields || [];

        if (parsedData.length === 0) {
          appendLocalLog('[ERROR] The uploaded file contains no data.', 'error');
          return;
        }

        setContacts(parsedData);
        setCsvHeaders(headers);
        appendLocalLog(`Successfully loaded ${parsedData.length} recipients! Headers: [${headers.join(', ')}]`, 'success');

        // Smart column mapping heuristics
        let phoneCol = '';
        let nameCol = '';
        
        headers.forEach(h => {
          const lower = h.toLowerCase();
          if (lower.includes('phone') || lower.includes('mobile') || lower.includes('tel') || lower.includes('number')) {
            phoneCol = h;
          }
          if (lower.includes('name') || lower.includes('contact') || lower.includes('recipient')) {
            nameCol = h;
          }
        });

        // fallback if no clear match
        if (!phoneCol && headers.length > 0) phoneCol = headers[0];
        if (!nameCol && headers.length > 1) nameCol = headers[1];

        setMappedColumns({ phone: phoneCol, name: nameCol });
      },
      error: (error) => {
        appendLocalLog(`[ERROR] CSV Parse Failure: ${error.message}`, 'error');
      }
    });
  };

  // Trigger Multi-part File Attachment Upload
  const handleAttachmentUpload = async (e) => {
    const file = e.target.files[0];
    if (!file) return;

    setUploading(true);
    appendLocalLog(`Uploading attachment: ${file.name}...`, 'info');

    const formData = new FormData();
    formData.append('file', file);

    try {
      const response = await fetch(`${API_BASE}/api/upload`, {
        method: 'POST',
        body: formData
      });
      const data = await response.json();
      if (data.success) {
        setAttachment(data.file);
        appendLocalLog(`Attachment cached successfully: ${file.name}`, 'success');
      } else {
        appendLocalLog(`[ERROR] File upload failed: ${data.error}`, 'error');
      }
    } catch (err) {
      appendLocalLog(`[ERROR] Failed to send attachment payload: ${err.message}`, 'error');
    } finally {
      setUploading(false);
    }
  };

  // Remove Cached Attachment
  const handleRemoveAttachment = () => {
    setAttachment(null);
    appendLocalLog('Attachment removed.', 'info');
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  // Trigger Bulk Send Broadcast
  const handleStartBroadcast = async () => {
    if (clientStatus !== 'READY') {
      alert('Your WhatsApp client is not connected! Please scan the QR code first.');
      return;
    }
    if (contacts.length === 0) {
      alert('Please upload a CSV contact list before broadcasting.');
      return;
    }
    if (!mappedColumns.phone) {
      alert('Please map the recipient Phone number column first.');
      return;
    }

    const payloadContacts = contacts.map(c => {
      // Standardize Phone & Name keys for backend
      const mapped = { ...c };
      mapped.phone = c[mappedColumns.phone];
      mapped.name = c[mappedColumns.name] || '';
      return mapped;
    });

    try {
      appendLocalLog(`Queueing broadcast request to backend for ${payloadContacts.length} numbers...`, 'info');
      const response = await fetch(`${API_BASE}/api/broadcast`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contacts: payloadContacts,
          template: templateText,
          attachment,
          safetySettings
        })
      });
      const data = await response.json();
      if (data.success) {
        setLogs([]); // clear log window for clean print
        setProgress({ sent: 0, failed: 0, total: payloadContacts.length, inProgress: true });
        appendLocalLog('Broadcast queue started safely on server.', 'success');
      } else {
        appendLocalLog(`[ERROR] Broadcast rejected: ${data.error}`, 'error');
      }
    } catch (e) {
      appendLocalLog(`[ERROR] Broadcast trigger failure: ${e.message}`, 'error');
    }
  };

  // Stop Active Broadcast
  const handleStopBroadcast = async () => {
    try {
      appendLocalLog('Requesting broadcast termination...', 'warning');
      const response = await fetch(`${API_BASE}/api/broadcast/stop`, { method: 'POST' });
      const data = await response.json();
      if (data.success) {
        appendLocalLog('Stop command dispatched successfully.', 'info');
      }
    } catch (e) {
      appendLocalLog(`[ERROR] Failed to send stop signal: ${e.message}`, 'error');
    }
  };

  // Helper to insert CSV column tags into Cursor position in textarea
  const insertVariable = (header) => {
    const textarea = document.getElementById('message-template-area');
    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    const text = templateText;
    const before = text.substring(0, start);
    const after = text.substring(end, text.length);
    const newText = `${before}{${header}}${after}`;
    setTemplateText(newText);
    setTimeout(() => {
      textarea.focus();
      const newCursor = start + header.length + 2;
      textarea.setSelectionRange(newCursor, newCursor);
    }, 10);
  };

  // Clear parsed contacts
  const handleClearContacts = () => {
    setContacts([]);
    setCsvHeaders([]);
    setFileName('');
    setMappedColumns({ phone: '', name: '' });
    appendLocalLog('Recipient contact list cleared.', 'info');
  };

  return (
    <div style={{ maxWidth: '1280px', margin: '0 auto', padding: '0 24px 48px' }}>
      
      {/* Dynamic Glassmorphic App Header */}
      <header className="app-header">
        <div>
          <h1 className="logo-text">
            <Sparkles size={28} className="glow-text-emerald" style={{ color: 'var(--accent-primary)' }} />
            AuraCast <span style={{ fontSize: '0.85rem', padding: '4px 8px', background: 'rgba(255,255,255,0.05)', borderRadius: '6px', color: 'var(--text-muted)', fontWeight: 'normal' }}>v1.0.0</span>
          </h1>
          <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', marginTop: '4px' }}>Free, Privacy-First Local WhatsApp Bulk Broadcast Engine</p>
        </div>
        
        {/* Connection Widget */}
        <div className="glass-panel" style={{ padding: '8px 16px', display: 'flex', alignItems: 'center', gap: '14px', borderRadius: '12px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <span className={`pulse-indicator ${
              clientStatus === 'READY' ? 'ready' : 
              (clientStatus === 'DISCONNECTED' ? 'disconnected' : 'connecting')
            }`}></span>
            <span style={{ fontSize: '0.85rem', fontWeight: '600', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
              Engine: <span style={{ 
                color: clientStatus === 'READY' ? 'var(--accent-primary)' : 
                       (clientStatus === 'DISCONNECTED' ? 'var(--color-error)' : 'var(--color-warning)')
              }}>{clientStatus}</span>
            </span>
          </div>
          
          {clientStatus === 'DISCONNECTED' ? (
            <button className="btn-premium" style={{ padding: '8px 16px', fontSize: '0.8rem', borderRadius: '8px' }} onClick={handleConnect}>
              <Link size={14} /> Connect
            </button>
          ) : (
            <button className="btn-secondary" style={{ padding: '8px 16px', fontSize: '0.8rem', borderRadius: '8px', color: 'var(--color-error)' }} onClick={handleDisconnect}>
              <Link2Off size={14} /> Disconnect
            </button>
          )}
        </div>
      </header>

      {/* Connection QR Code Modal if waiting for scanning */}
      {clientStatus === 'QR_CODE' && qrCode && (
        <div style={{
          position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
          background: 'rgba(5, 7, 12, 0.85)', backdropFilter: 'blur(10px)',
          display: 'flex', justifyContent: 'center', alignItems: 'center', zIndex: 999
        }}>
          <div className="gradient-border-panel" style={{ padding: '32px', width: '400px', textAlign: 'center' }}>
            <QrCode size={40} style={{ color: 'var(--accent-primary)', marginBottom: '16px' }} />
            <h3 style={{ fontSize: '1.4rem', marginBottom: '8px' }}>Authenticate Session</h3>
            <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem', marginBottom: '24px' }}>
              Open WhatsApp on your mobile device, navigate to Linked Devices, and scan this QR code to log in.
            </p>
            <div style={{ background: '#fff', padding: '16px', borderRadius: '14px', display: 'inline-block', marginBottom: '24px' }}>
              <img src={qrCode} alt="WhatsApp Web Auth QR" style={{ width: '220px', height: '220px', display: 'block' }} />
            </div>
            <div>
              <button className="btn-secondary" style={{ width: '100%' }} onClick={() => setClientStatus('DISCONNECTED')}>
                Cancel Scan
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Grid Dashboard */}
      <div className="grid-dashboard">
        
        {/* Left Hand Column: Composer & Importer */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
          
          {/* Step 1: Importer */}
          <div className="glass-panel" style={{ padding: '24px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
              <h2 style={{ display: 'flex', alignItems: 'center', gap: '10px', fontSize: '1.25rem' }}>
                <Users size={20} style={{ color: 'var(--accent-primary)' }} />
                1. Recipient Directory
              </h2>
              {contacts.length > 0 && (
                <button className="btn-secondary" style={{ padding: '6px 12px', fontSize: '0.75rem', borderRadius: '6px', color: 'var(--color-error)' }} onClick={handleClearContacts}>
                  <Trash2 size={12} /> Clear List
                </button>
              )}
            </div>

            {contacts.length === 0 ? (
              <div 
                className={`csv-dropzone ${dragActive ? 'active' : ''}`}
                onDragEnter={handleDrag}
                onDragOver={handleDrag}
                onDragLeave={handleDrag}
                onDrop={handleDrop}
                onClick={() => document.getElementById('csv-file-picker').click()}
              >
                <FileUp size={36} style={{ color: 'var(--text-muted)', marginBottom: '12px' }} />
                <p style={{ fontWeight: '600', marginBottom: '4px' }}>Drag & Drop Recipient CSV</p>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.8rem' }}>or click to browse local files</p>
                <input 
                  id="csv-file-picker" 
                  type="file" 
                  accept=".csv" 
                  style={{ display: 'none' }} 
                  onChange={handleFileChange}
                />
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                
                {/* File Information */}
                <div style={{ padding: '12px 16px', background: 'rgba(255,255,255,0.02)', borderRadius: '10px', border: '1px solid rgba(255,255,255,0.04)', display: 'flex', justifyItems: 'center', justifyContent: 'space-between' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <CheckCircle2 size={16} style={{ color: 'var(--accent-primary)' }} />
                    <span style={{ fontSize: '0.9rem', fontWeight: '600' }}>{fileName}</span>
                    <span style={{ color: 'var(--text-muted)', fontSize: '0.8rem' }}>({contacts.length} entries found)</span>
                  </div>
                </div>

                {/* Column Mapping Selectors */}
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.8rem', color: 'var(--text-muted)', marginBottom: '6px', fontWeight: '500' }}>
                      Recipient Phone Column *
                    </label>
                    <select 
                      className="form-input" 
                      value={mappedColumns.phone}
                      onChange={(e) => setMappedColumns({ ...mappedColumns, phone: e.target.value })}
                    >
                      <option value="">-- Choose Column --</option>
                      {csvHeaders.map(h => <option key={h} value={h}>{h}</option>)}
                    </select>
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.8rem', color: 'var(--text-muted)', marginBottom: '6px', fontWeight: '500' }}>
                      Recipient Name Column (Optional)
                    </label>
                    <select 
                      className="form-input" 
                      value={mappedColumns.name}
                      onChange={(e) => setMappedColumns({ ...mappedColumns, name: e.target.value })}
                    >
                      <option value="">-- Choose Column --</option>
                      {csvHeaders.map(h => <option key={h} value={h}>{h}</option>)}
                    </select>
                  </div>
                </div>

                {/* Small preview table */}
                <div style={{ overflowX: 'auto', border: '1px solid rgba(255,255,255,0.04)', borderRadius: '10px' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.8rem', textAlign: 'left' }}>
                    <thead>
                      <tr style={{ background: 'rgba(255,255,255,0.02)', borderBottom: '1px solid rgba(255,255,255,0.04)' }}>
                        <th style={{ padding: '8px 12px', color: 'var(--text-muted)' }}>#</th>
                        <th style={{ padding: '8px 12px', color: 'var(--text-muted)' }}>Name</th>
                        <th style={{ padding: '8px 12px', color: 'var(--text-muted)' }}>Phone</th>
                        {csvHeaders.filter(h => h !== mappedColumns.phone && h !== mappedColumns.name).slice(0, 2).map(h => (
                          <th key={h} style={{ padding: '8px 12px', color: 'var(--text-muted)' }}>{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {contacts.slice(0, 3).map((item, idx) => (
                        <tr key={idx} style={{ borderBottom: idx < 2 ? '1px solid rgba(255,255,255,0.02)' : 'none' }}>
                          <td style={{ padding: '8px 12px', color: 'var(--text-muted)' }}>{idx + 1}</td>
                          <td style={{ padding: '8px 12px', fontWeight: '500' }}>{item[mappedColumns.name] || 'N/A'}</td>
                          <td style={{ padding: '8px 12px' }}>{item[mappedColumns.phone]}</td>
                          {csvHeaders.filter(h => h !== mappedColumns.phone && h !== mappedColumns.name).slice(0, 2).map(h => (
                            <td key={h} style={{ padding: '8px 12px', color: 'var(--text-muted)' }}>{item[h]}</td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {contacts.length > 3 && (
                    <div style={{ padding: '8px 12px', textAlign: 'center', background: 'rgba(255,255,255,0.01)', borderTop: '1px solid rgba(255,255,255,0.02)', color: 'var(--text-muted)', fontSize: '0.75rem' }}>
                      And {contacts.length - 3} other entries...
                    </div>
                  )}
                </div>

              </div>
            )}
          </div>

          {/* Step 2: Message Composer */}
          <div className="glass-panel" style={{ padding: '24px' }}>
            <h2 style={{ display: 'flex', alignItems: 'center', gap: '10px', fontSize: '1.25rem', marginBottom: '16px' }}>
              <MessageSquare size={20} style={{ color: 'var(--accent-primary)' }} />
              2. Custom Message Template
            </h2>

            {/* Dynamic Insertion Badges */}
            {csvHeaders.length > 0 && (
              <div style={{ marginBottom: '12px' }}>
                <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginBottom: '6px', fontWeight: '500' }}>
                  Click to insert recipient tags:
                </p>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                  {csvHeaders.map(h => (
                    <span key={h} className="badge-variable" onClick={() => insertVariable(h)}>
                      {`{${h}}`}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {/* Spintax Helper Info Banner */}
            <div style={{ 
              padding: '10px 14px', background: 'rgba(139, 92, 246, 0.05)', 
              border: '1px solid rgba(139, 92, 246, 0.15)', borderRadius: '10px', 
              fontSize: '0.8rem', display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '12px' 
            }}>
              <Sparkles size={14} style={{ color: 'var(--accent-secondary)' }} />
              <span>
                <strong>Anti-Ban Tip:</strong> Write Spintax variants like <code>{"{Hello|Hi|Hey}"}</code> to randomize greetings per recipient!
              </span>
            </div>

            {/* Textarea */}
            <div style={{ marginBottom: '16px' }}>
              <textarea
                id="message-template-area"
                className="form-input"
                style={{ height: '180px', resize: 'vertical', fontFamily: 'var(--font-family)', lineHeight: '1.5' }}
                value={templateText}
                onChange={(e) => setTemplateText(e.target.value)}
                placeholder="Draft your template here. Use curly braces to embed CSV headers e.g. Hi {Name}."
              />
            </div>

            {/* Dynamic Real-time Preview Area */}
            <div>
              <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginBottom: '8px', fontWeight: '600', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                Recipient Live Preview ({contacts.length > 0 ? 'First Contact' : 'Sample Contact'})
              </p>
              <div style={{ 
                padding: '14px 18px', background: '#0e111a', border: '1px solid rgba(255,255,255,0.03)', 
                borderRadius: '12px', fontSize: '0.85rem', whiteSpace: 'pre-wrap', lineHeight: '1.6', position: 'relative'
              }}>
                <span style={{ position: 'absolute', top: '8px', right: '12px', fontSize: '0.7rem', color: 'var(--text-muted)', background: 'rgba(255,255,255,0.04)', padding: '2px 6px', borderRadius: '4px' }}>
                  Live Preview
                </span>
                {spintaxPreview || <span style={{ color: 'var(--text-muted)', italic: true }}>Start composing your message above...</span>}
              </div>
            </div>

          </div>

        </div>

        {/* Right Hand Column: Safety Panel, Attachments, Live progress terminal */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
          
          {/* Step 3: Attachments & Safety Config */}
          <div className="glass-panel" style={{ padding: '24px' }}>
            <h2 style={{ display: 'flex', alignItems: 'center', gap: '10px', fontSize: '1.25rem', marginBottom: '16px' }}>
              <Settings size={20} style={{ color: 'var(--accent-primary)' }} />
              3. Campaign Attachments & Safety
            </h2>

            {/* File attachment upload box */}
            <div style={{ marginBottom: '20px' }}>
              <label style={{ display: 'block', fontSize: '0.8rem', color: 'var(--text-muted)', marginBottom: '6px', fontWeight: '500' }}>
                Campaign Attachment (Image/PDF)
              </label>

              {attachment ? (
                <div style={{ 
                  display: 'flex', alignItems: 'center', justifyContent: 'space-between', 
                  padding: '10px 14px', background: 'rgba(37, 211, 102, 0.05)', 
                  border: '1px solid rgba(37, 211, 102, 0.2)', borderRadius: '10px' 
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    {attachment.mimeType?.startsWith('image/') ? <Image size={16} style={{ color: 'var(--accent-primary)' }} /> : <FileText size={16} style={{ color: 'var(--accent-primary)' }} />}
                    <span style={{ fontSize: '0.85rem', fontWeight: '600' }}>{attachment.name}</span>
                  </div>
                  <button className="btn-secondary" style={{ padding: '4px 8px', borderRadius: '4px', color: 'var(--color-error)', border: 'none', background: 'transparent' }} onClick={handleRemoveAttachment}>
                    <Trash2 size={14} />
                  </button>
                </div>
              ) : (
                <div 
                  style={{ 
                    border: '1.5px dashed rgba(255,255,255,0.08)', borderRadius: '10px', 
                    padding: '18px', textAlign: 'center', cursor: 'pointer', background: 'rgba(255,255,255,0.005)' 
                  }}
                  onClick={() => !uploading && fileInputRef.current.click()}
                >
                  {uploading ? (
                    <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>Uploading, please wait...</span>
                  ) : (
                    <>
                      <FileUp size={20} style={{ color: 'var(--text-muted)', marginBottom: '6px' }} />
                      <p style={{ fontSize: '0.8rem', fontWeight: '600' }}>Click to Upload Media</p>
                      <p style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>Supports PNG, JPG, PDF (Max 15MB)</p>
                    </>
                  )}
                  <input 
                    ref={fileInputRef}
                    type="file" 
                    accept="image/*,application/pdf" 
                    style={{ display: 'none' }} 
                    onChange={handleAttachmentUpload}
                    disabled={uploading}
                  />
                </div>
              )}
            </div>

            {/* Anti-Ban Safety Parameters */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: 'var(--color-warning)', padding: '8px 10px', background: 'rgba(245, 158, 11, 0.05)', borderRadius: '8px', border: '1px solid rgba(245, 158, 11, 0.15)', fontSize: '0.75rem' }}>
                <AlertTriangle size={14} style={{ flexShrink: 0 }} />
                <span>Anti-ban safeguards are automatically enforced on our campaign queue.</span>
              </div>

              {/* Message intervals */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.75rem', color: 'var(--text-muted)', marginBottom: '4px' }}>Min Delay (s)</label>
                  <input 
                    type="number" 
                    className="form-input" 
                    style={{ padding: '8px 12px', fontSize: '0.85rem' }}
                    value={safetySettings.minDelay} 
                    onChange={(e) => setSafetySettings({ ...safetySettings, minDelay: Math.max(1, parseInt(e.target.value) || 1) })}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '0.75rem', color: 'var(--text-muted)', marginBottom: '4px' }}>Max Delay (s)</label>
                  <input 
                    type="number" 
                    className="form-input" 
                    style={{ padding: '8px 12px', fontSize: '0.85rem' }}
                    value={safetySettings.maxDelay} 
                    onChange={(e) => setSafetySettings({ ...safetySettings, maxDelay: Math.max(1, parseInt(e.target.value) || 1) })}
                  />
                </div>
              </div>

              {/* Batch Settings */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.75rem', color: 'var(--text-muted)', marginBottom: '4px' }}>Batch Size (caps)</label>
                  <input 
                    type="number" 
                    className="form-input" 
                    style={{ padding: '8px 12px', fontSize: '0.85rem' }}
                    value={safetySettings.batchSize} 
                    onChange={(e) => setSafetySettings({ ...safetySettings, batchSize: Math.max(1, parseInt(e.target.value) || 1) })}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '0.75rem', color: 'var(--text-muted)', marginBottom: '4px' }}>Batch Cooldown (s)</label>
                  <input 
                    type="number" 
                    className="form-input" 
                    style={{ padding: '8px 12px', fontSize: '0.85rem' }}
                    value={safetySettings.batchCooldown} 
                    onChange={(e) => setSafetySettings({ ...safetySettings, batchCooldown: Math.max(1, parseInt(e.target.value) || 1) })}
                  />
                </div>
              </div>
            </div>

            {/* Campaign Actions */}
            <div style={{ marginTop: '24px', display: 'flex', gap: '12px' }}>
              {progress.inProgress ? (
                <button className="btn-premium btn-danger" style={{ flex: 1, padding: '14px' }} onClick={handleStopBroadcast}>
                  <Square size={16} /> Stop Broadcast
                </button>
              ) : (
                <button 
                  className="btn-premium" 
                  style={{ flex: 1, padding: '14px' }} 
                  disabled={clientStatus !== 'READY' || contacts.length === 0}
                  onClick={handleStartBroadcast}
                >
                  <Play size={16} /> Execute Broadcast Campaign
                </button>
              )}
            </div>

          </div>

          {/* Step 4: Campaign Progress Monitor Console */}
          <div className="glass-panel" style={{ padding: '24px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px' }}>
              <h2 style={{ display: 'flex', alignItems: 'center', gap: '10px', fontSize: '1.25rem' }}>
                <Terminal size={20} style={{ color: 'var(--accent-primary)' }} />
                4. Live Progress Console
              </h2>
              
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px', fontSize: '0.8rem', fontWeight: '600' }}>
                <span style={{ color: 'var(--accent-primary)' }}>S: {progress.sent}</span>
                <span style={{ color: 'var(--color-error)' }}>F: {progress.failed}</span>
                <span style={{ color: 'var(--text-muted)' }}>T: {progress.total}</span>
              </div>
            </div>

            {/* Progress Bar */}
            {progress.total > 0 && (
              <div style={{ marginBottom: '16px' }}>
                <div style={{ width: '100%', height: '6px', background: 'rgba(255,255,255,0.05)', borderRadius: '10px', overflow: 'hidden' }}>
                  <div style={{ 
                    height: '100%', 
                    width: `${((progress.sent + progress.failed) / progress.total) * 100}%`,
                    background: 'linear-gradient(90deg, var(--accent-primary), var(--accent-wa))',
                    transition: 'width 0.4s ease'
                  }} />
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '6px', fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                  <span>Broadcast Completion: {Math.round(((progress.sent + progress.failed) / progress.total) * 100) || 0}%</span>
                  {progress.inProgress && (
                    <span style={{ display: 'flex', alignItems: 'center', gap: '4px', color: 'var(--accent-primary)' }}>
                      <Activity size={10} className="pulse-indicator" style={{ width: '6px', height: '6px' }} /> Queue processing...
                    </span>
                  )}
                </div>
              </div>
            )}

            {/* Monospace scrolling terminal panel */}
            <div className="terminal-container">
              {logs.length === 0 ? (
                <div style={{ color: 'var(--text-muted)', display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100%', flexDirection: 'column', gap: '8px' }}>
                  <Terminal size={24} style={{ opacity: 0.3 }} />
                  <span>Terminal idle. Awaiting campaign execution logs...</span>
                </div>
              ) : (
                logs.map((log, idx) => (
                  <div key={idx} className="terminal-line">
                    <span className="terminal-timestamp">[{log.timestamp}]</span>
                    <span className={`terminal-status-badge status-${log.status}`}>
                      {log.status === 'success' ? '✔ ok' : (log.status === 'error' ? '✘ error' : '• info')}
                    </span>
                    <span style={{ color: log.status === 'success' ? '#a7f3d0' : (log.status === 'error' ? '#fca5a5' : '#e2e8f0') }}>
                      {log.text}
                    </span>
                  </div>
                ))
              )}
              <div ref={terminalEndRef} />
            </div>

          </div>

        </div>

      </div>

    </div>
  );
}
