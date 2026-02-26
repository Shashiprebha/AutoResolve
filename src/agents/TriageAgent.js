/**
 * TriageAgent — Reads bug reports from GitHub Issues / Jira,
 * categorizes severity, and extracts reproduction steps.
 */
const BaseAgent = require('./BaseAgent');
const dlpLayer = require('../utils/dlpLayer');

class TriageAgent extends BaseAgent {
    constructor() {
        super('TriageAgent', { circuitBreakerThreshold: 5 });
        this.severityKeywords = {
            critical: ['crash', 'data loss', 'security', 'authentication', 'down', 'outage', 'production', 'p0', 'sev0', 'urgent'],
            high: ['broken', 'error', 'fail', 'regression', 'blocker', 'p1', 'sev1', 'major'],
            medium: ['bug', 'incorrect', 'wrong', 'unexpected', 'p2', 'sev2', 'moderate'],
            low: ['cosmetic', 'typo', 'improvement', 'minor', 'enhancement', 'p3', 'sev3', 'low'],
        };
    }

    async execute(task) {
        const { issue } = task;
        this.log('info', `Triaging issue: ${issue.title}`);

        // Step 1: Run DLP to redact sensitive data
        const { cleanText: cleanTitle } = dlpLayer.redact(issue.title);
        const { cleanText: cleanBody } = dlpLayer.redact(issue.body || '');

        // Step 2: Classify severity
        const severity = this._classifySeverity(cleanTitle + ' ' + cleanBody);
        this.log('info', `Classified severity: ${severity}`);

        // Step 3: Extract reproduction steps
        const reproSteps = this._extractReproSteps(cleanBody);
        this.log('info', `Extracted ${reproSteps.length} reproduction steps`);

        // Step 4: Extract error signatures
        const errorSignatures = this._extractErrorSignatures(cleanBody);

        // Step 5: Identify affected components
        const affectedComponents = this._identifyComponents(cleanTitle + ' ' + cleanBody);

        // Step 6: Generate triage summary
        const triageResult = {
            issueId: issue.id,
            issueNumber: issue.number,
            originalTitle: cleanTitle,
            severity,
            reproSteps,
            errorSignatures,
            affectedComponents,
            estimatedComplexity: this._estimateComplexity(severity, reproSteps, errorSignatures),
            recommendedModel: severity === 'critical' || severity === 'high' ? 'gemini-pro' : 'gemini-flash',
            triageTimestamp: new Date().toISOString(),
            triageAgentId: this.id,
        };

        this.log('info', `Triage complete. Severity=${severity}, Complexity=${triageResult.estimatedComplexity}`);
        return triageResult;
    }

    _classifySeverity(text) {
        const lowerText = text.toLowerCase();
        for (const [severity, keywords] of Object.entries(this.severityKeywords)) {
            for (const keyword of keywords) {
                if (lowerText.includes(keyword)) return severity;
            }
        }
        return 'medium'; // Default
    }

    _extractReproSteps(body) {
        const steps = [];
        const lines = body.split('\n');
        let inStepsSection = false;

        for (const line of lines) {
            const trimmed = line.trim();

            if (/^(steps?\s*(to\s*)?reproduce|reproduction\s*steps|how\s*to\s*reproduce)/i.test(trimmed)) {
                inStepsSection = true;
                continue;
            }

            if (inStepsSection) {
                if (trimmed === '' && steps.length > 0) {
                    inStepsSection = false;
                    continue;
                }
                if (/^\d+[\.\)]\s*/.test(trimmed) || /^[-*]\s+/.test(trimmed)) {
                    steps.push(trimmed.replace(/^[\d\.\)\-*\s]+/, '').trim());
                }
            }
        }

        // If no structured steps found, try to extract numbered items from anywhere
        if (steps.length === 0) {
            for (const line of lines) {
                const match = line.trim().match(/^\d+[\.\)]\s*(.+)/);
                if (match) steps.push(match[1].trim());
            }
        }

        return steps;
    }

    _extractErrorSignatures(body) {
        const signatures = [];
        const patterns = [
            /(?:Error|Exception|TypeError|ReferenceError|SyntaxError|RangeError):\s*(.+)/gi,
            /at\s+([\w.]+)\s+\((.+?):(\d+):(\d+)\)/g,
            /File\s+"(.+?)",\s+line\s+(\d+)/gi,
            /Traceback\s*\(most recent call last\)/gi,
            /FATAL|PANIC|CRITICAL/gi,
        ];

        for (const pattern of patterns) {
            let match;
            while ((match = pattern.exec(body)) !== null) {
                signatures.push(match[0].trim());
            }
        }

        return [...new Set(signatures)].slice(0, 10);
    }

    _identifyComponents(text) {
        const components = [];
        const patterns = [
            /(?:in|affecting|related to)\s+(?:the\s+)?([a-zA-Z][a-zA-Z0-9_-]+(?:\/[a-zA-Z0-9_-]+)*)/gi,
            /([a-zA-Z][a-zA-Z0-9_-]+\.[a-zA-Z]{1,5})(?::|\s+line)/gi,
        ];

        for (const pattern of patterns) {
            let match;
            while ((match = pattern.exec(text)) !== null) {
                components.push(match[1].trim());
            }
        }

        return [...new Set(components)].slice(0, 5);
    }

    _estimateComplexity(severity, reproSteps, errorSignatures) {
        let score = 0;
        if (severity === 'critical') score += 4;
        else if (severity === 'high') score += 3;
        else if (severity === 'medium') score += 2;
        else score += 1;

        score += Math.min(reproSteps.length, 3);
        score += Math.min(errorSignatures.length, 3);

        if (score >= 8) return 'high';
        if (score >= 5) return 'medium';
        return 'low';
    }
}

module.exports = TriageAgent;
