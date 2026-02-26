/**
 * AutoResolve — Main Server
 * Express + WebSocket server with real-time agent monitoring.
 */
require('dotenv').config();
const express = require('express');
const http = require('http');
const WebSocket = require('ws');
const cors = require('cors');
const helmet = require('helmet');
const path = require('path');

const PipelineOrchestrator = require('./services/PipelineOrchestrator');
const apiRoutes = require('./routes/api');
const eventBus = require('./utils/eventBus');

const app = express();
const server = http.createServer(app);
const wss = new WebSocket.Server({ server, path: '/ws' });

// Middleware
app.use(helmet({
    contentSecurityPolicy: false, // Allow inline scripts for dashboard
}));
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, '..', 'public')));

// Initialize orchestrator
const orchestrator = new PipelineOrchestrator();

// API routes
app.use('/api', apiRoutes(orchestrator));

// WebSocket — broadcast all agent events to connected clients
wss.on('connection', (ws) => {
    console.log('🔌 Dashboard client connected');

    // Send initial state
    ws.send(JSON.stringify({
        type: 'init',
        data: orchestrator.getDashboardData(),
    }));

    ws.on('close', () => {
        console.log('🔌 Dashboard client disconnected');
    });
});

// Forward all events to WebSocket clients
eventBus.subscribe('*', (message) => {
    const payload = JSON.stringify({
        type: 'event',
        channel: message.channel,
        data: message.payload,
        timestamp: message.timestamp,
    });

    wss.clients.forEach((client) => {
        if (client.readyState === WebSocket.OPEN) {
            client.send(payload);
        }
    });
});

// Serve dashboard
app.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, '..', 'public', 'index.html'));
});

// Start server
const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
    console.log(`
╔══════════════════════════════════════════════════════════╗
║                                                          ║
║   🤖  AutoResolve — Autonomous Issue Remediation Swarm   ║
║                                                          ║
║   Dashboard:  http://localhost:${PORT}                      ║
║   API:        http://localhost:${PORT}/api                   ║
║   WebSocket:  ws://localhost:${PORT}/ws                      ║
║                                                          ║
║   Agents: Triage | Environment | Debug | Patch | Delivery║
║                                                          ║
╚══════════════════════════════════════════════════════════╝
  `);
});

module.exports = { app, server, orchestrator };
