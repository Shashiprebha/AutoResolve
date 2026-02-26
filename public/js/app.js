/**
 * AutoResolve Dashboard — Client-Side Application
 * Real-time WebSocket connection, pipeline visualization, and agent monitoring.
 */

// ========================================
// STATE MANAGEMENT
// ========================================

const state = {
    ws: null,
    connected: false,
    pipelines: [],
    agents: {},
    metrics: {},
    events: [],
    reconnectAttempts: 0,
    maxReconnectAttempts: 10,
    reconnectDelay: 2000,
};

// ========================================
// WEBSOCKET CONNECTION
// ========================================

function connectWebSocket() {
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${protocol}//${window.location.host}/ws`;

    state.ws = new WebSocket(wsUrl);

    state.ws.onopen = () => {
        state.connected = true;
        state.reconnectAttempts = 0;
        updateConnectionStatus(true);
        addEvent('system', 'Connected to AutoResolve server', 'success');
    };

    state.ws.onmessage = (event) => {
        try {
            const message = JSON.parse(event.data);
            handleMessage(message);
        } catch (err) {
            console.error('Failed to parse WebSocket message:', err);
        }
    };

    state.ws.onclose = () => {
        state.connected = false;
        updateConnectionStatus(false);

        if (state.reconnectAttempts < state.maxReconnectAttempts) {
            state.reconnectAttempts++;
            const delay = state.reconnectDelay * Math.min(state.reconnectAttempts, 5);
            setTimeout(connectWebSocket, delay);
        }
    };

    state.ws.onerror = () => {
        state.connected = false;
        updateConnectionStatus(false);
    };
}

function handleMessage(message) {
    switch (message.type) {
        case 'init':
            handleInitData(message.data);
            break;
        case 'event':
            handleEvent(message);
            break;
    }
}

function handleInitData(data) {
    if (data.metrics) updateMetrics(data.metrics);
    if (data.pipelines) {
        state.pipelines = data.pipelines;
        renderPipelines();
    }
    if (data.agents) {
        data.agents.forEach(agent => {
            state.agents[agent.key] = agent;
        });
        updateAgentCards();
    }
}

function handleEvent(message) {
    const { channel, data } = message;

    // Add to event feed
    const eventType = getEventType(channel);
    const eventMessage = formatEventMessage(channel, data);
    addEvent(channel, eventMessage, eventType);

    // Handle specific event types
    if (channel === 'pipeline:created') {
        showToast('info', `Pipeline started for "${data.issueTitle}"`);
        refreshDashboard();
    }

    if (channel === 'pipeline:stage') {
        refreshDashboard();
    }

    if (channel === 'pipeline:complete') {
        showToast('success', `Pipeline complete! PR #${data.pullRequest?.number} opened`);
        refreshDashboard();
    }

    if (channel === 'pipeline:failed') {
        showToast('error', `Pipeline failed at ${data.stage}: ${data.error}`);
        refreshDashboard();
    }

    if (channel === 'pipeline:requires-human') {
        showToast('error', '⚠️ Human intervention required');
        refreshDashboard();
    }

    if (channel.startsWith('agent:') && channel.includes(':start')) {
        refreshAgents();
    }

    if (channel.startsWith('agent:') && (channel.includes(':complete') || channel.includes(':failed'))) {
        refreshAgents();
    }

    if (channel === 'agent:circuit-breaker') {
        showToast('error', `⚡ Circuit breaker tripped: ${data.agentName}`);
        refreshAgents();
    }
}

// ========================================
// API CALLS
// ========================================

async function refreshDashboard() {
    try {
        const res = await fetch('/api/dashboard');
        const data = await res.json();
        handleInitData(data);
    } catch (err) {
        console.error('Failed to refresh dashboard:', err);
    }
}

async function refreshAgents() {
    try {
        const res = await fetch('/api/agents');
        const agents = await res.json();
        agents.forEach(agent => {
            state.agents[agent.key] = agent;
        });
        updateAgentCards();
    } catch (err) {
        console.error('Failed to refresh agents:', err);
    }
}

async function refreshCacheStats() {
    try {
        const res = await fetch('/api/cache/stats');
        const stats = await res.json();
        document.getElementById('metricCacheRate').textContent = stats.hitRate || '0%';
    } catch (err) { /* silent */ }
}

async function refreshDLPStats() {
    try {
        const res = await fetch('/api/security/dlp');
        const stats = await res.json();
        document.getElementById('metricDLPRedactions').textContent = stats.totalRedactions || 0;
    } catch (err) { /* silent */ }
}

