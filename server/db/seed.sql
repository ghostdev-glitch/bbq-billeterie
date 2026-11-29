-- Seed : catégories de billets pour Barbecue Party 2026
INSERT OR REPLACE INTO ticket_tiers (id, name, description, price_fcfa, total_quantity, sold_quantity, reserved_quantity)
VALUES
  (1, 'Pass Simple (PV)', 'Accès général à la soirée BBQ – Grillades + DJ Set', 3500, 200, 0, 0),
  (2, 'Pass VIP (JJ)', 'Accès VIP – Grill, boissons premium & espace lounge', 4000, 100, 0, 0);
