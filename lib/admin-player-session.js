function canonicalPhone(phone) {
  const digits = String(phone || '').replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) return digits.slice(2);
  if (digits.length === 11 && digits.startsWith('0')) return digits.slice(1);
  return digits;
}

function registerAdminPlayerSessionRoute(app, {
  User,
  mongoose,
  requireAdmin,
  jwt,
  jwtSecret,
  primaryAdminPhone
}) {
  app.post('/api/admin/player-session', requireAdmin, async (req, res) => {
    if (mongoose.connection.readyState !== 1) {
      return res.status(503).json({ error: 'Database unavailable. Player session start nahi hui.' });
    }

    try {
      const adminUser = await User.findById(req.admin.userId)
        .select('username phone profileImage walletBalance referralCode')
        .lean();
      if (!adminUser) return res.status(404).json({ error: 'Admin account nahi mila.' });
      if (canonicalPhone(adminUser.phone) !== canonicalPhone(primaryAdminPhone)) {
        return res.status(403).json({ error: 'Player site se battle sirf primary admin account chala sakta hai.' });
      }

      const token = jwt.sign(
        { userId: adminUser._id, phone: adminUser.phone, role: 'user' },
        jwtSecret,
        { expiresIn: '7d' }
      );
      res.json({
        token,
        user: {
          id: adminUser._id,
          username: adminUser.username,
          phone: adminUser.phone,
          profileImage: adminUser.profileImage || '',
          walletBalance: adminUser.walletBalance,
          referralCode: adminUser.referralCode,
          role: 'user'
        }
      });
    } catch (error) {
      console.error('Admin player session creation failed:', error.code || error.name || 'UNKNOWN');
      res.status(500).json({ error: 'Player session start nahi hui.' });
    }
  });
}

module.exports = { registerAdminPlayerSessionRoute };
