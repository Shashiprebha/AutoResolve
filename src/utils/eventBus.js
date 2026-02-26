/**
 * EventBus — In-memory message broker for inter-agent communication.
 * In production, replace with Google Cloud Pub/Sub or Apache Kafka.
 */
const { EventEmitter } = require('events');

class EventBus extends EventEmitter {
  constructor() {
    super();
    this.setMaxListeners(50);
    this.messageLog = [];
    this.subscriptions = new Map();
  }

  /**
   * Publish an event with a payload to a named channel.
   * @param {string} channel - The channel/topic name
   * @param {object} payload - The message payload
   */
  publish(channel, payload) {
    const message = {
      id: `msg_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
      channel,
      payload,
      timestamp: new Date().toISOString(),
    };
    this.messageLog.push(message);

    // Keep only last 1000 messages in memory
    if (this.messageLog.length > 1000) {
      this.messageLog = this.messageLog.slice(-1000);
    }

    this.emit(channel, message);
    this.emit('*', message); // Wildcard listener for monitoring
    return message;
  }

  /**
   * Subscribe to a channel with a handler.
   * @param {string} channel
   * @param {Function} handler
   * @returns {string} Subscription ID
   */
  subscribe(channel, handler) {
    const subId = `sub_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    this.on(channel, handler);
    this.subscriptions.set(subId, { channel, handler });
    return subId;
  }

  /**
   * Unsubscribe by subscription ID.
   * @param {string} subId
   */
  unsubscribe(subId) {
    const sub = this.subscriptions.get(subId);
    if (sub) {
      this.off(sub.channel, sub.handler);
      this.subscriptions.delete(subId);
    }
  }

  /**
   * Get recent messages, optionally filtered by channel.
   * @param {string} [channel] - Optional channel filter
   * @param {number} [limit=50] - Max number of messages
   */
  getRecentMessages(channel, limit = 50) {
    let messages = this.messageLog;
    if (channel) {
      messages = messages.filter(m => m.channel === channel);
    }
    return messages.slice(-limit);
  }
}

// Singleton instance
const eventBus = new EventBus();
module.exports = eventBus;
