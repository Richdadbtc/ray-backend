const express = require('express');
const { body, validationResult } = require('express-validator');
const User = require('../models/User');
const Earning = require('../models/Earning');
const { authenticateToken } = require('../middleware/auth');

const router = express.Router();

// Get user's reward summary
router.get('/summary', authenticateToken, async (req, res) => {
  try {
    const user = await User.findById(req.user.userId)
      .select('currentPoints piBalance totalPointsEarned piWalletAddress');
    
    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'User not found'
      });
    }

    // Get today's earnings
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    
    const todayEarnings = await Earning.aggregate([
      {
        $match: {
          user: user._id,
          createdAt: { $gte: today },
          type: { $nin: ['piWithdrawal', 'usdtWithdrawal'] }
        }
      },
      {
        $group: {
          _id: null,
          totalPoints: { $sum: '$points' },
          totalTransactions: { $sum: 1 }
        }
      }
    ]);

    const todayStats = todayEarnings[0] || { totalPoints: 0, totalTransactions: 0 };

    res.status(200).json({
      success: true,
      data: {
        currentPoints: user.currentPoints,
        piBalance: user.piBalance,
        totalPointsEarned: user.totalPointsEarned,
        piWalletAddress: user.piWalletAddress,
        todayEarnings: {
          points: todayStats.totalPoints,
          transactions: todayStats.totalTransactions
        },
        conversionRates: {
          pointsToPi: 100, // 100 points = 1 Pi
          pointsToUsdt: 50 // 50 points = 1 USDT
        },
        minimumWithdrawal: {
          points: 100,
          pi: 1.0,
          usdt: 2.0
        }
      }
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: 'Failed to get reward summary'
    });
  }
});

// Convert points to Pi
router.post('/convert-to-pi', authenticateToken, [
  body('points').isInt({ min: 100 }).withMessage('Minimum 100 points required for conversion')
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

    const { points } = req.body;
    const piAmount = points / 100; // 100 points = 1 Pi
    
    const user = await User.findById(req.user.userId);
    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'User not found'
      });
    }

    if (user.currentPoints < points) {
      return res.status(400).json({
        success: false,
        message: 'Insufficient points'
      });
    }

    // Update user balances
    await User.findByIdAndUpdate(req.user.userId, {
      $inc: {
        currentPoints: -points,
        piBalance: piAmount
      }
    });

    // Record the conversion
    const conversionEarning = new Earning({
      user: req.user.userId,
      type: 'bonus',
      points: -points,
      piAmount: piAmount,
      description: `Converted ${points} points to ${piAmount} Pi`
    });
    await conversionEarning.save();

    res.status(200).json({
      success: true,
      message: 'Points converted to Pi successfully',
      data: {
        pointsConverted: points,
        piReceived: piAmount,
        newPointsBalance: user.currentPoints - points,
        newPiBalance: user.piBalance + piAmount
      }
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: 'Failed to convert points to Pi'
    });
  }
});

// Withdraw Pi to Pi Network
router.post('/withdraw-pi', authenticateToken, [
  body('piAmount').isFloat({ min: 1.0 }).withMessage('Minimum 1.0 Pi required for withdrawal'),
  body('walletAddress').notEmpty().withMessage('Pi wallet address is required')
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

    const { piAmount, walletAddress } = req.body;
    const transactionFee = 0.01; // 0.01 Pi fee
    const totalRequired = piAmount + transactionFee;
    
    const user = await User.findById(req.user.userId);
    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'User not found'
      });
    }

    if (user.piBalance < totalRequired) {
      return res.status(400).json({
        success: false,
        message: 'Insufficient Pi balance'
      });
    }

    // Simulate Pi Network transaction
    const transactionId = `pi_tx_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    
    // Update user balance
    await User.findByIdAndUpdate(req.user.userId, {
      $inc: { piBalance: -totalRequired },
      piWalletAddress: walletAddress
    });

    // Record the withdrawal
    const withdrawalEarning = new Earning({
      user: req.user.userId,
      type: 'piWithdrawal',
      points: 0,
      piAmount: -piAmount,
      description: `Withdrew ${piAmount} Pi to Pi Network`,
      transactionId,
      walletAddress,
      networkType: 'pi-network',
      transactionFee,
      status: 'completed'
    });
    await withdrawalEarning.save();

    res.status(200).json({
      success: true,
      message: 'Pi withdrawal successful',
      data: {
        transactionId,
        piWithdrawn: piAmount,
        transactionFee,
        walletAddress,
        newPiBalance: user.piBalance - totalRequired
      }
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: 'Failed to withdraw Pi'
    });
  }
});

module.exports = router;