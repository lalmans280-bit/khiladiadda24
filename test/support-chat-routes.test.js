const assert = require('node:assert/strict');
const express = require('express');
const jwt = require('jsonwebtoken');
const test = require('node:test');
const { registerSupportChatRoutes } = require('../lib/support-chat-routes');

const jwtSecret = 'support-route-test-secret';
const playerId = '111111111111111111111111';
const adminId = '222222222222222222222222';
const otherPlayerId = '333333333333333333333333';

function makeQuery(resolveValue) {
  const query = {
    sort(sortOrder) {
      query.sortOrder = sortOrder;
      return query;
    },
    select() {
      return query;
    },
    lean() {
      const value = resolveValue();
      if (Array.isArray(value) && query.sortOrder) {
        const [field, direction] = Object.entries(query.sortOrder)[0];
        value.sort((a, b) => direction * (new Date(a[field]) - new Date(b[field])));
      }
      return Promise.resolve(value);
    }
  };
  return query;
}

function createHarness(databaseReady = true) {
  const users = [
    { _id: playerId, username: 'Player One', phone: '9000000001' },
    { _id: adminId, username: 'Admin One', phone: '9000000002', isAdmin: true },
    { _id: otherPlayerId, username: 'Player Two', phone: '9000000003' }
  ];
  const messages = [];
  const emitted = [];
  let nextMessageId = 1;

  function matches(message, filter) {
    return Object.entries(filter).every(([key, value]) => {
      if (key === 'readAt' && value === null) return !message.readAt;
      return String(message[key]) === String(value);
    });
  }

  const SupportMessage = {
    async create(data) {
      const message = {
        ...data,
        _id: `${String(nextMessageId++).padStart(24, '0')}`,
        createdAt: new Date(Date.now() + nextMessageId),
        readAt: null
      };
      messages.push(message);
      return message;
    },
    find(filter) {
      return makeQuery(() => messages.filter(message => matches(message, filter)).map(message => ({ ...message })));
    },
    findOne(filter) {
      return makeQuery(() => messages.find(message => matches(message, filter)) || null);
    },
    findById(id) {
      return makeQuery(() => messages.find(message => String(message._id) === String(id)) || null);
    },
    async updateMany(filter, update) {
      let modifiedCount = 0;
      for (const message of messages) {
        if (matches(message, filter)) {
          Object.assign(message, update.$set);
          modifiedCount += 1;
        }
      }
      return { modifiedCount };
    },
    async aggregate() {
      const byUser = new Map();
      for (const message of [...messages].sort((a, b) => b.createdAt - a.createdAt)) {
        let summary = byUser.get(String(message.userId));
        if (!summary) {
          summary = { _id: message.userId, lastMessage: message, unreadCount: 0 };
          byUser.set(String(message.userId), summary);
        }
        if (message.senderRole === 'player' && !message.readAt) summary.unreadCount += 1;
      }
      return [...byUser.values()];
    },
    async deleteOne() {
      return { deletedCount: 1 };
    },
    async deleteMany() {
      return { deletedCount: messages.length };
    }
  };

  const User = {
    find(filter) {
      const ids = filter._id.$in.map(String);
      return makeQuery(() => users.filter(user => ids.includes(String(user._id))).map(user => ({ ...user })));
    },
    findById(id) {
      return makeQuery(() => users.find(user => String(user._id) === String(id)) || null);
    },
    async exists(filter) {
      return users.some(user => String(user._id) === String(filter._id)) ? { _id: filter._id } : null;
    }
  };

  function authorize(role) {
    return (req, res, next) => {
      const token = String(req.headers.authorization || '').replace(/^Bearer /, '');
      let payload;
      try {
        payload = jwt.verify(token, jwtSecret);
      } catch {
        return res.status(401).json({ error: 'Session expired' });
      }
      if (payload.role !== role) return res.status(403).json({ error: 'Access denied' });
      if (role === 'user') {
        req.auth = payload;
        req.user = users.find(user => String(user._id) === String(payload.userId));
        if (!req.user) return res.status(401).json({ error: 'Player account nahi mila' });
      } else {
        req.admin = payload;
      }
      next();
    };
  }

  const app = express();
  app.use(express.json());
  registerSupportChatRoutes({
    app,
    SupportMessage,
    User,
    mongoose: {
      connection: { readyState: databaseReady ? 1 : 0 },
      Types: { ObjectId: { isValid: value => /^[a-f0-9]{24}$/i.test(String(value)) } }
    },
    jwt,
    jwtSecret,
    requireUser: authorize('user'),
    requireAdmin: authorize('admin'),
    uploadSingle: (req, res, next) => next(),
    uploadDirectory: '',
    io: {
      to(room) {
        return { emit: (event, data) => emitted.push({ room, event, data }) };
      }
    },
    mongoUnavailableMessage: () => 'Database unavailable'
  });

  const server = app.listen(0);
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  const playerToken = jwt.sign({ userId: playerId, role: 'user' }, jwtSecret);
  const adminToken = jwt.sign({ userId: adminId, phone: '9000000002', role: 'admin' }, jwtSecret);
  const otherPlayerToken = jwt.sign({ userId: otherPlayerId, role: 'user' }, jwtSecret);
  return { server, baseUrl, playerToken, adminToken, otherPlayerToken, emitted, messages };
}

