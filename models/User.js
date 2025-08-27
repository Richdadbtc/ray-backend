const mongoose = require('mongoose');

const userSchema = new mongoose.Schema({
  // Pi Network specific fields
  piNetworkId: {
    type: String,
    required: true,
    unique: true
  },
  piNetworkUsername: {
    type: String,
    required: true,
    unique: true
  },
  piNetworkAccessToken: {
    type: String,
    required: true
  },
  
  // User profile
  username: {
    type: String,
    required: true,
    unique: true,
    trim: true,
    minlength: 3,
    maxlength: 30
    // Removed: index: true (duplicate with unique: true)
  },
  displayName: {
    type: String,
    required: true,
    trim: true,
    maxlength: 50
  },
  email: {
    type: String,
    required: true,
    unique: true,
    lowercase: true
    // Removed: index: true (duplicate with unique: true)
  },
  bio: {
    type: String,
    maxlength: 160,
    default: ''
  },
  profileImageUrl: {
    type: String,
    default: ''
  },
  
  // Social stats
  followersCount: {
    type: Number,
    default: 0
  },
  followingCount: {
    type: Number,
    default: 0
  },
  postsCount: {
    type: Number,
    default: 0
  },
  
  // Pi Network wallet and rewards
  piBalance: {
    type: Number,
    default: 0,
    min: 0
  },
  piWalletAddress: {
    type: String,
    default: ''
  },
  totalPointsEarned: {
    type: Number,
    default: 0
  },
  currentPoints: {
    type: Number,
    default: 100 // Welcome bonus
  },
  
  // Account status
  isActive: {
    type: Boolean,
    default: true
  },
  isVerified: {
    type: Boolean,
    default: false
  },
  
  // Timestamps
  lastLoginAt: {
    type: Date,
    default: Date.now
  },
  joinedAt: {
    type: Date,
    default: Date.now
  }
}, {
  timestamps: true,
  toJSON: {
    transform: function(doc, ret) {
      delete ret.piNetworkAccessToken;
      return ret;
    }
  }
});

// Only add explicit indexes for non-unique fields
userSchema.index({ createdAt: -1 });

module.exports = mongoose.model('User', userSchema);