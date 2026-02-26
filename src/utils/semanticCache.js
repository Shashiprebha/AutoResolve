/**
 * SemanticCache — Caches LLM responses with similarity matching.
 * In production, back with Pinecone or Milvus vector DB.
 */
class SemanticCache {
    constructor() {
        this.cache = new Map();
        this.hits = 0;
        this.misses = 0;
        this.ttl = 7 * 24 * 60 * 60 * 1000; // 7 days default TTL
    }

    /**
     * Simple similarity score based on token overlap.
     * Replace with embedding-based cosine similarity in production.
     */
    _similarity(a, b) {
        const tokensA = new Set(a.toLowerCase().split(/\s+/));
        const tokensB = new Set(b.toLowerCase().split(/\s+/));
        const intersection = new Set([...tokensA].filter(x => tokensB.has(x)));
        const union = new Set([...tokensA, ...tokensB]);
        return intersection.size / union.size; // Jaccard index
    }

    /**
     * Find a cached response for a similar query.
     * @param {string} query - The input query
     * @param {number} threshold - Minimum similarity score (0-1)
     * @returns {object|null} Cached response or null
     */
    find(query, threshold = 0.75) {
        let bestMatch = null;
        let bestScore = 0;

        for (const [key, entry] of this.cache) {
            if (Date.now() - entry.timestamp > this.ttl) {
                this.cache.delete(key);
                continue;
            }

            const score = this._similarity(query, key);
            if (score > threshold && score > bestScore) {
                bestScore = score;
                bestMatch = entry;
            }
        }

        if (bestMatch) {
            this.hits++;
            return { ...bestMatch, similarityScore: bestScore };
        }

        this.misses++;
        return null;
    }

    /**
     * Store a query-response pair in the cache.
     */
    store(query, response, metadata = {}) {
        this.cache.set(query, {
            response,
            metadata,
            timestamp: Date.now(),
            accessCount: 0,
        });
    }

    getStats() {
        return {
            size: this.cache.size,
            hits: this.hits,
            misses: this.misses,
            hitRate: this.hits + this.misses > 0
                ? ((this.hits / (this.hits + this.misses)) * 100).toFixed(1) + '%'
                : '0%',
        };
    }

    clear() {
        this.cache.clear();
        this.hits = 0;
        this.misses = 0;
    }
}

module.exports = new SemanticCache();
