const express = require('express');
const multer = require('multer');
const { body, validationResult } = require('express-validator');
const Post = require('../models/Post');
const User = require('../models/User');
const Earning = require('../models/Earning');
const auth = require('../middleware/auth'); // FIXED: Import default export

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

// Get feed posts - FIXED: Use 'auth' instead of 'authenticateToken'
router.get('/feed', auth, async (req, res) => {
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
          page: parseInt(page),
          limit: parseInt(limit),
          total: await Post.countDocuments({ isActive: true }),
          pages: Math.ceil(await Post.countDocuments({ isActive: true }) / limit)
        }
      }
    });
  } catch (error) {
    console.error('Get feed error:', error);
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

    res.status(200).json({
      success: true,
      data: { post }
    });
  } catch (error) {
    console.error('Get post error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to get post'
    });
  }
});

// Create new post
router.post('/', auth, upload.array('media', 5), [
  body('content').isLength({ min: 1, max: 2000 }).withMessage('Content must be 1-2000 characters'),
  body('hashtags').optional().isArray().withMessage('Hashtags must be an array')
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

    const { content, hashtags = [] } = req.body;
    const mediaFiles = req.files || [];

    // Process media files (in a real app, you'd upload to cloud storage)
    const mediaUrls = mediaFiles.map(file => ({
      type: file.mimetype.startsWith('image/') ? 'image' : 'video',
      url: `data:${file.mimetype};base64,${file.buffer.toString('base64')}`, // For demo
      size: file.size
    }));

    const post = new Post({
      author: req.user.id,
      content,
      mediaUrls,
      hashtags: hashtags.filter(tag => tag && tag.trim()),
      createdAt: new Date()
    });

    await post.save();
    await post.populate('author', 'username displayName profileImageUrl isVerified');

    // Award points for creating content
    const earning = new Earning({
      userId: req.user.id,
      type: 'content_creation',
      amount: 5,
      description: 'Created a new post',
      relatedId: post._id,
      createdAt: new Date()
    });
    await earning.save();

    res.status(201).json({
      success: true,
      message: 'Post created successfully',
      data: { post }
    });
  } catch (error) {
    console.error('Create post error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to create post'
    });
  }
});

// Like post
router.post('/:postId/like', auth, async (req, res) => {
  try {
    const post = await Post.findOne({ 
      _id: req.params.postId, 
      isActive: true 
    });

    if (!post) {
      return res.status(404).json({
        success: false,
        message: 'Post not found'
      });
    }

    const userId = req.user.id;
    const isLiked = post.likes.includes(userId);

    if (isLiked) {
      // Unlike
      post.likes = post.likes.filter(id => id.toString() !== userId);
      post.likesCount = Math.max(0, post.likesCount - 1);
    } else {
      // Like
      post.likes.push(userId);
      post.likesCount += 1;

      // Award points for engagement
      const earning = new Earning({
        userId: userId,
        type: 'engagement',
        amount: 1,
        description: 'Liked a post',
        relatedId: post._id,
        createdAt: new Date()
      });
      await earning.save();
    }

    await post.save();

    res.status(200).json({
      success: true,
      message: isLiked ? 'Post unliked' : 'Post liked',
      data: {
        liked: !isLiked,
        likesCount: post.likesCount
      }
    });
  } catch (error) {
    console.error('Like post error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to like/unlike post'
    });
  }
});

// Share post
router.post('/:postId/share', auth, async (req, res) => {
  try {
    const post = await Post.findOne({ 
      _id: req.params.postId, 
      isActive: true 
    });

    if (!post) {
      return res.status(404).json({
        success: false,
        message: 'Post not found'
      });
    }

    const userId = req.user.id;
    
    // Check if already shared by this user
    const alreadyShared = post.shares.includes(userId);
    
    if (!alreadyShared) {
      post.shares.push(userId);
      post.sharesCount += 1;
      await post.save();

      // Award points for sharing
      const earning = new Earning({
        userId: userId,
        type: 'engagement',
        amount: 3,
        description: 'Shared a post',
        relatedId: post._id,
        createdAt: new Date()
      });
      await earning.save();
    }

    res.status(200).json({
      success: true,
      message: 'Post shared successfully',
      data: {
        sharesCount: post.sharesCount
      }
    });
  } catch (error) {
    console.error('Share post error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to share post'
    });
  }
});

// Add comment to post
router.post('/:postId/comment', auth, [
  body('content').isLength({ min: 1, max: 500 }).withMessage('Comment must be 1-500 characters')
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

    const post = await Post.findOne({ 
      _id: req.params.postId, 
      isActive: true 
    });

    if (!post) {
      return res.status(404).json({
        success: false,
        message: 'Post not found'
      });
    }

    const comment = {
      author: req.user.id,
      content: req.body.content,
      createdAt: new Date()
    };

    post.comments.push(comment);
    post.commentsCount += 1;
    await post.save();

    // Award points for commenting
    const earning = new Earning({
      userId: req.user.id,
      type: 'engagement',
      amount: 2,
      description: 'Commented on a post',
      relatedId: post._id,
      createdAt: new Date()
    });
    await earning.save();

    await post.populate('comments.author', 'username displayName profileImageUrl');

    res.status(201).json({
      success: true,
      message: 'Comment added successfully',
      data: {
        comment: post.comments[post.comments.length - 1],
        commentsCount: post.commentsCount
      }
    });
  } catch (error) {
    console.error('Add comment error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to add comment'
    });
  }
});

module.exports = router;