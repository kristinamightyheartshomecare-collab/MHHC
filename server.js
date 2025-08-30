// Shift Board — minimal Node/Express backend with SSE push (no Google)
// Data stored in ./data.json (JSON file). Admin PIN below.
// Deploy on Render: Build = "npm install", Start = "npm start"

const express = require('express');
const cors = require('cors');
const fs = require('fs');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;
const DATA_FILE = path.join(__dirname, 'data.json');
const ADMIN_PIN = process.env.ADMIN_PIN || '11302022'; // change in Render env if you want

// --- helpers ---
function readData() {
  try {
    const raw = fs.readFileSync(DATA_FILE, 'utf8');
    const arr = JSON.parse(raw || '[]');
    return Array.isArray(arr) ? arr : [];
  } catch (_) {
    return [];
  }
}
function writeData(arr) {
  fs.writeFileSync(DATA_FILE, JSON.stringify(arr, null, 2));
  bumpVersion();
}

// --- SSE (push updates to clients when anything changes) ---
let VERSION = Date.now();
const clients = new Set();
function bumpVersion() {
  VERSION = Date.now();
  for (const res of clients) {
    res.write(`data: {"version": ${VERSION}}\n\n`);
  }
}
app.get('/api/stream', (req, res) => {
  res.set({
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    'Connection': 'keep-alive',
  });
  res.flushHeaders?.();
  res.write(`retry: 5000\n`);
  clients.add(res);
  req.on('close', () => clients.delete(res));
});

// --- middleware & static ---
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// --- API ---
app.get('/api/shifts', (_req, res) => {
  const items = readData().sort((a,b)=> new Date(a.start) - new Date(b.start));
  res.json({ ok: true, items, version: VERSION });
});

function requirePin(req, res, next) {
  const pin = req.headers['x-admin-pin'] || req.query.pin || (req.body && req.body.pin);
  if (pin !== ADMIN_PIN) return res.status(401).json({ ok:false, error:'bad_pin' });
  next();
}

app.post('/api/claim', (req, res) => {
  const { id, name } = req.body || {};
  if (!id || !name) return res.status(400).json({ ok:false, error:'missing_id_or_name' });
  const data = readData();
  const idx = data.findIndex(s => String(s.id) === String(id));
  if (idx === -1) return res.status(404).json({ ok:false, error:'not_found' });
  if (data[idx].claimed) return res.status(409).json({ ok:false, error:'already_claimed' });

  data[idx].claimed = true;
  data[idx].claimer = name;
  data[idx].claimedAt = new Date().toISOString();
  writeData(data);
  res.json({ ok:true });
});

app.post('/api/create', requirePin, (req, res) => {
  const { id, city, start, end } = req.body || {};
  if (!id || !city || !start || !end) return res.status(400).json({ ok:false, error:'missing_fields' });
  const data = readData();
  if (data.some(s => String(s.id) === String(id))) return res.status(409).json({ ok:false, error:'id_exists' });
  data.push({ id, city, start, end, claimed:false, claimer:'', claimedAt:'' });
  writeData(data);
  res.json({ ok:true });
});

app.post('/api/update', requirePin, (req, res) => {
  const { id, city, start, end } = req.body || {};
  if (!id) return res.status(400).json({ ok:false, error:'missing_id' });
  const data = readData();
  const idx = data.findIndex(s => String(s.id) === String(id));
  if (idx === -1) return res.status(404).json({ ok:false, error:'not_found' });
  if (city)  data[idx].city = city;
  if (start) data[idx].start = start;
  if (end)   data[idx].end = end;
  writeData(data);
  res.json({ ok:true });
});

app.post('/api/remove', requirePin, (req, res) => {
  const { id } = req.body || {};
  if (!id) return res.status(400).json({ ok:false, error:'missing_id' });
  const data = readData();
  const next = data.filter(s => String(s.id) !== String(id));
  if (next.length === data.length) return res.status(404).json({ ok:false, error:'not_found' });
  writeData(next);
  res.json({ ok:true });
});

app.post('/api/seed', requirePin, (_req, res) => {
  const rows = [
    { id:'s1', city:'Madison',   start:'2025-08-29T11:00:00', end:'2025-08-29T14:00:00', claimed:false, claimer:'', claimedAt:'' },
    { id:'s2', city:'Antioch',   start:'2025-08-29T11:00:00', end:'2025-08-29T15:00:00', claimed:false, claimer:'', claimedAt:'' },
    { id:'s3', city:'Nashville', start:'2025-08-29T14:00:00', end:'2025-08-29T18:00:00', claimed:false, claimer:'', claimedAt:'' }
  ];
  writeData(rows);
  res.json({ ok:true, added: rows.length });
});

// Fallback to index.html for root
app.get('*', (_req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.listen(PORT, () => {
  if (!fs.existsSync(DATA_FILE)) fs.writeFileSync(DATA_FILE, '[]\n');
  console.log('Shift board running on port', PORT);
});

