/**
 * PipelineOrchestrator — Orchestrates the full agent swarm pipeline:
 * Triage → Environment → Debug → Patch → Delivery
 * 
 * Manages pipeline lifecycle, cost routing, and agent coordination.
 */
const { v4: uuidv4 } = require('uuid');
const eventBus = require('../utils/eventBus');
const TriageAgent = require('../agents/TriageAgent');
const EnvironmentAgent = require('../agents/EnvironmentAgent');
const DebuggingAgent = require('../agents/DebuggingAgent');
const PatchAgent = require('../agents/PatchAgent');
const DeliveryAgent = require('../agents/DeliveryAgent');

class PipelineOrchestrator {
    constructor() {
        // Instantiate agents
        this.agents = {
            triage: new TriageAgent(),
            environment: new EnvironmentAgent(),
            debugging: new DebuggingAgent(),
            patch: new PatchAgent(),
            delivery: new DeliveryAgent(),
        };

        // Pipeline tracking
        this.activePipelines = new Map();
        this.completedPipelines = [];
        this.metrics = {
            totalPipelines: 0,
            successfulPipelines: 0,
            failedPipelines: 0,
            averageDuration: 0,
            totalDuration: 0,
            mttr: 0, // Mean Time To Resolution
            mergeRate: 0,
            costSavings: 0,
        };

        // Listen for events
        this._setupEventListeners();
    }

    /**
     * Submit a new issue to the pipeline.
     * @param {object} issue - The bug report/issue
     * @param {object} repository - Repository context
     * @returns {string} Pipeline ID
     */
    async submitIssue(issue, repository = {}) {
        const pipelineId = `pipeline-${uuidv4().slice(0, 8)}`;
        const pipeline = {
            id: pipelineId,
            issue,
            repository,
            status: 'queued',
            currentStage: null,
            stages: {
                triage: { status: 'pending', result: null, startTime: null, endTime: null },
                environment: { status: 'pending', result: null, startTime: null, endTime: null },
                debugging: { status: 'pending', result: null, startTime: null, endTime: null },
                patch: { status: 'pending', result: null, startTime: null, endTime: null },
                delivery: { status: 'pending', result: null, startTime: null, endTime: null },
            },
            startTime: Date.now(),
            endTime: null,
            error: null,
        };

        this.activePipelines.set(pipelineId, pipeline);
        this.metrics.totalPipelines++;

        eventBus.publish('pipeline:created', {
            pipelineId,
            issueId: issue.id,
            issueTitle: issue.title,
            timestamp: new Date().toISOString(),
        });

        // Run pipeline asynchronously
        this._runPipeline(pipelineId).catch(err => {
            console.error(`Pipeline ${pipelineId} failed:`, err.message);
        });

        return pipelineId;
    }

