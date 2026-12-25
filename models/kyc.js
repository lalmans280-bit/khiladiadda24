const mongoose = require('mongoose');

const kycSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  aadhaarNumber: { type: String, default: '' },
  aadhaarImage: { type: String, default: '' },
  status: { type: String, enum: ['PENDING', 'APPROVED', 'REJECTED'], default: 'PENDING' },
  rejectionReason: { type: String, default: '' },
  verificationMethod: { type: String, enum: ['DOCUMENT_REVIEW', 'MANUAL_OVERRIDE'], default: 'DOCUMENT_REVIEW' },
  reviewReason: { type: String, default: '', maxlength: 500 },
  reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  submittedAt: { type: Date, default: Date.now },
  reviewedAt: { type: Date }
}, { timestamps: true });

kycSchema.index(
  { userId: 1 },
  { unique: true, partialFilterExpression: { verificationMethod: 'MANUAL_OVERRIDE' } }
);

module.exports = mongoose.model('Kyc', kycSchema);