test('player and admin can exchange support messages through their protected routes', async () => {
  const harness = createHarness();
  const { server, baseUrl, playerToken, adminToken, emitted } = harness;
  try {
    const unauthenticated = await fetch(`${baseUrl}/api/admin/support/threads`);
    assert.equal(unauthenticated.status, 401);
    const unauthenticatedPlayer = await fetch(`${baseUrl}/api/support/messages`);
    assert.equal(unauthenticatedPlayer.status, 401);

    const sent = await fetch(`${baseUrl}/api/support/messages`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${playerToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: 'Need help' })
    });
    assert.equal(sent.status, 201);
    assert.equal((await sent.json()).message.senderRole, 'player');

    const threadList = await fetch(`${baseUrl}/api/admin/support/threads`, {
      headers: { Authorization: `Bearer ${adminToken}` }
    });
    assert.equal(threadList.status, 200);
    const { threads } = await threadList.json();
    assert.equal(threads.length, 1);
    assert.equal(threads[0].user._id, playerId);
    assert.equal(threads[0].lastMessage.text, 'Need help');
    assert.equal(threads[0].unreadCount, 1);

    const threadMessages = await fetch(`${baseUrl}/api/admin/support/threads/${playerId}`, {
      headers: { Authorization: `Bearer ${adminToken}` }
    });
    assert.equal(threadMessages.status, 200);
    assert.equal((await threadMessages.json()).messages[0].text, 'Need help');

    const reply = await fetch(`${baseUrl}/api/admin/support/threads/${playerId}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: 'We can help' })
    });
    assert.equal(reply.status, 201);
    assert.equal((await reply.json()).message.senderRole, 'admin');
    assert.ok(emitted.some(event => event.room === 'support:admins'));
    assert.ok(emitted.some(event => event.room === `player:${playerId}`));

    const playerMessages = await fetch(`${baseUrl}/api/support/messages`, {
      headers: { Authorization: `Bearer ${playerToken}` }
    });
    assert.equal(playerMessages.status, 200);
    const { messages } = await playerMessages.json();
    assert.deepEqual(messages.map(message => message.text), ['Need help', 'We can help']);
  } finally {
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
  }
});

test('support message writes return 503 when MongoDB is unavailable', async () => {
  const harness = createHarness(false);
  const { server, baseUrl, playerToken } = harness;
  try {
    const response = await fetch(`${baseUrl}/api/support/messages`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${playerToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: 'Need help' })
    });
    assert.equal(response.status, 503);
    assert.equal((await response.json()).error, 'Database unavailable');
  } finally {
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
  }
});

test('players cannot read another players support attachments', async () => {
  const harness = createHarness();
  const { server, baseUrl, otherPlayerToken, messages } = harness;
  const attachment = '1766000000000-0123456789abcdef.jpg';
  messages.push({
    _id: '444444444444444444444444',
    userId: playerId,
    senderId: playerId,
    senderRole: 'player',
    senderName: 'Player One',
    text: '',
    attachment,
    readAt: null,
    createdAt: new Date()
  });
  try {
    const response = await fetch(`${baseUrl}/api/support/attachments/${attachment}`, {
      headers: { Authorization: `Bearer ${otherPlayerToken}` }
    });
    assert.equal(response.status, 403);
  } finally {
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
  }
});
