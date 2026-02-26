/**
 * DebuggingAgent — Connects to the sandbox, executes reproduction steps,
 * reads stack traces, and localizes the fault in the codebase.
 */
const BaseAgent = require('./BaseAgent');
const semanticCache = require('../utils/semanticCache');

class DebuggingAgent extends BaseAgent {
    constructor() {
        super('DebuggingAgent', { circuitBreakerThreshold: 5 });
    }

    async execute(task) {
        const { triageResult, sandboxInfo } = task;
        this.log('info', `Debugging issue #${triageResult.issueNumber} in sandbox ${sandboxInfo.sandboxId}`);

        // Step 1: Check semantic cache for similar past bugs
        const cacheKey = `debug:${triageResult.errorSignatures.join('|')}:${triageResult.affectedComponents.join('|')}`;
        const cached = semanticCache.find(cacheKey);
        if (cached) {
            this.log('info', `Cache HIT: Found similar resolved bug (score: ${cached.similarityScore})`);
            return {
                ...cached.response,
                fromCache: true,
                similarityScore: cached.similarityScore,
                debugAgentId: this.id,
            };
        }

        // Step 2: Execute reproduction steps in sandbox
        this.log('info', 'Executing reproduction steps...');
        const reproResults = await this._executeReproSteps(triageResult.reproSteps, sandboxInfo);

        // Step 3: Analyze stack traces
        this.log('info', 'Analyzing stack traces and error output...');
        const stackAnalysis = this._analyzeStackTraces(triageResult.errorSignatures, reproResults);

        // Step 4: Localize fault in codebase
        this.log('info', 'Localizing fault in codebase...');
        const faultLocalization = await this._localizeFault(stackAnalysis, triageResult);

        // Step 5: Generate root cause analysis
        const rootCause = this._generateRootCauseAnalysis(stackAnalysis, faultLocalization);

        const result = {
            issueNumber: triageResult.issueNumber,
            reproduced: reproResults.reproduced,
            reproOutput: reproResults.output,
            stackAnalysis,
            faultLocalization,
            rootCause,
            suggestedFix: this._suggestFix(rootCause, faultLocalization),
            debugAgentId: this.id,
            debugTimestamp: new Date().toISOString(),
        };

        // Cache the result for future similar bugs
        semanticCache.store(cacheKey, result, {
            issueNumber: triageResult.issueNumber,
            severity: triageResult.severity,
        });

        this.log('info', `Debugging complete. Root cause: ${rootCause.summary}`);
        return result;
    }

    async _executeReproSteps(steps, sandboxInfo) {
        const output = [];
        let reproduced = false;

        for (let i = 0; i < steps.length; i++) {
            const step = steps[i];
            this.log('info', `Executing repro step ${i + 1}/${steps.length}: ${step}`);

            // Simulate command execution in sandbox
            await new Promise(resolve => setTimeout(resolve, 200));

            const stepResult = {
                step: i + 1,
                command: step,
                stdout: `[sandbox] Executing: ${step}`,
                stderr: '',
                exitCode: 0,
                duration: Math.floor(Math.random() * 2000) + 500,
            };

            // Simulate error on last step (the reproduction confirmation)
            if (i === steps.length - 1 && steps.length > 0) {
                stepResult.stderr = 'Error: NullPointerException at UserService.getProfile(UserService.java:42)';
                stepResult.exitCode = 1;
                reproduced = true;
            }

            output.push(stepResult);
        }

        if (steps.length === 0) {
            output.push({
                step: 1,
                command: 'npm test',
                stdout: 'Running test suite...',
                stderr: 'FAIL src/services/userService.test.js\n  ● UserService › getProfile › should handle null user gracefully',
                exitCode: 1,
                duration: 3200,
            });
            reproduced = true;
        }

        return { reproduced, output };
    }

    _analyzeStackTraces(errorSignatures, reproResults) {
        const traces = [];

        for (const sig of errorSignatures) {
            traces.push({
                signature: sig,
                type: this._classifyError(sig),
                severity: 'high',
            });
        }

        // Extract additional traces from reproduction output
        for (const result of reproResults.output) {
            if (result.stderr) {
                traces.push({
                    signature: result.stderr.split('\n')[0],
                    type: 'runtime_error',
                    source: `step_${result.step}`,
                });
            }
        }

        return {
            totalTraces: traces.length,
            traces: traces.slice(0, 10),
            primaryError: traces[0]?.signature || 'Unknown error',
        };
    }

    _classifyError(signature) {
        if (/null|undefined|nil/i.test(signature)) return 'null_reference';
        if (/type|cast/i.test(signature)) return 'type_error';
        if (/index|range|bound/i.test(signature)) return 'boundary_error';
        if (/timeout|deadline/i.test(signature)) return 'timeout';
        if (/permission|auth|forbidden/i.test(signature)) return 'auth_error';
        if (/memory|heap|stack overflow/i.test(signature)) return 'resource_error';
        return 'general_error';
    }

    async _localizeFault(stackAnalysis, triageResult) {
        // Simulate fault localization
        await new Promise(resolve => setTimeout(resolve, 300));

        const components = triageResult.affectedComponents.length > 0
            ? triageResult.affectedComponents
            : ['src/services/userService.js'];

        return {
            suspectedFiles: components.map((comp, i) => ({
                file: comp,
                confidence: (0.95 - i * 0.15).toFixed(2),
                suspectedLines: `${30 + i * 10}-${45 + i * 10}`,
            })),
            primarySuspect: components[0],
            confidence: 0.92,
        };
    }

    _generateRootCauseAnalysis(stackAnalysis, faultLocalization) {
        return {
            summary: `Null reference in ${faultLocalization.primarySuspect} - missing null check before property access`,
            category: stackAnalysis.traces[0]?.type || 'general_error',
            details: [
                `The error originates in ${faultLocalization.primarySuspect}`,
                `Stack trace indicates a null reference when accessing object properties`,
                `The function does not validate input parameters before use`,
                `This appears to be a regression from a recent refactor`,
            ],
            confidence: faultLocalization.confidence,
        };
    }

    _suggestFix(rootCause, faultLocalization) {
        return {
            type: 'null_guard',
            description: `Add null/undefined check in ${faultLocalization.primarySuspect} before property access`,
            estimatedLines: 3,
            difficulty: 'low',
            testRequired: true,
        };
    }
}

module.exports = DebuggingAgent;