// ========================================
// SUBMIT ISSUES
// ========================================

async function submitDemoIssue() {
    const btn = document.getElementById('demoBtn');
    btn.disabled = true;
    btn.textContent = '⏳ Launching...';

    try {
        const res = await fetch('/api/demo/submit', { method: 'POST' });
        const data = await res.json();
        showToast('info', `Demo pipeline ${data.pipelineId} started!`);
    } catch (err) {
        showToast('error', 'Failed to submit demo issue');
    }

    setTimeout(() => {
        btn.disabled = false;
        btn.textContent = '⚡ Demo Issue';
    }, 2000);
}

async function submitIssue(event) {
    event.preventDefault();
    const btn = document.getElementById('submitIssueBtn');
    btn.disabled = true;
    btn.textContent = '⏳ Launching...';

    const issue = {
        id: `issue-${Date.now()}`,
        number: Math.floor(Math.random() * 500) + 1,
        title: document.getElementById('issueTitle').value,
        body: document.getElementById('issueBody').value,
        source: document.getElementById('issueSource').value,
        labels: ['bug'],
        createdAt: new Date().toISOString(),
    };

    const repository = {
        url: 'https://github.com/example-org/my-app',
        language: document.getElementById('repoLang').value,
        defaultBranch: 'main',
    };

    try {
        const res = await fetch('/api/issues', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ issue, repository }),
        });
        const data = await res.json();
        showToast('success', `Pipeline ${data.pipelineId} created!`);
        closeModal();
        document.getElementById('issueForm').reset();
    } catch (err) {
        showToast('error', 'Failed to submit issue');
    }

    setTimeout(() => {
        btn.disabled = false;
        btn.textContent = '🚀 Launch Pipeline';
    }, 2000);
}

// ========================================
// UI UPDATES
// ========================================

function updateConnectionStatus(connected) {
    const dot = document.getElementById('statusDot');
    const text = document.getElementById('statusText');

    if (connected) {
        dot.className = 'status-dot';
        text.textContent = 'Connected';
    } else {
        dot.className = 'status-dot disconnected';
        text.textContent = 'Disconnected';
    }
}

function updateMetrics(metrics) {
    state.metrics = metrics;

    animateCounter('metricPipelines', metrics.totalPipelines || 0);
    animateCounter('metricSuccess', metrics.successfulPipelines || 0);

    const mttr = metrics.mttr;
    if (mttr && mttr > 0) {
        const seconds = (mttr / 1000).toFixed(1);
        document.getElementById('metricMTTR').textContent = seconds < 60 ? `${seconds}s` : `${(seconds / 60).toFixed(1)}m`;
    }

    document.getElementById('metricMergeRate').textContent = metrics.mergeRate ? `${metrics.mergeRate}%` : '0%';

    const active = metrics.activePipelines || 0;
    document.getElementById('pipelineCount').textContent = `${active} running`;

    // Update trends
    if (metrics.totalPipelines > 0) {
        document.getElementById('metricTrendPipelines').textContent = `+${metrics.totalPipelines}`;
        document.getElementById('metricTrendSuccess').textContent = `+${metrics.successfulPipelines || 0}`;
    }

    refreshCacheStats();
    refreshDLPStats();
}

function updateAgentCards() {
    const agentKeys = ['triage', 'environment', 'debugging', 'patch', 'delivery'];

    agentKeys.forEach(key => {
        const agent = state.agents[key];
        if (!agent) return;

        const card = document.getElementById(`agent-${key}`);
        const statusBadge = document.getElementById(`agentStatus-${key}`);
        const circuitEl = document.getElementById(`circuit-${key}`);
        const completedEl = document.getElementById(`agentCompleted-${key}`);
        const failedEl = document.getElementById(`agentFailed-${key}`);

        // Update status
        const status = agent.status || 'idle';
        statusBadge.className = `agent-status-badge ${status}`;
        const icons = { idle: '●', running: '◎', success: '✓', failed: '✕', blocked: '⊘' };
        statusBadge.textContent = `${icons[status] || '●'} ${status.charAt(0).toUpperCase() + status.slice(1)}`;

        // Active card glow
        if (status === 'running') {
            card.classList.add('active');
        } else {
            card.classList.remove('active');
        }

        // Circuit breaker
        if (agent.circuitBreaker) {
            const cb = agent.circuitBreaker;
            circuitEl.className = `circuit-indicator ${cb.state.toLowerCase()}`;
            const cbIcons = { CLOSED: '◉', OPEN: '⊘', HALF_OPEN: '◐' };
            circuitEl.textContent = `${cbIcons[cb.state] || '◉'} Circuit ${cb.state.replace('_', ' ')}`;
        }

        // Stats
        if (agent.metrics) {
            completedEl.textContent = agent.metrics.tasksCompleted || 0;
            failedEl.textContent = agent.metrics.tasksFailed || 0;
        }
    });
}

