const express = require('express');
const { body, validationResult } = require('express-validator');
const User = require('../models/User');
const Earning = require('../models/Earning');
const auth = require('../middleware/auth'); // FIXED: Import default export

const router = express.Router();

// Get user's reward summary - FIXED: Use 'auth' instead of 'authenticateToken'
router.get('/summary', auth, async (req, res) => {
  try {
    const user = await User.findById(req.user.id) // FIXED: Use req.user.id
      .select('currentPoints piBalance totalPointsEarned piWalletAddress');
    
    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'User not found'
      });
    }

    // Calculate total earnings
    const totalEarnings = await Earning.aggregate([
      { $match: { userId: req.user.id } },
      { $group: { _id: null, total: { $sum: '$amount' } } }
    ]);

    const summary = {
      currentPoints: user.currentPoints || 0,
      piBalance: user.piBalance || 0,
      totalPointsEarned: totalEarnings[0]?.total || 0,
      piWalletAddress: user.piWalletAddress,
      conversionRate: {
        pointsToPi: 100, // 100 points = 1 Pi
        piToUsdt: 35 // 1 Pi = 35 USDT (example rate)
      }
    };

    res.status(200).json({
      success: true,
      data: { summary }
    });
  } catch (error) {
    console.error('Get reward summary error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to get reward summary'
    });
  }
});

// Convert points to Pi
router.post('/convert-to-pi', auth, [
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
    const user = await User.findById(req.user.id);
    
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

    // Convert points to Pi (100 points = 1 Pi)
    const piAmount = points / 100;
    
    user.currentPoints -= points;
    user.piBalance = (user.piBalance || 0) + piAmount;
    await user.save();

    // Record the conversion
    const earning = new Earning({
      userId: req.user.id,
      type: 'conversion',
      amount: -points,
      description: `Converted ${points} points to ${piAmount} Pi`,
      createdAt: new Date()
    });
    await earning.save();

    res.status(200).json({
      success: true,
      message: 'Points converted to Pi successfully',
      data: {
        convertedPoints: points,
        piReceived: piAmount,
        newPointsBalance: user.currentPoints,
        newPiBalance: user.piBalance
      }
    });
  } catch (error) {
    console.error('Convert points to Pi error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to convert points to Pi'
    });
  }
});

// Withdraw Pi to Pi Network wallet
router.post('/withdraw-pi', auth, [
  body('amount').isFloat({ min: 0.01 }).withMessage('Minimum withdrawal amount is 0.01 Pi'),
  body('piWalletAddress').isString().isLength({ min: 10 }).withMessage('Valid Pi wallet address required')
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

    const { amount, piWalletAddress } = req.body;
    const user = await User.findById(req.user.id);
    
    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'User not found'
      });
    }

    if ((user.piBalance || 0) < amount) {
      return res.status(400).json({
        success: false,
        message: 'Insufficient Pi balance'
      });
    }

    // In a real implementation, you would integrate with Pi Network's withdrawal API
    // For now, we'll simulate the withdrawal
    
    user.piBalance -= amount;
    user.piWalletAddress = piWalletAddress; // Save wallet address for future use
    await user.save();

    // Record the withdrawal
    const earning = new Earning({
      userId: req.user.id,
      type: 'withdrawal',
      amount: -amount,
      description: `Withdrew ${amount} Pi to wallet ${piWalletAddress}`,
      createdAt: new Date()
    });
    await earning.save();

    res.status(200).json({
      success: true,
      message: 'Pi withdrawal initiated successfully',
      data: {
        withdrawnAmount: amount,
        walletAddress: piWalletAddress,
        newPiBalance: user.piBalance,
        transactionId: `pi_${Date.now()}_${Math.random().toString(36).substr(2, 9)}` // Mock transaction ID
      }
    });
  } catch (error) {
    console.error('Withdraw Pi error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to withdraw Pi'
    });
  }
});

// Withdraw USDT (convert Pi to USDT and withdraw)
router.post('/withdraw-usdt', auth, [
  body('piAmount').isFloat({ min: 0.1 }).withMessage('Minimum 0.1 Pi required for USDT withdrawal'),
  body('usdtWalletAddress').isString().isLength({ min: 10 }).withMessage('Valid USDT wallet address required'),
  body('network').isIn(['TRC20', 'ERC20', 'BEP20']).withMessage('Network must be TRC20, ERC20, or BEP20')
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

    const { piAmount, usdtWalletAddress, network } = req.body;
    const user = await User.findById(req.user.id);
    
    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'User not found'
      });
    }

    if ((user.piBalance || 0) < piAmount) {
      return res.status(400).json({
        success: false,
        message: 'Insufficient Pi balance'
      });
    }

    // Convert Pi to USDT (example rate: 1 Pi = 35 USDT)
    const usdtAmount = piAmount * 35;
    const networkFees = {
      'TRC20': 1, // 1 USDT fee
      'ERC20': 5, // 5 USDT fee
      'BEP20': 0.5 // 0.5 USDT fee
    };
    
    const fee = networkFees[network];
    const finalUsdtAmount = usdtAmount - fee;

    if (finalUsdtAmount <= 0) {
      return res.status(400).json({
        success: false,
        message: 'Amount too small after deducting network fees'
      });
    }

    // In a real implementation, you would integrate with USDT withdrawal services
    // For now, we'll simulate the withdrawal
    
    user.piBalance -= piAmount;
    await user.save();

    // Record the withdrawal
    const earning = new Earning({
      userId: req.user.id,
      type: 'withdrawal',
      amount: -piAmount,
      description: `Withdrew ${piAmount} Pi as ${finalUsdtAmount} USDT to ${network} wallet`,
      createdAt: new Date()
    });
    await earning.save();

    res.status(200).json({
      success: true,
      message: 'USDT withdrawal initiated successfully',
      data: {
        piAmount: piAmount,
        usdtAmount: finalUsdtAmount,
        networkFee: fee,
        network: network,
        walletAddress: usdtWalletAddress,
        newPiBalance: user.piBalance,
        transactionId: `usdt_${Date.now()}_${Math.random().toString(36).substr(2, 9)}` // Mock transaction ID
      }
    });
  } catch (error) {
    console.error('Withdraw USDT error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to withdraw USDT'
    });
  }
});

module.exports = router;