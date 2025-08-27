const express = require('express');
const { body, validationResult, param } = require('express-validator');
const User = require('../models/User');
const Post = require('../models/Post');
const Earning = require('../models/Earning');
const { authenticateToken } = require('../middleware/auth');

const router = express.Router();

// Get user profile
router.get('/:username', async (req, res) => {
  try {
    const user = await User.findOne({ 
      username: req.params.username,
      isActive: true 
    }).select('-piNetworkAccessToken');
    
    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'User not found'
      });
    }

    res.status(200).json({
      success: true,
      data: { user }
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: 'Failed to get user profile'
    });
  }
});

// Update user profile
router.put('/profile', authenticateToken, [
  body('displayName').optional().isLength({ min: 1, max: 50 }).withMessage('Display name must be 1-50 characters'),
  body('bio').optional().isLength({ max: 160 }).withMessage('Bio must be max 160 characters'),
  body('piWalletAddress').optional().isString().withMessage('Pi wallet address must be a string')
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({
        success: false,
        message: 'Validation failed',
        errors: errors.array()
      });
    }

    const { displayName, bio, piWalletAddress } = req.body;
    
    const user = await User.findByIdAndUpdate(
      req.user.userId,
      { 
        ...(displayName && { displayName }),
        ...(bio !== undefined && { bio }),
        ...(piWalletAddress !== undefined && { piWalletAddress })
      },
      { new: true, runValidators: true }
    ).select('-piNetworkAccessToken');

    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'User not found'
      });
    }

    res.status(200).json({
      success: true,
      message: 'Profile updated successfully',
      data: { user }
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: 'Failed to update profile'
    });
  }
});

// Get user's posts
router.get('/:username/posts', async (req, res) => {
  try {
    const { page = 1, limit = 20 } = req.query;
    const skip = (page - 1) * limit;

    const user = await User.findOne({ 
      username: req.params.username,
      isActive: true 
    });
    
    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'User not found'
      });
    }

    const posts = await Post.find({ 
      author: user._id,
      isActive: true 
    })
    .populate('author', 'username displayName profileImageUrl isVerified')
    .sort({ createdAt: -1 })
    .skip(skip)
    .limit(parseInt(limit));

    const totalPosts = await Post.countDocuments({ 
      author: user._id,
      isActive: true 
    });

    res.status(200).json({
      success: true,
      data: {
        posts,
        pagination: {
          currentPage: parseInt(page),
          totalPages: Math.ceil(totalPosts / limit),
          totalPosts,
          hasNext: skip + posts.length < totalPosts
        }
      }
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: 'Failed to get user posts'
    });
  }
});

// Get user's earnings history
router.get('/earnings/history', authenticateToken, async (req, res) => {
  try {
    const { page = 1, limit = 50, type } = req.query;
    const skip = (page - 1) * limit;

    const filter = { user: req.user.userId };
    if (type) {
      filter.type = type;
    }

    const earnings = await Earning.find(filter)
      .populate('relatedPost', 'caption mediaUrl')
      .populate('relatedUser', 'username displayName')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(parseInt(limit));

    const totalEarnings = await Earning.countDocuments(filter);

    res.status(200).json({
      success: true,
      data: {
        earnings,
        pagination: {
          currentPage: parseInt(page),
          totalPages: Math.ceil(totalEarnings / limit),
          totalEarnings,
          hasNext: skip + earnings.length < totalEarnings
        }
      }
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: 'Failed to get earnings history'
    });
  }
});

// Search users
router.get('/search/:query', async (req, res) => {
  try {
    const { query } = req.params;
    const { page = 1, limit = 20 } = req.query;
    const skip = (page - 1) * limit;

    const users = await User.find({
      $or: [
        { username: { $regex: query, $options: 'i' } },
        { displayName: { $regex: query, $options: 'i' } }
      ],
      isActive: true
    })
    .select('username displayName profileImageUrl isVerified followersCount')
    .sort({ followersCount: -1 })
    .skip(skip)
    .limit(parseInt(limit));

    res.status(200).json({
      success: true,
      data: { users }
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: 'Failed to search users'
    });
  }
});

module.exports = router;