    async _runPipeline(pipelineId) {
        const pipeline = this.activePipelines.get(pipelineId);
        if (!pipeline) throw new Error(`Pipeline ${pipelineId} not found`);

        try {
            pipeline.status = 'running';

            // === Stage 1: TRIAGE ===
            pipeline.currentStage = 'triage';
            pipeline.stages.triage.status = 'running';
            pipeline.stages.triage.startTime = Date.now();
            eventBus.publish('pipeline:stage', { pipelineId, stage: 'triage', status: 'running' });

            const triageResult = await this.agents.triage.run({
                id: `task-triage-${pipelineId}`,
                issue: pipeline.issue,
            });

            pipeline.stages.triage.result = triageResult;
            pipeline.stages.triage.status = 'complete';
            pipeline.stages.triage.endTime = Date.now();
            eventBus.publish('pipeline:stage', { pipelineId, stage: 'triage', status: 'complete', result: triageResult });

            // === Stage 2: ENVIRONMENT ===
            pipeline.currentStage = 'environment';
            pipeline.stages.environment.status = 'running';
            pipeline.stages.environment.startTime = Date.now();
            eventBus.publish('pipeline:stage', { pipelineId, stage: 'environment', status: 'running' });

            const sandboxInfo = await this.agents.environment.run({
                id: `task-env-${pipelineId}`,
                triageResult,
                repository: pipeline.repository,
            });

            pipeline.stages.environment.result = sandboxInfo;
            pipeline.stages.environment.status = 'complete';
            pipeline.stages.environment.endTime = Date.now();
            eventBus.publish('pipeline:stage', { pipelineId, stage: 'environment', status: 'complete', result: sandboxInfo });

            // === Stage 3: DEBUGGING ===
            pipeline.currentStage = 'debugging';
            pipeline.stages.debugging.status = 'running';
            pipeline.stages.debugging.startTime = Date.now();
            eventBus.publish('pipeline:stage', { pipelineId, stage: 'debugging', status: 'running' });

            const debugResult = await this.agents.debugging.run({
                id: `task-debug-${pipelineId}`,
                triageResult,
                sandboxInfo,
            });

            pipeline.stages.debugging.result = debugResult;
            pipeline.stages.debugging.status = 'complete';
            pipeline.stages.debugging.endTime = Date.now();
            eventBus.publish('pipeline:stage', { pipelineId, stage: 'debugging', status: 'complete', result: debugResult });

            // === Stage 4: PATCH ===
            pipeline.currentStage = 'patch';
            pipeline.stages.patch.status = 'running';
            pipeline.stages.patch.startTime = Date.now();
            eventBus.publish('pipeline:stage', { pipelineId, stage: 'patch', status: 'running' });

            const patchResult = await this.agents.patch.run({
                id: `task-patch-${pipelineId}`,
                triageResult,
                debugResult,
                sandboxInfo,
            });

            pipeline.stages.patch.result = patchResult;
            pipeline.stages.patch.status = 'complete';
            pipeline.stages.patch.endTime = Date.now();
            eventBus.publish('pipeline:stage', { pipelineId, stage: 'patch', status: 'complete', result: patchResult });

            if (!patchResult.success) {
                pipeline.status = 'requires_human';
                pipeline.endTime = Date.now();
                this.metrics.failedPipelines++;
                eventBus.publish('pipeline:requires-human', { pipelineId, reason: 'Patch agent could not produce passing tests' });
                this._archivePipeline(pipelineId);
                return;
            }

            // === Stage 5: DELIVERY ===
            pipeline.currentStage = 'delivery';
            pipeline.stages.delivery.status = 'running';
            pipeline.stages.delivery.startTime = Date.now();
            eventBus.publish('pipeline:stage', { pipelineId, stage: 'delivery', status: 'running' });

            const deliveryResult = await this.agents.delivery.run({
                id: `task-delivery-${pipelineId}`,
                triageResult,
                debugResult,
                patchResult,
            });

            pipeline.stages.delivery.result = deliveryResult;
            pipeline.stages.delivery.status = 'complete';
            pipeline.stages.delivery.endTime = Date.now();
            eventBus.publish('pipeline:stage', { pipelineId, stage: 'delivery', status: 'complete', result: deliveryResult });

            // === Pipeline Complete ===
            pipeline.status = 'complete';
            pipeline.endTime = Date.now();
            this.metrics.successfulPipelines++;

            const duration = pipeline.endTime - pipeline.startTime;
            this.metrics.totalDuration += duration;
            this.metrics.averageDuration = this.metrics.totalDuration / this.metrics.successfulPipelines;
            this.metrics.mttr = this.metrics.averageDuration;
            this.metrics.mergeRate = ((this.metrics.successfulPipelines / this.metrics.totalPipelines) * 100).toFixed(1);

            eventBus.publish('pipeline:complete', {
                pipelineId,
                duration,
                pullRequest: deliveryResult.pullRequest,
                timestamp: new Date().toISOString(),
            });

            this._archivePipeline(pipelineId);

        } catch (error) {
            pipeline.status = 'failed';
            pipeline.endTime = Date.now();
            pipeline.error = error.message;
            this.metrics.failedPipelines++;

            eventBus.publish('pipeline:failed', {
                pipelineId,
                stage: pipeline.currentStage,
                error: error.message,
                timestamp: new Date().toISOString(),
            });

            this._archivePipeline(pipelineId);
        }
    }

    _archivePipeline(pipelineId) {
        const pipeline = this.activePipelines.get(pipelineId);
        if (pipeline) {
            this.completedPipelines.push(pipeline);
            if (this.completedPipelines.length > 100) {
                this.completedPipelines = this.completedPipelines.slice(-100);
            }
            // Keep in active for a while so dashboard can still fetch it
            setTimeout(() => {
                this.activePipelines.delete(pipelineId);
            }, 30000);
        }
    }

    _setupEventListeners() {
        eventBus.subscribe('agent:circuit-breaker', (msg) => {
            console.warn(`⚠️ Circuit Breaker Alert: ${msg.payload.message}`);
        });
    }

    // === Public API for Dashboard ===

    getPipelineStatus(pipelineId) {
        return this.activePipelines.get(pipelineId) ||
            this.completedPipelines.find(p => p.id === pipelineId) ||
            null;
    }

    getAllPipelines() {
        const active = Array.from(this.activePipelines.values());
        return [...active, ...this.completedPipelines]
            .sort((a, b) => b.startTime - a.startTime)
            .slice(0, 50);
    }

    getAgentStatuses() {
        return Object.entries(this.agents).map(([key, agent]) => ({
            key,
            ...agent.getStatus(),
        }));
    }

    getMetrics() {
        return {
            ...this.metrics,
            activePipelines: this.activePipelines.size,
            completedPipelines: this.completedPipelines.length,
            agents: Object.entries(this.agents).reduce((acc, [key, agent]) => {
                acc[key] = agent.getStatus().metrics;
                return acc;
            }, {}),
        };
    }

    getDashboardData() {
        return {
            metrics: this.getMetrics(),
            pipelines: this.getAllPipelines(),
            agents: this.getAgentStatuses(),
            recentEvents: eventBus.getRecentMessages(null, 30),
        };
    }
}

module.exports = PipelineOrchestrator;
