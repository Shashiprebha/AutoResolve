/**
 * BaseAgent — Abstract base class for all AutoResolve agents.
 * Provides common lifecycle, logging, event bus integration, and circuit breaker support.
 */
const { v4: uuidv4 } = require('uuid');
const eventBus = require('../utils/eventBus');
const CircuitBreaker = require('../utils/circuitBreaker');

class BaseAgent {
    constructor(name, options = {}) {
        this.id = uuidv4();
        this.name = name;
        this.status = 'idle'; // idle, running, success, failed, blocked
        this.currentTask = null;
        this.taskHistory = [];
        this.startTime = null;
        this.endTime = null;
        this.logs = [];
        this.metrics = {
            tasksCompleted: 0,
            tasksFailed: 0,
            averageExecutionTime: 0,
            totalExecutionTime: 0,
        };

        // Circuit breaker for this agent
        this.circuitBreaker = new CircuitBreaker(name, {
            threshold: options.circuitBreakerThreshold || 5,
            resetTimeout: options.circuitBreakerResetTimeout || 60000,
        });

        this.circuitBreaker.onTrip((event) => {
            this.log('error', `Circuit breaker tripped: ${event.message}`);
            eventBus.publish('agent:circuit-breaker', {
                agentId: this.id,
                agentName: this.name,
                ...event,
            });
        });
    }

    /**
     * Run this agent on a task. Wraps in circuit breaker.
     * @param {object} task - Task payload
     * @returns {object} Result
     */
    async run(task) {
        this.currentTask = task;
        this.status = 'running';
        this.startTime = Date.now();
        this.log('info', `Starting task: ${task.id || 'unknown'}`);

        eventBus.publish(`agent:${this.name}:start`, {
            agentId: this.id,
            agentName: this.name,
            taskId: task.id,
            timestamp: new Date().toISOString(),
        });

        try {
            const result = await this.circuitBreaker.execute(() => this.execute(task));
            this.status = 'success';
            this.endTime = Date.now();
            const duration = this.endTime - this.startTime;
            this.metrics.tasksCompleted++;
            this.metrics.totalExecutionTime += duration;
            this.metrics.averageExecutionTime =
                this.metrics.totalExecutionTime / this.metrics.tasksCompleted;

            this.log('info', `Task completed in ${duration}ms`);
            this.taskHistory.push({
                taskId: task.id,
                status: 'success',
                duration,
                timestamp: new Date().toISOString(),
            });

            eventBus.publish(`agent:${this.name}:complete`, {
                agentId: this.id,
                agentName: this.name,
                taskId: task.id,
                result,
                duration,
                timestamp: new Date().toISOString(),
            });

            return result;
        } catch (error) {
            this.status = 'failed';
            this.endTime = Date.now();
            const duration = this.endTime - this.startTime;
            this.metrics.tasksFailed++;

            this.log('error', `Task failed after ${duration}ms: ${error.message}`);
            this.taskHistory.push({
                taskId: task.id,
                status: 'failed',
                duration,
                error: error.message,
                timestamp: new Date().toISOString(),
            });

            eventBus.publish(`agent:${this.name}:failed`, {
                agentId: this.id,
                agentName: this.name,
                taskId: task.id,
                error: error.message,
                duration,
                timestamp: new Date().toISOString(),
            });

            throw error;
        }
    }

    /**
     * Override in subclass. Contains the agent's core logic.
     */
    async execute(task) {
        throw new Error(`Agent ${this.name} must implement execute()`);
    }

    log(level, message) {
        const entry = {
            level,
            message,
            agent: this.name,
            agentId: this.id,
            timestamp: new Date().toISOString(),
        };
        this.logs.push(entry);
        if (this.logs.length > 200) this.logs = this.logs.slice(-200);
        eventBus.publish('agent:log', entry);
    }

    getStatus() {
        return {
            id: this.id,
            name: this.name,
            status: this.status,
            currentTask: this.currentTask?.id || null,
            metrics: this.metrics,
            circuitBreaker: this.circuitBreaker.getStatus(),
            recentLogs: this.logs.slice(-10),
            taskHistory: this.taskHistory.slice(-20),
        };
    }

    reset() {
        this.status = 'idle';
        this.currentTask = null;
        this.circuitBreaker.reset();
    }
}

module.exports = BaseAgent;
