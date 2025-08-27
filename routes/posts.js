const express = require('express');
const multer = require('multer');
const { body, validationResult } = require('express-validator');
const Post = require('../models/Post');
const User = require('../models/User');
const Earning = require('../models/Earning');
const { authenticateToken } = require('../middleware/auth');

const router = express.Router();

// Configure multer for file uploads
const storage = multer.memoryStorage();
const upload = multer({
  storage,
  limits: {
    fileSize: 50 * 1024 * 1024 // 50MB limit
  },
  fileFilter: (req, file, cb) => {
    if (file.mimetype.startsWith('image/') || file.mimetype.startsWith('video/')) {
      cb(null, true);
    } else {
      cb(new Error('Only image and video files are allowed'));
    }
  }
});

// Get feed posts
router.get('/feed', authenticateToken, async (req, res) => {
  try {
    const { page = 1, limit = 20 } = req.query;
    const skip = (page - 1) * limit;

    const posts = await Post.find({ isActive: true })
      .populate('author', 'username displayName profileImageUrl isVerified')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(parseInt(limit));

    res.status(200).json({
      success: true,
      data: {
        posts,
        pagination: {
          currentPage: parseInt(page),
          hasNext: posts.length === parseInt(limit)
        }
      }
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: 'Failed to get feed posts'
    });
  }
});

// Get single post
router.get('/:postId', async (req, res) => {
  try {
    const post = await Post.findOne({ 
      _id: req.params.postId,
      isActive: true 
    }).populate('author', 'username displayName profileImageUrl isVerified');

    if (!post) {
      return res.status(404).json({
        success: false,
        message: 'Post not found'
      });
    }

    // Increment view count
    await Post.findByIdAndUpdate(req.params.postId, {
      $inc: { viewsCount: 1 }
    });

    res.status(200).json({
      success: true,
      data: { post }
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: 'Failed to get post'
    });
  }
});

// Create new post
router.post('/', authenticateToken, upload.single('media'), [
  body('caption').isLength({ min: 1, max: 2200 }).withMessage('Caption must be 1-2200 characters'),
  body('mediaType').isIn(['image', 'video']).withMessage('Media type must be image or video')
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

    if (!req.file) {
      return res.status(400).json({
        success: false,
        message: 'Media file is required'
      });
    }

    const { caption, mediaType } = req.body;
    
    // In production, upload to Cloudinary or similar service
    // For now, we'll simulate the upload
    const mediaUrl = `https://example.com/media/${Date.now()}_${req.file.originalname}`;
    const thumbnailUrl = mediaType === 'video' ? `${mediaUrl}_thumb.jpg` : null;

    // Extract hashtags and mentions
    const hashtags = extractHashtags(caption);
    const mentions = await extractMentions(caption);

    const post = new Post({
      author: req.user.userId,
      caption,
      mediaUrl,
      mediaType,
      thumbnailUrl,
      hashtags,
      mentions
    });

    await post.save();
    await post.populate('author', 'username displayName profileImageUrl isVerified');

    // Update user's post count
    await User.findByIdAndUpdate(req.user.userId, {
      $inc: { postsCount: 1 }
    });

    // Award points for posting
    const uploadEarning = new Earning({
      user: req.user.userId,
      type: 'upload',
      points: 10,
      description: 'Posted new content',
      relatedPost: post._id
    });
    await uploadEarning.save();

    // Update user points
    await User.findByIdAndUpdate(req.user.userId, {
      $inc: { 
        currentPoints: 10,
        totalPointsEarned: 10
      }
    });

    res.status(201).json({
      success: true,
      message: 'Post created successfully',
      data: { post }
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: 'Failed to create post'
    });
  }
});

// Like/Unlike post
router.post('/:postId/like', authenticateToken, async (req, res) => {
  try {
    const post = await Post.findById(req.params.postId);
    if (!post) {
      return res.status(404).json({
        success: false,
        message: 'Post not found'
      });
    }

    // Check if user already liked this post (you'd need a separate Likes collection for this)
    // For simplicity, we'll just increment the count and award points
    
    await Post.findByIdAndUpdate(req.params.postId, {
      $inc: { likesCount: 1 }
    });

    // Award points for liking
    const likeEarning = new Earning({
      user: req.user.userId,
      type: 'like',
      points: 1,
      description: 'Liked a post',
      relatedPost: post._id
    });
    await likeEarning.save();

    // Update user points
    await User.findByIdAndUpdate(req.user.userId, {
      $inc: { 
        currentPoints: 1,
        totalPointsEarned: 1
      }
    });

    res.status(200).json({
      success: true,
      message: 'Post liked successfully'
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: 'Failed to like post'
    });
  }
});

// Share post
router.post('/:postId/share', authenticateToken, async (req, res) => {
  try {
    const post = await Post.findById(req.params.postId);
    if (!post) {
      return res.status(404).json({
        success: false,
        message: 'Post not found'
      });
    }

    await Post.findByIdAndUpdate(req.params.postId, {
      $inc: { sharesCount: 1 }
    });

    // Award points for sharing
    const shareEarning = new Earning({
      user: req.user.userId,
      type: 'share',
      points: 2,
      description: 'Shared a post',
      relatedPost: post._id
    });
    await shareEarning.save();

    // Update user points
    await User.findByIdAndUpdate(req.user.userId, {
      $inc: { 
        currentPoints: 2,
        totalPointsEarned: 2
      }
    });

    res.status(200).json({
      success: true,
      message: 'Post shared successfully'
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: 'Failed to share post'
    });
  }
});

// Helper functions
function extractHashtags(text) {
  const hashtagRegex = /#[\w]+/g;
  const matches = text.match(hashtagRegex);
  return matches ? matches.map(tag => tag.slice(1).toLowerCase()) : [];
}

async function extractMentions(text) {
  const mentionRegex = /@[\w]+/g;
  const matches = text.match(mentionRegex);
  if (!matches) return [];
  
  const usernames = matches.map(mention => mention.slice(1));
  const users = await User.find({ 
    username: { $in: usernames },
    isActive: true 
  }).select('_id');
  
  return users.map(user => user._id);
}

module.exports = router;