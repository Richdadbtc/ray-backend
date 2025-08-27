// Updated auth route to handle Pi API verification
const express = require('express');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const User = require('../models/User');
const auth = require('../middleware/auth');
const axios = require('axios');

const router = express.Router();

// Pi Network Authentication with API Verification
router.post('/pi-network', async (req, res) => {
    try {
        const { accessToken, user, verifiedUser } = req.body;
        
        console.log('📥 Pi Network auth request:', {
            hasAccessToken: !!accessToken,
            hasUser: !!user,
            hasVerifiedUser: !!verifiedUser,
            userUid: user?.uid,
            username: user?.username
        });
        
        // Validate required fields
        if (!accessToken || !user || !user.uid) {
            return res.status(400).json({
                success: false,
                message: 'Missing required Pi Network authentication data'
            });
        }
        
        // Double-verify with Pi API (server-side verification)
        let piApiUser;
        try {
            console.log('🔍 Server-side Pi API verification...');
            const piApiResponse = await axios.get('https://api.minepi.com/v2/me', {
                headers: {
                    'Authorization': `Bearer ${accessToken}`
                },
                timeout: 10000 // 10 second timeout
            });
            
            piApiUser = piApiResponse.data;
            console.log('✅ Pi API verification successful:', {
                uid: piApiUser.uid,
                username: piApiUser.username
            });
            
            // Verify UIDs match
            if (piApiUser.uid !== user.uid) {
                console.error('❌ UID mismatch:', {
                    frontendUid: user.uid,
                    piApiUid: piApiUser.uid
                });
                return res.status(401).json({
                    success: false,
                    message: 'Pi Network verification failed - UID mismatch'
                });
            }
            
        } catch (piApiError) {
            console.error('❌ Pi API verification failed:', piApiError.message);
            
            if (piApiError.response?.status === 401) {
                return res.status(401).json({
                    success: false,
                    message: 'Invalid Pi Network access token'
                });
            }
            
            return res.status(500).json({
                success: false,
                message: 'Pi Network verification service unavailable'
            });
        }
        
        // Check if user exists
        let existingUser = await User.findOne({ piNetworkId: user.uid });
        
        if (existingUser) {
            console.log('👤 Existing user found:', existingUser.username);
            
            // Update user data with latest Pi info
            existingUser.username = piApiUser.username || user.username;
            existingUser.lastLogin = new Date();
            existingUser.piNetworkData = {
                ...existingUser.piNetworkData,
                lastVerified: new Date(),
                username: piApiUser.username
            };
            
            await existingUser.save();
        } else {
            console.log('🆕 Creating new user for Pi Network ID:', user.uid);
            
            // Create new user
            existingUser = new User({
                piNetworkId: user.uid,
                username: piApiUser.username || user.username,
                displayName: piApiUser.username || user.username,
                email: `${user.uid}@pi.network`, // Placeholder email
                isVerified: true,
                authProvider: 'pi-network',
                piNetworkData: {
                    uid: user.uid,
                    username: piApiUser.username,
                    accessToken: accessToken, // Store for future API calls
                    lastVerified: new Date(),
                    scopes: ['username', 'payments', 'wallet_address']
                },
                createdAt: new Date(),
                lastLogin: new Date()
            });
            
            await existingUser.save();
            console.log('✅ New user created successfully');
        }
        
        // Generate JWT tokens
        const payload = {
            user: {
                id: existingUser._id,
                piNetworkId: existingUser.piNetworkId,
                username: existingUser.username
            }
        };
        
        const accessTokenJWT = jwt.sign(payload, process.env.JWT_SECRET, { expiresIn: '7d' });
        const refreshToken = jwt.sign(payload, process.env.JWT_REFRESH_SECRET, { expiresIn: '30d' });
        
        console.log('✅ Pi Network authentication successful');
        
        res.json({
            success: true,
            message: 'Pi Network authentication successful',
            data: {
                user: {
                    id: existingUser._id,
                    username: existingUser.username,
                    displayName: existingUser.displayName,
                    piNetworkId: existingUser.piNetworkId,
                    isVerified: existingUser.isVerified,
                    authProvider: existingUser.authProvider
                },
                tokens: {
                    accessToken: accessTokenJWT,
                    refreshToken: refreshToken
                },
                piNetworkData: {
                    uid: piApiUser.uid,
                    username: piApiUser.username,
                    verified: true
                }
            }
        });
        
    } catch (error) {
        console.error('❌ Pi Network authentication error:', error);
        res.status(500).json({
            success: false,
            message: 'Internal server error during Pi Network authentication',
            error: process.env.NODE_ENV === 'development' ? error.message : undefined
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