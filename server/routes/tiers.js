const express = require('express');
const router = express.Router();
const Tier = require('../models/Tier');

// GET /api/tiers – returns all ticket tiers with remaining quantity
router.get('/', (req, res) => {
  const tiers = Tier.all().map(t => ({
    id: t.id,
    name: t.name,
    description: t.description,
    price_fcfa: t.price_fcfa,
    total_quantity: t.total_quantity,
    available: t.total_quantity - t.sold_quantity - t.reserved_quantity,
  }));
  res.json({ success: true, tiers });
});

module.exports = router;
