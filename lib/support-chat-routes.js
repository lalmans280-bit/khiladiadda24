const fs = require('fs');
const path = require('path');

const attachmentNamePattern = /^\d+-[a-f0-9]{16}\.(?:jpg|png|webp)$/i;
const objectIdPattern = /^[a-f0-9]{24}$/i;

function isValidObjectId(value, mongoose) {
  return objectIdPattern.test(String(value || '')) && mongoose.Types.ObjectId.isValid(String(value));
}

function serializeMessage(message) {
  const filename = String(message.attachment || '');
  return {
    id: String(message._id),
    userId: String(message.userId),
    senderId: String(message.senderId),
    senderRole: message.senderRole,
    senderName: message.senderName,
    text: message.text || '',
    attachment: attachmentNamePattern.test(filename)
      ? `/api/support/attachments/${encodeURIComponent(filename)}`
      : '',
    readAt: message.readAt || null,
    createdAt: message.createdAt
  };
}

function registerSupportChatRoutes({
  app,
  SupportMessage,
  User,
  mongoose,
  jwt,
  jwtSecret,
  requireUser,
  requireAdmin,
  uploadSingle,
  uploadDirectory,
  io,
  mongoUnavailableMessage
}) {
  function ensureDatabase(res) {
    if (mongoose.connection.readyState === 1) return false;
    res.status(503).json({ error: mongoUnavailableMessage() });
    return true;
  }

  function requireDatabase(req, res, next) {
    if (!ensureDatabase(res)) next();
  }

  function reportFailure(res, label, publicMessage, error) {
    console.error(`${label}:`, error.code || error.name || 'UNKNOWN');
    return res.status(500).json({ error: publicMessage });
  }

  function supportUpload(req, res, next) {
    uploadSingle(req, res, error => {
      if (!error) return next();
      const tooLarge = error.code === 'LIMIT_FILE_SIZE';
      console.error('Support attachment upload failed:', error.code || error.name || 'UNKNOWN');
      return res.status(tooLarge ? 413 : 400).json({
        error: tooLarge
          ? 'Screenshot 5 MB se chhota hona chahiye.'
          : 'JPEG, PNG ya WebP screenshot select karein.'
      });
    });
  }

  function requireSupportViewer(req, res, next) {
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : '';
    if (!token) return res.status(401).json({ error: 'Login required' });

    let role;
    try {
      role = jwt.verify(token, jwtSecret).role;
    } catch {
      return res.status(401).json({ error: 'Session expired' });
    }

    if (role === 'admin') return requireAdmin(req, res, next);
    if (role === 'user') return requireUser(req, res, next);
    return res.status(403).json({ error: 'Support access required' });
  }

  async function removeAttachmentFiles(messages) {
    const filenames = [...new Set(messages.map(message => String(message.attachment || '')).filter(Boolean))];
    for (const filename of filenames) {
      if (!attachmentNamePattern.test(filename)) {
        throw new Error('Invalid support attachment path');
      }
      try {
        await fs.promises.unlink(path.join(uploadDirectory, filename));
      } catch (error) {
        if (error.code !== 'ENOENT') throw error;
      }
    }
  }

  async function rejectInvalidMessage(req, res, label, publicMessage) {
    if (req.file) {
      try {
        await removeAttachmentFiles([{ attachment: req.file.filename }]);
      } catch (error) {
        return reportFailure(res, label, 'Screenshot cleanup nahi ho saka.', error);
      }
    }
    return res.status(400).json({ error: publicMessage });
  }

  function validatePlayerId(req, res, next) {
    const userId = String(req.params.userId || '');
    if (!isValidObjectId(userId, mongoose)) return res.status(400).json({ error: 'Player ID invalid hai.' });
    req.supportPlayerId = userId;
    next();
  }

  async function loadSupportPlayer(req, res, next) {
    try {
      const player = await User.findById(req.supportPlayerId).select('username phone').lean();
      if (!player) return res.status(404).json({ error: 'Player nahi mila.' });
      req.supportPlayer = player;
      next();
    } catch (error) {
      reportFailure(res, 'Admin support player lookup failed', 'Player details load nahi hui.', error);
    }
  }

  async function loadSupportAdmin(req, res, next) {
    const adminId = String(req.admin?.userId || '');
    if (!isValidObjectId(adminId, mongoose)) return res.status(401).json({ error: 'Admin account nahi mila.' });
    try {
      const admin = await User.findById(adminId).select('username').lean();
      if (!admin) return res.status(401).json({ error: 'Admin account nahi mila.' });
      req.supportAdmin = admin;
      next();
    } catch (error) {
      reportFailure(res, 'Admin support sender lookup failed', 'Admin account load nahi hua.', error);
    }
  }

  app.get('/api/support/messages', requireUser, async (req, res) => {
    if (ensureDatabase(res)) return;
    try {
      const userId = req.auth.userId;
      await SupportMessage.updateMany(
        { userId, senderRole: 'admin', readAt: null },
        { $set: { readAt: new Date() } }
      );
      const messages = await SupportMessage.find({ userId }).sort({ createdAt: 1 }).lean();
      res.json({ messages: messages.map(serializeMessage) });
    } catch (error) {
      reportFailure(res, 'Player support chat load failed', 'Chat load nahi ho saki.', error);
    }
  });

  app.post('/api/support/messages', requireUser, requireDatabase, supportUpload, async (req, res) => {
    const text = String(req.body?.text || '').trim();
    if (text.length > 1000) {
      return rejectInvalidMessage(req, res, 'Player support message validation cleanup failed', 'Message 1000 characters se chhota hona chahiye.');
    }
    if (!text && !req.file) {
      return rejectInvalidMessage(req, res, 'Player support message validation cleanup failed', 'Message likhein ya screenshot attach karein.');
    }
    if (!isValidObjectId(req.auth.userId, mongoose)) {
      return res.status(401).json({ error: 'Player account nahi mila.' });
    }

    try {
      const message = await SupportMessage.create({
        userId: req.auth.userId,
        senderId: req.auth.userId,
        senderRole: 'player',
        senderName: req.user.username,
        text,
        attachment: req.file ? req.file.filename : ''
      });
      io.to('support:admins').emit('support_message', { userId: String(req.auth.userId) });
      res.status(201).json({ message: serializeMessage(message) });
    } catch (error) {
      if (req.file) {
        try {
          await removeAttachmentFiles([{ attachment: req.file.filename }]);
        } catch (cleanupError) {
          console.error('Player support attachment cleanup failed:', cleanupError.code || cleanupError.name || 'UNKNOWN');
        }
      }
      reportFailure(res, 'Player support message save failed', 'Message send nahi ho saka.', error);
    }
  });

  app.get('/api/support/attachments/:filename', requireSupportViewer, async (req, res) => {
    if (ensureDatabase(res)) return;
    const filename = String(req.params.filename || '');
    if (!attachmentNamePattern.test(filename)) return res.status(404).json({ error: 'Screenshot nahi mila.' });

    try {
      const message = await SupportMessage.findOne({ attachment: filename }).select('userId').lean();
      if (!message) return res.status(404).json({ error: 'Screenshot nahi mila.' });
      if (req.auth && String(message.userId) !== String(req.auth.userId)) {
        return res.status(403).json({ error: 'Is screenshot ka access nahi hai.' });
      }
      const file = path.join(uploadDirectory, filename);
      if (!fs.existsSync(file)) return res.status(404).json({ error: 'Screenshot nahi mila.' });
      res.set('Cache-Control', 'private, no-store');
      res.sendFile(file, error => {
        if (error && !res.headersSent) {
          reportFailure(res, 'Support attachment read failed', 'Screenshot load nahi ho saka.', error);
        }
      });
    } catch (error) {
      reportFailure(res, 'Support attachment lookup failed', 'Screenshot load nahi ho saka.', error);
    }
  });

  app.get('/api/admin/support/threads', requireAdmin, async (req, res) => {
    if (ensureDatabase(res)) return;
    try {
      const summaries = await SupportMessage.aggregate([
        { $sort: { createdAt: -1 } },
        {
          $group: {
            _id: '$userId',
            lastMessage: { $first: '$$ROOT' },
            unreadCount: {
              $sum: {
                $cond: [
                  { $and: [{ $eq: ['$senderRole', 'player'] }, { $eq: ['$readAt', null] }] },
                  1,
                  0
                ]
              }
            }
          }
        },
        { $sort: { 'lastMessage.createdAt': -1 } }
      ]);
      if (!summaries.length) return res.json({ threads: [] });
      const users = await User.find({ _id: { $in: summaries.map(summary => summary._id) } })
        .select('username phone')
        .lean();
      const usersById = new Map(users.map(user => [String(user._id), user]));
      const threads = summaries.flatMap(summary => {
        const user = usersById.get(String(summary._id));
        if (!user || !summary.lastMessage) return [];
        return [{
          user: { _id: String(user._id), username: user.username, phone: user.phone },
          lastMessage: serializeMessage(summary.lastMessage),
          unreadCount: summary.unreadCount
        }];
      });
      res.json({ threads });
    } catch (error) {
      reportFailure(res, 'Admin support thread list failed', 'Support conversations load nahi hui.', error);
    }
  });

  app.get('/api/admin/support/threads/:userId', requireAdmin, requireDatabase, validatePlayerId, loadSupportPlayer, async (req, res) => {
    if (ensureDatabase(res)) return;
    const userId = req.supportPlayerId;

    try {
      await SupportMessage.updateMany(
        { userId, senderRole: 'player', readAt: null },
        { $set: { readAt: new Date() } }
      );
      const messages = await SupportMessage.find({ userId }).sort({ createdAt: 1 }).lean();
      res.json({ messages: messages.map(serializeMessage) });
    } catch (error) {
      reportFailure(res, 'Admin support thread load failed', 'Conversation refresh nahi hui.', error);
    }
  });

  app.post('/api/admin/support/threads/:userId', requireAdmin, requireDatabase, validatePlayerId, loadSupportPlayer, loadSupportAdmin, supportUpload, async (req, res) => {
    const userId = req.supportPlayerId;
    const text = String(req.body?.text || '').trim();
    if (text.length > 1000) {
      return rejectInvalidMessage(req, res, 'Admin support reply validation cleanup failed', 'Message 1000 characters se chhota hona chahiye.');
    }
    if (!text && !req.file) {
      return rejectInvalidMessage(req, res, 'Admin support reply validation cleanup failed', 'Message likhein ya screenshot attach karein.');
    }
    try {
      const message = await SupportMessage.create({
        userId,
        senderId: req.admin.userId,
        senderRole: 'admin',
        senderName: req.supportAdmin.username || 'Admin',
        text,
        attachment: req.file ? req.file.filename : ''
      });
      io.to(`player:${userId}`).emit('support_message', { userId });
      res.status(201).json({ message: serializeMessage(message) });
    } catch (error) {
      if (req.file) {
        try {
          await removeAttachmentFiles([{ attachment: req.file.filename }]);
        } catch (cleanupError) {
          console.error('Admin support attachment cleanup failed:', cleanupError.code || cleanupError.name || 'UNKNOWN');
        }
      }
      reportFailure(res, 'Admin support reply save failed', 'Reply send nahi hui.', error);
    }
  });

  app.delete('/api/admin/support/messages/:messageId', requireAdmin, async (req, res) => {
    if (ensureDatabase(res)) return;
    const messageId = String(req.params.messageId || '');
    if (!isValidObjectId(messageId, mongoose)) return res.status(400).json({ error: 'Message ID invalid hai.' });

    try {
      const message = await SupportMessage.findById(messageId).lean();
      if (!message) return res.status(404).json({ error: 'Message nahi mila.' });
      await SupportMessage.deleteOne({ _id: messageId });
      await removeAttachmentFiles([message]);
      res.json({ message: 'Support message delete ho gaya.' });
    } catch (error) {
      reportFailure(res, 'Admin support message delete failed', 'Message delete nahi hua.', error);
    }
  });

  app.delete('/api/admin/support/threads/:userId', requireAdmin, requireDatabase, validatePlayerId, loadSupportPlayer, async (req, res) => {
    if (ensureDatabase(res)) return;
    const userId = req.supportPlayerId;

    try {
      const messages = await SupportMessage.find({ userId }).select('attachment').lean();
      await SupportMessage.deleteMany({ userId });
      await removeAttachmentFiles(messages);
      res.json({ message: 'Player ki support chat delete ho gayi.' });
    } catch (error) {
      reportFailure(res, 'Admin support thread delete failed', 'Conversation delete nahi hui.', error);
    }
  });
}

module.exports = { registerSupportChatRoutes, serializeMessage };
