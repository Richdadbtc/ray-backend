const mongoose = require('mongoose');

const earningSchema = new mongoose.Schema({
  user: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
    index: true
  },
  
  // Earning details
  type: {
    type: String,
    enum: ['watch', 'like', 'share', 'comment', 'upload', 'referral', 'bonus', 'piWithdrawal', 'usdtWithdrawal'],
    required: true
  },
  points: {
    type: Number,
    required: true
  },
  piAmount: {
    type: Number,
    default: 0
  },
  description: {
    type: String,
    required: true
  },
  
  // Related content
  relatedPost: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Post'
  },
  relatedUser: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User'
  },
  
  // Transaction details (for withdrawals)
  transactionId: {
    type: String
  },
  walletAddress: {
    type: String
  },
  networkType: {
    type: String,
    enum: ['pi-network', 'trc20', 'erc20', 'bep20']
  },
  transactionFee: {
    type: Number,
    default: 0
  },
  
  // Status
  status: {
    type: String,
    enum: ['pending', 'completed', 'failed'],
    default: 'completed'
  }
}, {
  timestamps: true
});

// Indexes
earningSchema.index({ user: 1, createdAt: -1 });
earningSchema.index({ type: 1 });
earningSchema.index({ status: 1 });

module.exports = mongoose.model('Earning', earningSchema);