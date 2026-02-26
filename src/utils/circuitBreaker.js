/**
 * CircuitBreaker — Prevents runaway agent loops.
 * Trips after N consecutive failures, alerts human engineers.
 */
class CircuitBreaker {
    constructor(name, options = {}) {
        this.name = name;
        this.threshold = options.threshold || 5;
        this.resetTimeout = options.resetTimeout || 60000; // 1 minute
        this.failureCount = 0;
        this.state = 'CLOSED'; // CLOSED, OPEN, HALF_OPEN
        this.lastFailureTime = null;
        this.listeners = [];
    }

    /**
     * Execute an async function through the circuit breaker.
     */
    async execute(fn) {
        if (this.state === 'OPEN') {
            if (Date.now() - this.lastFailureTime > this.resetTimeout) {
                this.state = 'HALF_OPEN';
            } else {
                throw new Error(`Circuit breaker [${this.name}] is OPEN. Execution blocked.`);
            }
        }

        try {
            const result = await fn();
            this.onSuccess();
            return result;
        } catch (error) {
            this.onFailure(error);
            throw error;
        }
    }

    onSuccess() {
        this.failureCount = 0;
        if (this.state === 'HALF_OPEN') {
            this.state = 'CLOSED';
            this._notify('RECOVERY', `Circuit breaker [${this.name}] recovered.`);
        }
    }

    onFailure(error) {
        this.failureCount++;
        this.lastFailureTime = Date.now();

        if (this.failureCount >= this.threshold) {
            this.state = 'OPEN';
            this._notify('TRIP', `Circuit breaker [${this.name}] TRIPPED after ${this.failureCount} failures. Last error: ${error.message}`);
        }
    }

    onTrip(listener) {
        this.listeners.push(listener);
    }

    _notify(event, message) {
        this.listeners.forEach(listener => listener({ event, message, breaker: this.name, timestamp: new Date().toISOString() }));
    }

    getStatus() {
        return {
            name: this.name,
            state: this.state,
            failureCount: this.failureCount,
            threshold: this.threshold,
            lastFailureTime: this.lastFailureTime ? new Date(this.lastFailureTime).toISOString() : null,
        };
    }

    reset() {
        this.failureCount = 0;
        this.state = 'CLOSED';
        this.lastFailureTime = null;
    }
}

module.exports = CircuitBreaker;
