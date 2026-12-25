const assert = require('node:assert/strict');
const express = require('express');
const jwt = require('jsonwebtoken');
const test = require('node:test');
const { registerAdminPlayerSessionRoute } = require('../lib/admin-player-session');

const jwtSecret = 'admin-player-session-test-secret';
const adminId = '222222222222222222222222';
const primaryPhone = '7828189494';

function createHarness({ databaseReady = true, phone = primaryPhone } = {}) {
  const adminUser = {
    _id: adminId,
    username: 'Primary Admin',
    phone,
    walletBalance: 250,
    profileImage: '',
    referralCode: 'ADMIN123'
  };
  const app = express();
  app.use(express.json());
  registerAdminPlayerSessionRoute(app, {
    User: {
      findById(id) {
        return {
          select() { return this; },
          lean: async () => String(id) === adminId ? adminUser : null
        };
      }
    },
    mongoose: { connection: { readyState: databaseReady ? 1 : 0 } },
    requireAdmin(req, res, next) {
      const token = String(req.headers.authorization || '').replace(/^Bearer /, '');
      try {
        req.admin = jwt.verify(token, jwtSecret);
      } catch {
        return res.status(401).json({ error: 'Admin login required' });
      }
      if (req.admin.role !== 'admin') return res.status(403).json({ error: 'Admin access required' });
      next();
    },
    jwt,
    jwtSecret,
    primaryAdminPhone: primaryPhone
  });
  const server = app.listen(0);
  return {
    server,
    url: `http://127.0.0.1:${server.address().port}/api/admin/player-session`,
    adminToken: jwt.sign({ userId: adminId, phone, role: 'admin' }, jwtSecret)
  };
}

test('primary admin gets a player-role session for the same wallet account', async () => {
  const harness = createHarness({ phone: `91${primaryPhone}` });
  try {
    const response = await fetch(harness.url, {
      method: 'POST',
      headers: { Authorization: `Bearer ${harness.adminToken}` }
    });
    assert.equal(response.status, 200);
    const data = await response.json();
    const payload = jwt.verify(data.token, jwtSecret);
    assert.equal(payload.userId, adminId);
    assert.equal(payload.role, 'user');
    assert.equal(data.user.role, 'user');
    assert.equal(data.user.walletBalance, 250);
  } finally {
    harness.server.closeAllConnections();
    await new Promise(resolve => harness.server.close(resolve));
  }
});

test('secondary admins cannot open the primary admin player session', async () => {
  const harness = createHarness({ phone: '9000000000' });
  try {
    const response = await fetch(harness.url, {
      method: 'POST',
      headers: { Authorization: `Bearer ${harness.adminToken}` }
    });
    assert.equal(response.status, 403);
  } finally {
    harness.server.closeAllConnections();
    await new Promise(resolve => harness.server.close(resolve));
  }
});

test('player session creation requires the production database', async () => {
  const harness = createHarness({ databaseReady: false });
  try {
    const response = await fetch(harness.url, {
      method: 'POST',
      headers: { Authorization: `Bearer ${harness.adminToken}` }
    });
    assert.equal(response.status, 503);
  } finally {
    harness.server.closeAllConnections();
    await new Promise(resolve => harness.server.close(resolve));
  }
});