function renderPipelines() {
    const container = document.getElementById('pipelineList');
    const pipelines = state.pipelines;

    if (!pipelines || pipelines.length === 0) {
        container.innerHTML = `
      <div class="empty-state">
        <div class="empty-state-icon">📋</div>
        <div class="empty-state-text">No active pipelines. Submit an issue or click "Demo Issue" to get started.</div>
      </div>
    `;
        return;
    }

    container.innerHTML = pipelines.map(pipeline => renderPipelineCard(pipeline)).join('');
}

function renderPipelineCard(pipeline) {
    const severity = pipeline.stages?.triage?.result?.severity || 'medium';
    const title = pipeline.issue?.title || 'Unknown Issue';
    const issueNum = pipeline.issue?.number || '?';
    const status = pipeline.status || 'queued';
    const stages = pipeline.stages || {};

    const duration = pipeline.endTime
        ? formatDuration(pipeline.endTime - pipeline.startTime)
        : formatDuration(Date.now() - pipeline.startTime);

    const severityIcons = { critical: '🔴', high: '🟠', medium: '🟡', low: '🟢' };

    const stageNames = ['triage', 'environment', 'debugging', 'patch', 'delivery'];
    const stageIcons = { triage: '🔍', environment: '🐳', debugging: '🐛', patch: '🔧', delivery: '🚀' };
    const stageLabels = { triage: 'Triage', environment: 'Sandbox', debugging: 'Debug', patch: 'Patch', delivery: 'Deliver' };

    const stagesHtml = stageNames.map(name => {
        const s = stages[name] || {};
        const stStatus = s.status || 'pending';
        const dotContent = {
            pending: '○',
            running: '◎',
            complete: '✓',
            failed: '✕',
        };

        return `
      <div class="pipeline-stage ${stStatus}">
        <div class="stage-dot ${stStatus}">${dotContent[stStatus] || '○'}</div>
        <div class="stage-label">${stageLabels[name]}</div>
      </div>
    `;
    }).join('');

    // PR link if delivery is complete
    const prHtml = stages.delivery?.result?.pullRequest ? `
    <div class="pr-preview">
      <a class="pr-link" href="${stages.delivery.result.pullRequest.url}" target="_blank" rel="noopener">
        🔀 PR #${stages.delivery.result.pullRequest.number}: ${stages.delivery.result.pullRequest.title}
      </a>
    </div>
  ` : '';

    return `
    <div class="pipeline-card" id="pipeline-${pipeline.id}">
      <div class="pipeline-card-header">
        <div class="pipeline-issue">
          <div class="pipeline-issue-icon ${severity}">${severityIcons[severity] || '🟡'}</div>
          <div>
            <div class="pipeline-issue-title">${escapeHtml(title)}</div>
            <div class="pipeline-issue-meta">
              <span>#${issueNum}</span>
              <span>•</span>
              <span>${severity}</span>
              <span>•</span>
              <span>${duration}</span>
            </div>
          </div>
        </div>
        <div class="pipeline-status-chip ${status}">${formatStatus(status)}</div>
      </div>
      <div class="pipeline-stages">${stagesHtml}</div>
      ${prHtml}
    </div>
  `;
}

// ========================================
// EVENT FEED
// ========================================

