/**
 * DLP (Data Loss Prevention) Layer — Redacts PII and secrets before LLM processing.
 * Scans text for common patterns: emails, phone numbers, API keys, SSNs, credit cards, etc.
 */
class DLPLayer {
    constructor() {
        this.patterns = [
            { name: 'email', regex: /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g, replacement: '[REDACTED_EMAIL]' },
            { name: 'phone', regex: /(\+?1?\s?)?(\(?\d{3}\)?[\s.-]?)?\d{3}[\s.-]?\d{4}/g, replacement: '[REDACTED_PHONE]' },
            { name: 'ssn', regex: /\b\d{3}-?\d{2}-?\d{4}\b/g, replacement: '[REDACTED_SSN]' },
            { name: 'credit_card', regex: /\b\d{4}[-\s]?\d{4}[-\s]?\d{4}[-\s]?\d{4}\b/g, replacement: '[REDACTED_CC]' },
            { name: 'api_key', regex: /(?:api[_-]?key|apikey|secret|token|password|passwd|pwd)\s*[:=]\s*['"]?([a-zA-Z0-9_\-./+=]{16,})['"]?/gi, replacement: '[REDACTED_SECRET]' },
            { name: 'aws_key', regex: /AKIA[0-9A-Z]{16}/g, replacement: '[REDACTED_AWS_KEY]' },
            { name: 'jwt', regex: /eyJ[a-zA-Z0-9_-]+\.eyJ[a-zA-Z0-9_-]+\.[a-zA-Z0-9_-]+/g, replacement: '[REDACTED_JWT]' },
            { name: 'ip_address', regex: /\b(?:\d{1,3}\.){3}\d{1,3}\b/g, replacement: '[REDACTED_IP]' },
            { name: 'private_key', regex: /-----BEGIN (RSA |EC |DSA )?PRIVATE KEY-----[\s\S]*?-----END (RSA |EC |DSA )?PRIVATE KEY-----/g, replacement: '[REDACTED_PRIVATE_KEY]' },
            { name: 'connection_string', regex: /(?:mongodb|postgres|mysql|redis):\/\/[^\s'"]+/gi, replacement: '[REDACTED_CONNECTION_STRING]' },
        ];

        this.redactionLog = [];
    }

    /**
     * Scan and redact sensitive data from text.
     * @param {string} text - Input text to scan
     * @returns {{ cleanText: string, redactions: Array }} 
     */
    redact(text) {
        let cleanText = text;
        const redactions = [];

        for (const pattern of this.patterns) {
            const matches = cleanText.match(pattern.regex);
            if (matches) {
                redactions.push({
                    type: pattern.name,
                    count: matches.length,
                    timestamp: new Date().toISOString(),
                });
                cleanText = cleanText.replace(pattern.regex, pattern.replacement);
            }
        }

        if (redactions.length > 0) {
            this.redactionLog.push({
                timestamp: new Date().toISOString(),
                redactions,
                totalRedactions: redactions.reduce((sum, r) => sum + r.count, 0),
            });
        }

        // Keep only last 500 entries
        if (this.redactionLog.length > 500) {
            this.redactionLog = this.redactionLog.slice(-500);
        }

        return { cleanText, redactions };
    }

    /**
     * Check if text contains sensitive data without redacting.
     */
    scan(text) {
        const findings = [];
        for (const pattern of this.patterns) {
            const matches = text.match(pattern.regex);
            if (matches) {
                findings.push({ type: pattern.name, count: matches.length });
            }
        }
        return { hasSensitiveData: findings.length > 0, findings };
    }

    getStats() {
        return {
            totalScans: this.redactionLog.length,
            totalRedactions: this.redactionLog.reduce((sum, entry) => sum + entry.totalRedactions, 0),
            recentRedactions: this.redactionLog.slice(-10),
        };
    }
}

module.exports = new DLPLayer();
