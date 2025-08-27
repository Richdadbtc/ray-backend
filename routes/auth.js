const express = require('express');
const jwt = require('jsonwebtoken');
const axios = require('axios');
const User = require('../models/User');
const Earning = require('../models/Earning');
const { body, validationResult } = require('express-validator');

const router = express.Router();

// Pi Network Authentication
router.post('/pi-network', [
  body('accessToken').notEmpty().withMessage('Pi Network access token is required'),
  body('user').isObject().withMessage('Pi Network user data is required'),
  body('user.uid').notEmpty().withMessage('Pi Network user ID is required'),
  body('user.username').notEmpty().withMessage('Pi Network username is required')
], async (req, res) => {
  try {
    // Validate request
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({
        success: false,
        message: 'Validation failed',
        errors: errors.array()
      });
    }

    const { accessToken, user: piUser } = req.body;

    // Verify Pi Network access token
    const isValidToken = await verifyPiNetworkToken(accessToken, piUser.uid);
    if (!isValidToken) {
      return res.status(401).json({
        success: false,
        message: 'Invalid Pi Network access token'
      });
    }

    // Check if user exists
    let user = await User.findOne({ piNetworkId: piUser.uid });
    
    if (!user) {
      // Create new user
      user = new User({
        piNetworkId: piUser.uid,
        piNetworkUsername: piUser.username,
        piNetworkAccessToken: accessToken,
        username: piUser.username,
        displayName: piUser.username,
        email: `${piUser.username}@pi.network`, // Temporary email
        currentPoints: 100, // Welcome bonus
        totalPointsEarned: 100
      });
      
      await user.save();
      
      // Create welcome bonus earning
      const welcomeEarning = new Earning({
        user: user._id,
        type: 'bonus',
        points: 100,
        description: 'Welcome bonus for joining Ray via Pi Network'
      });
      await welcomeEarning.save();
    } else {
      // Update existing user
      user.piNetworkAccessToken = accessToken;
      user.lastLoginAt = new Date();
      await user.save();
    }

    // Generate JWT tokens
    const payload = {
      userId: user._id,
      piNetworkId: user.piNetworkId,
      username: user.username
    };

    const token = jwt.sign(payload, process.env.JWT_SECRET, {
      expiresIn: process.env.JWT_EXPIRES_IN || '7d'
    });

    const refreshToken = jwt.sign(payload, process.env.JWT_SECRET, {
      expiresIn: process.env.JWT_REFRESH_EXPIRES_IN || '30d'
    });

    res.status(200).json({
      success: true,
      message: 'Authentication successful',
      data: {
        user: {
          id: user._id,
          username: user.username,
          displayName: user.displayName,
          email: user.email,
          bio: user.bio,
          profileImageUrl: user.profileImageUrl,
          followersCount: user.followersCount,
          followingCount: user.followingCount,
          postsCount: user.postsCount,
          currentPoints: user.currentPoints,
          piBalance: user.piBalance,
          piWalletAddress: user.piWalletAddress,
          isVerified: user.isVerified,
          joinedAt: user.joinedAt
        },
        tokens: {
          accessToken: token,
          refreshToken: refreshToken
        }
      }
    });

  } catch (error) {
    console.error('Pi Network auth error:', error);
    res.status(500).json({
      success: false,
      message: 'Authentication failed',
      error: process.env.NODE_ENV === 'development' ? error.message : 'Internal server error'
    });
  }
});

// Verify Pi Network access token
async function verifyPiNetworkToken(accessToken, userId) {
  try {
    // In development, we'll simulate verification
    if (process.env.NODE_ENV === 'development') {
      return true; // Skip verification in development
    }
    
    // Production verification with Pi Network API
    const response = await axios.get(`${process.env.PI_NETWORK_SANDBOX_URL}/me`, {
      headers: {
        'Authorization': `Bearer ${accessToken}`
      }
    });
    
    return response.data && response.data.uid === userId;
  } catch (error) {
    console.error('Pi Network token verification failed:', error);
    return false;
  }
}

// Refresh token endpoint
router.post('/refresh', async (req, res) => {
  try {
    const { refreshToken } = req.body;
    
    if (!refreshToken) {
      return res.status(401).json({
        success: false,
        message: 'Refresh token is required'
      });
    }

    const decoded = jwt.verify(refreshToken, process.env.JWT_SECRET);
    const user = await User.findById(decoded.userId);
    
    if (!user || !user.isActive) {
      return res.status(401).json({
        success: false,
        message: 'Invalid refresh token'
      });
    }

    const payload = {
      userId: user._id,
      piNetworkId: user.piNetworkId,
      username: user.username
    };

    const newToken = jwt.sign(payload, process.env.JWT_SECRET, {
      expiresIn: process.env.JWT_EXPIRES_IN || '7d'
    });

    const newRefreshToken = jwt.sign(payload, process.env.JWT_SECRET, {
      expiresIn: process.env.JWT_REFRESH_EXPIRES_IN || '30d'
    });

    res.status(200).json({
      success: true,
      data: {
        accessToken: newToken,
        refreshToken: newRefreshToken
      }
    });

  } catch (error) {
    res.status(401).json({
      success: false,
      message: 'Invalid refresh token'
    });
  }
});

// Get current user
router.get('/me', authenticateToken, async (req, res) => {
  try {
    const user = await User.findById(req.user.userId);
    
    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'User not found'
      });
    }

    res.status(200).json({
      success: true,
      data: {
        user: {
          id: user._id,
          username: user.username,
          displayName: user.displayName,
          email: user.email,
          bio: user.bio,
          profileImageUrl: user.profileImageUrl,
          followersCount: user.followersCount,
          followingCount: user.followingCount,
          postsCount: user.postsCount,
          currentPoints: user.currentPoints,
          piBalance: user.piBalance,
          piWalletAddress: user.piWalletAddress,
          isVerified: user.isVerified,
          joinedAt: user.joinedAt
        }
      }
    });

  } catch (error) {
    res.status(500).json({
      success: false,
      message: 'Failed to get user data'
    });
  }
});

// Logout
router.post('/logout', authenticateToken, async (req, res) => {
  try {
    // In a production app, you might want to blacklist the token
    // For now, we'll just return success
    res.status(200).json({
      success: true,
      message: 'Logged out successfully'
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: 'Logout failed'
    });
  }
});

// Authentication middleware
function authenticateToken(req, res, next) {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];

  if (!token) {
    return res.status(401).json({
      success: false,
      message: 'Access token is required'
    });
  }

  jwt.verify(token, process.env.JWT_SECRET, (err, user) => {
    if (err) {
      return res.status(403).json({
        success: false,
        message: 'Invalid or expired token'
      });
    }
    req.user = user;
    next();
  });
}

module.exports = router;
module.exports.authenticateToken = authenticateToken;