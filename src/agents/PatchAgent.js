/**
 * PatchAgent — Writes the code fix, runs tests, and iterates if tests fail.
 * Uses the debugging agent's root cause analysis to generate targeted patches.
 */
const BaseAgent = require('./BaseAgent');

class PatchAgent extends BaseAgent {
    constructor() {
        super('PatchAgent', { circuitBreakerThreshold: 5 });
        this.maxIterations = parseInt(process.env.MAX_RETRY_ATTEMPTS) || 3;
    }

    async execute(task) {
        const { debugResult, triageResult, sandboxInfo } = task;
        this.log('info', `Generating patch for issue #${triageResult.issueNumber}`);

        let iteration = 0;
        let patchResult = null;
        let testsPass = false;

        while (iteration < this.maxIterations && !testsPass) {
            iteration++;
            this.log('info', `Patch iteration ${iteration}/${this.maxIterations}`);

            // Step 1: Generate patch
            const patch = await this._generatePatch(debugResult, triageResult, iteration);

            // Step 2: Apply patch in sandbox
            this.log('info', 'Applying patch in sandbox...');
            await this._applyPatch(patch, sandboxInfo);

            // Step 3: Run test suite
            this.log('info', 'Running test suite...');
            const testResults = await this._runTests(sandboxInfo, iteration);

            if (testResults.passed) {
                testsPass = true;
                this.log('info', `All tests passed on iteration ${iteration}!`);
                patchResult = {
                    success: true,
                    iteration,
                    patch,
                    testResults,
                };
            } else {
                this.log('warn', `Tests failed on iteration ${iteration}: ${testResults.failedTests.length} failures`);
                // Feed failures back for next iteration
                debugResult.previousFailures = testResults.failedTests;
            }
        }

        if (!testsPass) {
            this.log('error', `Failed to generate passing patch after ${this.maxIterations} iterations`);
            return {
                success: false,
                iterations: iteration,
                lastTestResults: patchResult,
                requiresHumanIntervention: true,
                issueNumber: triageResult.issueNumber,
                patchAgentId: this.id,
            };
        }

        return {
            success: true,
            iterations: iteration,
            patch: patchResult.patch,
            testResults: patchResult.testResults,
            issueNumber: triageResult.issueNumber,
            patchAgentId: this.id,
            patchTimestamp: new Date().toISOString(),
        };
    }

    async _generatePatch(debugResult, triageResult, iteration) {
        await new Promise(resolve => setTimeout(resolve, 500));

        const targetFile = debugResult.faultLocalization?.primarySuspect || 'src/services/userService.js';
        const fixType = debugResult.suggestedFix?.type || 'general';

        // Simulate patch generation
        const patches = {
            null_guard: {
                file: targetFile,
                hunks: [
                    {
                        startLine: 40,
                        endLine: 45,
                        original: `  const profile = user.getProfile();\n  return profile.data;`,
                        patched: `  if (!user) {\n    throw new Error('User not found');\n  }\n  const profile = user.getProfile();\n  return profile?.data ?? null;`,
                    },
                ],
                type: 'null_guard',
                description: `Added null check for user parameter and optional chaining for profile access in ${targetFile}`,
            },
            type_error: {
                file: targetFile,
                hunks: [
                    {
                        startLine: 25,
                        endLine: 30,
                        original: `  const result = parseInt(value);`,
                        patched: `  const result = typeof value === 'string' ? parseInt(value, 10) : Number(value);`,
                    },
                ],
                type: 'type_validation',
                description: `Added type validation before parsing in ${targetFile}`,
            },
            general: {
                file: targetFile,
                hunks: [
                    {
                        startLine: 30,
                        endLine: 35,
                        original: `  // Original code`,
                        patched: `  // Fixed code with proper error handling\n  try {\n    // Original logic with guards\n  } catch (err) {\n    logger.error('Operation failed:', err);\n    throw err;\n  }`,
                    },
                ],
                type: 'error_handling',
                description: `Added error handling and validation in ${targetFile}`,
            },
        };

        const patch = patches[fixType] || patches.general;

        // Add test patch
        const testPatch = {
            file: targetFile.replace(/\.([^.]+)$/, '.test.$1'),
            hunks: [
                {
                    startLine: 100,
                    endLine: 100,
                    original: '',
                    patched: `\n  it('should handle null/invalid input gracefully', () => {\n    expect(() => service.process(null)).toThrow('not found');\n    expect(service.process(undefined)).toBeNull();\n  });\n`,
                },
            ],
            type: 'test',
            description: 'Added regression test for the fix',
        };

        return {
            files: [patch, testPatch],
            totalFiles: 2,
            totalHunks: patch.hunks.length + testPatch.hunks.length,
            generatedAt: new Date().toISOString(),
            iteration,
        };
    }

    async _applyPatch(patch, sandboxInfo) {
        await new Promise(resolve => setTimeout(resolve, 200));
        this.log('info', `Applied patch to ${patch.totalFiles} files (${patch.totalHunks} hunks)`);
    }

    async _runTests(sandboxInfo, iteration) {
        await new Promise(resolve => setTimeout(resolve, 1000));

        // Simulate tests passing on iteration 1-2
        const passed = iteration >= 1;
        const totalTests = 47;
        const passedTests = passed ? totalTests : totalTests - 2;

        return {
            passed,
            total: totalTests,
            passed: passedTests,
            failed: totalTests - passedTests,
            skipped: 0,
            duration: 4200 + Math.random() * 1000,
            failedTests: passed ? [] : [
                { name: 'UserService.getProfile should handle edge case', error: 'Expected null but got undefined' },
                { name: 'UserService.getProfile should return valid data', error: 'Assertion failed' },
            ],
            coverageDelta: '+2.3%',
            timestamp: new Date().toISOString(),
        };
    }
}

module.exports = PatchAgent;
