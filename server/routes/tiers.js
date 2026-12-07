const express = require('express');
const router = express.Router();
const Tier = require('../models/Tier');

// GET /api/tiers – returns all ticket tiers with remaining quantity
router.get('/', async (req, res) => {
  try {
    const allTiers = await Tier.all();
    const tiers = allTiers.map(t => ({
      id: t.id,
      name: t.name,
      description: t.description,
      price_fcfa: t.price_fcfa,
      total_quantity: t.total_quantity,
      available: t.total_quantity - t.sold_quantity - t.reserved_quantity,
    }));
    res.json({ success: true, tiers });
  } catch (err) {
    console.error('[tiers] Error fetching tiers:', err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
});

module.exports = router;
