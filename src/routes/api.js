/**
 * API Routes — REST endpoints for the AutoResolve dashboard.
 */
const express = require('express');
const router = express.Router();

module.exports = function (orchestrator) {
    // Health check
    router.get('/health', (req, res) => {
        res.json({ status: 'healthy', uptime: process.uptime(), timestamp: new Date().toISOString() });
    });

    // Dashboard data (all-in-one)
    router.get('/dashboard', (req, res) => {
        res.json(orchestrator.getDashboardData());
    });

    // Metrics
    router.get('/metrics', (req, res) => {
        res.json(orchestrator.getMetrics());
    });

    // Submit new issue
    router.post('/issues', async (req, res) => {
        try {
            const { issue, repository } = req.body;
            if (!issue || !issue.title) {
                return res.status(400).json({ error: 'Issue title is required' });
            }

            const pipelineId = await orchestrator.submitIssue(issue, repository);
            res.status(201).json({ pipelineId, status: 'queued', message: 'Pipeline started' });
        } catch (error) {
            res.status(500).json({ error: error.message });
        }
    });

    // Get all pipelines
    router.get('/pipelines', (req, res) => {
        res.json(orchestrator.getAllPipelines());
    });

    // Get specific pipeline
    router.get('/pipelines/:id', (req, res) => {
        const pipeline = orchestrator.getPipelineStatus(req.params.id);
        if (!pipeline) return res.status(404).json({ error: 'Pipeline not found' });
        res.json(pipeline);
    });

    // Get all agent statuses
    router.get('/agents', (req, res) => {
        res.json(orchestrator.getAgentStatuses());
    });

    // Get event log
    router.get('/events', (req, res) => {
        const eventBus = require('../utils/eventBus');
        const channel = req.query.channel || null;
        const limit = parseInt(req.query.limit) || 50;
        res.json(eventBus.getRecentMessages(channel, limit));
    });

    // DLP stats
    router.get('/security/dlp', (req, res) => {
        const dlpLayer = require('../utils/dlpLayer');
        res.json(dlpLayer.getStats());
    });

    // Semantic cache stats
    router.get('/cache/stats', (req, res) => {
        const semanticCache = require('../utils/semanticCache');
        res.json(semanticCache.getStats());
    });

    // Demo: submit a sample issue
    router.post('/demo/submit', async (req, res) => {
        const sampleIssues = [
            {
                id: `issue-${Date.now()}`,
                number: Math.floor(Math.random() * 500) + 1,
                title: 'NullPointerException in UserService.getProfile when user is deleted',
                body: `## Bug Report\n\nWhen a user is deleted from the database but their session is still active, calling the profile endpoint throws a NullPointerException.\n\n## Steps to Reproduce\n1. Create a new user account\n2. Login and get a valid session token\n3. Delete the user from the admin panel\n4. Try to access /api/profile with the old session token\n\n## Expected Behavior\nShould return a 404 with "User not found" message.\n\n## Actual Behavior\n\`\`\`\nError: NullPointerException at UserService.getProfile(UserService.java:42)\n  at ProfileController.handle(ProfileController.java:28)\n  at Router.dispatch(Router.java:115)\n\`\`\`\n\n## Environment\n- Production\n- Version 2.4.1`,
                source: 'github',
                labels: ['bug', 'production'],
                createdAt: new Date().toISOString(),
            },
            {
                id: `issue-${Date.now() + 1}`,
                number: Math.floor(Math.random() * 500) + 1,
                title: 'Login page timeout error on slow networks',
                body: `## Description\n\nUsers on slower connections are experiencing timeout errors when trying to log in. The authentication request fails if it takes more than 5 seconds.\n\n## Steps to Reproduce\n1. Simulate a slow network (3G)\n2. Navigate to the login page\n3. Enter valid credentials\n4. Click "Sign In"\n\n## Expected\nLogin succeeds with a loading indicator\n\n## Actual\nTimeout error after 5 seconds, no retry mechanism`,
                source: 'jira',
                labels: ['bug', 'ux'],
                createdAt: new Date().toISOString(),
            },
            {
                id: `issue-${Date.now() + 2}`,
                number: Math.floor(Math.random() * 500) + 1,
                title: 'CSS typo causing broken layout on dashboard cards',
                body: `## Bug\n\nThere's a typo in the dashboard CSS that causes card components to overflow their containers.\n\nFile: src/components/Card.css\nLine 45: \`widht: 100%\` should be \`width: 100%\`\n\nSteps to Reproduce:\n1. Open the dashboard\n2. Observe the card layout on screens narrower than 768px`,
                source: 'github',
                labels: ['bug', 'cosmetic'],
                createdAt: new Date().toISOString(),
            },
        ];

        const issue = sampleIssues[Math.floor(Math.random() * sampleIssues.length)];
        const repository = {
            url: 'https://github.com/example-org/my-app',
            language: 'javascript',
            defaultBranch: 'main',
        };

        try {
            const pipelineId = await orchestrator.submitIssue(issue, repository);
            res.status(201).json({
                pipelineId,
                issue: { id: issue.id, title: issue.title, number: issue.number },
                message: 'Demo pipeline started',
            });
        } catch (error) {
            res.status(500).json({ error: error.message });
        }
    });

    return router;
};
