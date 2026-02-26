/**
 * EnvironmentAgent — Provisions ephemeral sandbox environments
 * for bug reproduction. Uses Docker or microVM isolation.
 */
const BaseAgent = require('./BaseAgent');
const { v4: uuidv4 } = require('uuid');

class EnvironmentAgent extends BaseAgent {
    constructor() {
        super('EnvironmentAgent', { circuitBreakerThreshold: 3 });
        this.activeSandboxes = new Map();
        this.sandboxTimeout = parseInt(process.env.SANDBOX_TIMEOUT_MS) || 300000; // 5 min
    }

    async execute(task) {
        const { triageResult, repository } = task;
        this.log('info', `Provisioning sandbox for issue #${triageResult.issueNumber}`);

        const sandboxId = `sandbox-${uuidv4().slice(0, 8)}`;
        const sandbox = {
            id: sandboxId,
            issueId: triageResult.issueId,
            issueNumber: triageResult.issueNumber,
            status: 'provisioning',
            createdAt: new Date().toISOString(),
            expiresAt: new Date(Date.now() + this.sandboxTimeout).toISOString(),
            config: {
                baseImage: this._selectBaseImage(repository),
                networkPolicy: 'restricted', // Strict egress restrictions
                resourceLimits: {
                    cpuShares: 512,
                    memoryMB: 1024,
                    diskMB: 2048,
                    maxProcesses: 64,
                },
                securityOptions: {
                    readOnlyRootfs: false,
                    noNewPrivileges: true,
                    seccompProfile: 'default',
                    capDrop: ['ALL'],
                    capAdd: ['NET_BIND_SERVICE'],
                },
            },
            logs: [],
        };

        // Simulate sandbox provisioning (in production: Docker/Firecracker API calls)
        await this._simulateProvisioning(sandbox);

        // Clone repository into sandbox
        sandbox.status = 'cloning';
        this.log('info', `Cloning repository into ${sandboxId}`);
        await this._simulateClone(sandbox, repository);

        // Install dependencies
        sandbox.status = 'installing';
        this.log('info', `Installing dependencies in ${sandboxId}`);
        await this._simulateInstall(sandbox);

        // Mark as ready
        sandbox.status = 'ready';
        this.activeSandboxes.set(sandboxId, sandbox);

        // Schedule auto-cleanup
        setTimeout(() => {
            this._destroySandbox(sandboxId);
        }, this.sandboxTimeout);

        this.log('info', `Sandbox ${sandboxId} is READY`);

        return {
            sandboxId,
            status: 'ready',
            connectionUri: `ws://localhost:${3100 + this.activeSandboxes.size}/terminal`,
            config: sandbox.config,
            expiresAt: sandbox.expiresAt,
        };
    }

    async _simulateProvisioning(sandbox) {
        sandbox.logs.push({ step: 'provision', message: 'Pulling base image...', timestamp: new Date().toISOString() });
        await new Promise(resolve => setTimeout(resolve, 300));
        sandbox.logs.push({ step: 'provision', message: 'Creating container with security constraints...', timestamp: new Date().toISOString() });
        await new Promise(resolve => setTimeout(resolve, 200));
        sandbox.logs.push({ step: 'provision', message: 'Applying network policy: restricted egress', timestamp: new Date().toISOString() });
        await new Promise(resolve => setTimeout(resolve, 100));
    }

    async _simulateClone(sandbox, repository) {
        sandbox.logs.push({ step: 'clone', message: `Cloning ${repository?.url || 'repository'}...`, timestamp: new Date().toISOString() });
        await new Promise(resolve => setTimeout(resolve, 500));
        sandbox.logs.push({ step: 'clone', message: 'Checking out target branch...', timestamp: new Date().toISOString() });
        await new Promise(resolve => setTimeout(resolve, 200));
    }

    async _simulateInstall(sandbox) {
        sandbox.logs.push({ step: 'install', message: 'Detecting package manager...', timestamp: new Date().toISOString() });
        await new Promise(resolve => setTimeout(resolve, 100));
        sandbox.logs.push({ step: 'install', message: 'Installing dependencies (npm install)...', timestamp: new Date().toISOString() });
        await new Promise(resolve => setTimeout(resolve, 800));
        sandbox.logs.push({ step: 'install', message: 'Dependencies installed successfully.', timestamp: new Date().toISOString() });
        await new Promise(resolve => setTimeout(resolve, 100));
    }

    _selectBaseImage(repository) {
        const lang = repository?.language?.toLowerCase() || 'node';
        const images = {
            node: 'node:20-slim',
            javascript: 'node:20-slim',
            typescript: 'node:20-slim',
            python: 'python:3.11-slim',
            go: 'golang:1.21-alpine',
            java: 'eclipse-temurin:21-jdk-alpine',
            rust: 'rust:1.73-slim',
            ruby: 'ruby:3.2-slim',
        };
        return images[lang] || 'ubuntu:22.04';
    }

    _destroySandbox(sandboxId) {
        const sandbox = this.activeSandboxes.get(sandboxId);
        if (sandbox) {
            sandbox.status = 'destroyed';
            this.activeSandboxes.delete(sandboxId);
            this.log('info', `Sandbox ${sandboxId} destroyed (TTL expired)`);
        }
    }

    getActiveSandboxes() {
        return Array.from(this.activeSandboxes.values()).map(s => ({
            id: s.id,
            issueNumber: s.issueNumber,
            status: s.status,
            createdAt: s.createdAt,
            expiresAt: s.expiresAt,
        }));
    }
}

module.exports = EnvironmentAgent;
