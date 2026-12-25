const assert = require('node:assert/strict');
const express = require('express');
const test = require('node:test');
const { registerWithdrawalTickerRoutes } = require('../lib/withdrawal-ticker-routes');

function createHarness({ databaseReady = true, initialSettings = null } = {}) {
  const state = { settings: initialSettings };
  const query = value => ({
    select() { return this; },
    lean: async () => value
  });
  const app = express();
  app.use(express.json());
  registerWithdrawalTickerRoutes(app, {
    SiteSettings: {
      findById() {
        return query(state.settings);
      },
      findByIdAndUpdate(id, update) {
        state.settings = { ...(state.settings || {}), ...update.$set };
        return query(state.settings);
      }
    },
    mongoose: { connection: { readyState: databaseReady ? 1 : 0 } },
    requireAdmin(req, res, next) {
      if (req.headers.authorization !== 'Bearer admin-test-token') {
        return res.status(401).json({ error: 'Admin login required' });
      }
      next();
    },
    mongoUnavailableMessage: () => 'Database unavailable'
  });
  const server = app.listen(0);
  return {
    state,
    server,
    url: `http://127.0.0.1:${server.address().port}`
  };
}

async function closeHarness(harness) {
  harness.server.closeAllConnections();
  await new Promise(resolve => harness.server.close(resolve));
}

test('public demo ticker settings default on and expose only sample configuration', async () => {
  const harness = createHarness();
  try {
    const response = await fetch(`${harness.url}/api/public/withdrawals/recent`);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), {
      enabled: true,
      refreshSeconds: 30,
      minimumAmount: 1000,
      maxItems: 30,
      maximumAmount: 49000
    });
  } finally {
    await closeHarness(harness);
  }
});

test('admin can save valid demo ticker settings and public settings follow the toggle', async () => {
  const harness = createHarness();
  try {
    const response = await fetch(`${harness.url}/api/admin/withdrawal-ticker-settings`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer admin-test-token',
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        enabled: false,
        refreshSeconds: 14,
        minimumAmount: 3000,
        maxItems: 10
      })
    });
    assert.equal(response.status, 200);
    assert.equal(harness.state.settings.withdrawalTickerRefreshSeconds, 14);
    assert.equal(harness.state.settings.withdrawalTickerMinimumAmount, 3000);
    const publicResponse = await fetch(`${harness.url}/api/public/withdrawals/recent`);
    assert.equal((await publicResponse.json()).enabled, false);
  } finally {
    await closeHarness(harness);
  }
});

test('invalid demo ticker settings are rejected without saving', async () => {
  const harness = createHarness();
  try {
    const response = await fetch(`${harness.url}/api/admin/withdrawal-ticker-settings`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer admin-test-token',
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        enabled: true,
        refreshSeconds: 5,
        minimumAmount: 500,
        maxItems: 8
      })
    });
    assert.equal(response.status, 400);
    assert.equal(harness.state.settings, null);
  } finally {
    await closeHarness(harness);
  }
});

test('minimum amount cannot leave too few unique demo values', async () => {
  const harness = createHarness();
  try {
    const response = await fetch(`${harness.url}/api/admin/withdrawal-ticker-settings`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer admin-test-token',
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        enabled: true,
        refreshSeconds: 30,
        minimumAmount: 48972,
        maxItems: 30
      })
    });
    assert.equal(response.status, 400);
    assert.equal(harness.state.settings, null);
  } finally {
    await closeHarness(harness);
  }
});

test('demo ticker settings require the database', async () => {
  const harness = createHarness({ databaseReady: false });
  try {
    const response = await fetch(`${harness.url}/api/public/withdrawals/recent`);
    assert.equal(response.status, 503);
  } finally {
    await closeHarness(harness);
  }
});
