const REFRESH_INTERVALS = [7, 14, 30];
const SAMPLE_COUNTS = [5, 10, 20, 30];
const MAX_SAMPLE_AMOUNT = 49000;
const MAX_MINIMUM_SAMPLE_AMOUNT = MAX_SAMPLE_AMOUNT - Math.max(...SAMPLE_COUNTS) + 1;

function serializeSettings(settings = {}) {
  const storedMinimum = Number(settings.withdrawalTickerMinimumAmount);
  const maxItems = SAMPLE_COUNTS.includes(settings.withdrawalTickerMaxItems)
    ? settings.withdrawalTickerMaxItems
    : 30;
  return {
    enabled: settings.withdrawalTickerEnabled !== false,
    refreshSeconds: REFRESH_INTERVALS.includes(settings.withdrawalTickerRefreshSeconds)
      ? settings.withdrawalTickerRefreshSeconds
      : 30,
    minimumAmount: Number.isInteger(storedMinimum) && storedMinimum >= 1000 && storedMinimum <= MAX_MINIMUM_SAMPLE_AMOUNT
      ? storedMinimum
      : 1000,
    maxItems,
    maximumAmount: MAX_SAMPLE_AMOUNT
  };
}

function registerWithdrawalTickerRoutes(app, {
  SiteSettings,
  mongoose,
  requireAdmin,
  mongoUnavailableMessage
}) {
  function requireDatabase(res) {
    if (mongoose.connection.readyState === 1) return false;
    res.status(503).json({ error: mongoUnavailableMessage() });
    return true;
  }

  async function loadSettings(res) {
    try {
      return await SiteSettings.findById('support-contact')
        .select('withdrawalTickerEnabled withdrawalTickerRefreshSeconds withdrawalTickerMinimumAmount withdrawalTickerMaxItems')
        .lean();
    } catch (error) {
      console.error('Withdrawal ticker settings load failed:', error.code || error.name || 'UNKNOWN');
      res.status(500).json({ error: 'Withdrawal demo settings could not be loaded.' });
      return null;
    }
  }

  app.get('/api/public/withdrawals/recent', async (req, res) => {
    if (requireDatabase(res)) return;
    const settings = await loadSettings(res);
    if (res.headersSent) return;
    res.json(serializeSettings(settings || {}));
  });

  app.get('/api/admin/withdrawal-ticker-settings', requireAdmin, async (req, res) => {
    if (requireDatabase(res)) return;
    const settings = await loadSettings(res);
    if (res.headersSent) return;
    res.json(serializeSettings(settings || {}));
  });

  app.post('/api/admin/withdrawal-ticker-settings', requireAdmin, async (req, res) => {
    if (requireDatabase(res)) return;
    const { enabled, refreshSeconds, minimumAmount, maxItems } = req.body || {};
    if (typeof enabled !== 'boolean'
      || !REFRESH_INTERVALS.includes(Number(refreshSeconds))
      || !Number.isInteger(Number(minimumAmount))
      || Number(minimumAmount) < 1000
      || Number(minimumAmount) > MAX_MINIMUM_SAMPLE_AMOUNT
      || !SAMPLE_COUNTS.includes(Number(maxItems))) {
      return res.status(400).json({ error: 'Demo ticker settings valid values mein dalein.' });
    }

    try {
      const settings = await SiteSettings.findByIdAndUpdate(
        'support-contact',
        {
          $set: {
            withdrawalTickerEnabled: enabled,
            withdrawalTickerRefreshSeconds: Number(refreshSeconds),
            withdrawalTickerMinimumAmount: Number(minimumAmount),
            withdrawalTickerMaxItems: Number(maxItems)
          }
        },
        { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true }
      )
        .select('withdrawalTickerEnabled withdrawalTickerRefreshSeconds withdrawalTickerMinimumAmount withdrawalTickerMaxItems')
        .lean();
      res.json({
        message: 'Homepage demo withdrawal line settings save ho gayi.',
        ...serializeSettings(settings || {})
      });
    } catch (error) {
      console.error('Withdrawal ticker settings save failed:', error.code || error.name || 'UNKNOWN');
      res.status(500).json({ error: 'Withdrawal demo settings could not be saved.' });
    }
  });
}

module.exports = { registerWithdrawalTickerRoutes };
