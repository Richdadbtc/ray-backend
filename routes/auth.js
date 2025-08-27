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

// Get current user info - FIXED ROUTE
router.get('/me', auth, async (req, res) => {
    try {
        const user = await User.findById(req.user.id).select('-password');
        if (!user) {
            return res.status(404).json({
                success: false,
                message: 'User not found'
            });
        }
        
        res.json({
            success: true,
            data: {
                user: {
                    id: user._id,
                    username: user.username,
                    displayName: user.displayName,
                    email: user.email,
                    piNetworkId: user.piNetworkId,
                    isVerified: user.isVerified,
                    authProvider: user.authProvider,
                    createdAt: user.createdAt,
                    lastLogin: user.lastLogin
                }
            }
        });
    } catch (error) {
        console.error('Get user error:', error);
        res.status(500).json({
            success: false,
            message: 'Server error'
        });
    }
});

// Logout endpoint
router.post('/logout', auth, async (req, res) => {
    try {
        res.json({
            success: true,
            message: 'Logged out successfully'
        });
    } catch (error) {
        console.error('Logout error:', error);
        res.status(500).json({
            success: false,
            message: 'Server error'
        });
    }
});

// Refresh token endpoint
router.post('/refresh', async (req, res) => {
    try {
        const { refreshToken } = req.body;
        
        if (!refreshToken) {
            return res.status(401).json({
                success: false,
                message: 'Refresh token required'
            });
        }
        
        // Verify refresh token
        const decoded = jwt.verify(refreshToken, process.env.JWT_REFRESH_SECRET);
        
        // Generate new access token
        const payload = {
            user: {
                id: decoded.user.id,
                piNetworkId: decoded.user.piNetworkId,
                username: decoded.user.username
            }
        };
        
        const newAccessToken = jwt.sign(payload, process.env.JWT_SECRET, { expiresIn: '7d' });
        
        res.json({
            success: true,
            data: {
                accessToken: newAccessToken
            }
        });
        
    } catch (error) {
        console.error('Refresh token error:', error);
        res.status(401).json({
            success: false,
            message: 'Invalid refresh token'
        });
    }
});

module.exports = router;