function addEvent(channel, message, type) {
    const eventList = document.getElementById('eventList');
    const time = new Date().toLocaleTimeString('en-US', { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' });

    const eventHtml = `
    <div class="event-item">
      <div class="event-dot ${type}"></div>
      <div class="event-content">
        <div class="event-message">${escapeHtml(message)}</div>
        <div class="event-time">${time}</div>
      </div>
    </div>
  `;

    eventList.insertAdjacentHTML('afterbegin', eventHtml);

    // Keep max 100 events
    while (eventList.children.length > 100) {
        eventList.lastChild.remove();
    }

    state.events.push({ channel, message, type, time });
}

function clearEvents() {
    const eventList = document.getElementById('eventList');
    eventList.innerHTML = '';
    state.events = [];
    addEvent('system', 'Event feed cleared', 'pipeline');
}

function getEventType(channel) {
    if (channel.includes('complete') || channel.includes('success')) return 'success';
    if (channel.includes('failed') || channel.includes('error') || channel.includes('circuit-breaker')) return 'error';
    if (channel.includes('requires-human')) return 'warning';
    if (channel.includes('pipeline:')) return 'pipeline';
    if (channel.includes('agent:')) return 'agent';
    return 'pipeline';
}

function formatEventMessage(channel, data) {
    const formatters = {
        'pipeline:created': () => `🆕 Pipeline ${data.pipelineId} created for "${data.issueTitle}"`,
        'pipeline:stage': () => {
            const icons = { triage: '🔍', environment: '🐳', debugging: '🐛', patch: '🔧', delivery: '🚀' };
            const icon = icons[data.stage] || '▶';
            return `${icon} ${data.stage} → ${data.status}`;
        },
        'pipeline:complete': () => `✅ Pipeline complete! PR #${data.pullRequest?.number} ready for review`,
        'pipeline:failed': () => `❌ Pipeline failed at ${data.stage}: ${data.error}`,
        'pipeline:requires-human': () => `⚠️ Human intervention required: ${data.reason}`,
        'agent:circuit-breaker': () => `⚡ Circuit breaker tripped: ${data.agentName}`,
        'agent:log': () => `[${data.agent}] ${data.message}`,
    };

    const formatter = formatters[channel];
    if (formatter) return formatter();

    // Agent lifecycle events
    if (channel.includes(':start')) return `▶ ${data.agentName} started task ${data.taskId}`;
    if (channel.includes(':complete')) return `✓ ${data.agentName} completed (${data.duration}ms)`;
    if (channel.includes(':failed')) return `✕ ${data.agentName} failed: ${data.error}`;

    return `${channel}: ${JSON.stringify(data).slice(0, 100)}`;
}

// ========================================
// MODAL
// ========================================

function openModal() {
    document.getElementById('issueModal').classList.add('active');
}

function closeModal() {
    document.getElementById('issueModal').classList.remove('active');
}

// Close modal on overlay click
document.getElementById('issueModal').addEventListener('click', (e) => {
    if (e.target === e.currentTarget) closeModal();
});

// Close modal on Escape key
document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeModal();
});

// ========================================
// TOASTS
// ========================================

function showToast(type, message) {
    const container = document.getElementById('toastContainer');
    const icons = { success: '✅', error: '❌', info: 'ℹ️' };

    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    toast.innerHTML = `
    <div class="toast-icon">${icons[type] || 'ℹ️'}</div>
    <div class="toast-message">${escapeHtml(message)}</div>
  `;

    container.appendChild(toast);

    setTimeout(() => {
        toast.classList.add('removing');
        setTimeout(() => toast.remove(), 300);
    }, 5000);
}

// ========================================
// UTILITIES
// ========================================

function animateCounter(elementId, target) {
    const el = document.getElementById(elementId);
    if (!el) return;

    const current = parseInt(el.textContent) || 0;
    if (current === target) return;

    const duration = 600;
    const startTime = performance.now();

    function update(currentTime) {
        const elapsed = currentTime - startTime;
        const progress = Math.min(elapsed / duration, 1);
        const eased = 1 - Math.pow(1 - progress, 3); // ease-out cubic
        const value = Math.round(current + (target - current) * eased);
        el.textContent = value;
        if (progress < 1) requestAnimationFrame(update);
    }

    requestAnimationFrame(update);
}

function formatDuration(ms) {
    if (ms < 1000) return `${ms}ms`;
    if (ms < 60000) return `${(ms / 1000).toFixed(1)}s`;
    if (ms < 3600000) return `${(ms / 60000).toFixed(1)}m`;
    return `${(ms / 3600000).toFixed(1)}h`;
}

function formatStatus(status) {
    const labels = {
        queued: 'Queued',
        running: 'Running',
        complete: 'Complete',
        failed: 'Failed',
        requires_human: 'Needs Human',
    };
    return labels[status] || status;
}

function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

// ========================================
// INITIALIZATION
// ========================================

document.addEventListener('DOMContentLoaded', () => {
    connectWebSocket();

    // Periodic refresh for metrics
    setInterval(() => {
        if (state.connected) {
            refreshDashboard();
        }
    }, 10000);

    // Refresh cache/DLP stats less frequently
    setInterval(() => {
        if (state.connected) {
            refreshCacheStats();
            refreshDLPStats();
        }
    }, 15000);
});
