ALTER TABLE "user_house" ADD COLUMN "furniture_refund" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
-- The old 3D house, where learners bought furniture, was replaced by the new
-- room on 2026-12-12, and the furniture is not shown any more. Everything
-- bought for it is given back in milk, at its catalog price turned into milk
-- by the churn rates (config/currency.js CHURN_COST: a cream is 10 milk, an
-- ice-cream 5 cream + 10 milk = 60 milk). The prices are frozen here as they
-- were on that day; test/api/house.test.js checks them against the catalog.
-- The house is left with only its fridge, and furniture_refund remembers the
-- milk so the house can say where it came from.
-- One statement, so the credit and the reset happen together or not at all.
-- Running it again finds no furniture left and changes nothing.
WITH price(item_id, milk) AS (
  VALUES
    ('plant', 8),
    ('rug', 10),
    ('stool', 10),
    ('snowman', 12),
    ('lamp', 15),
    ('gifts', 15),
    ('fishbowl', 18),
    ('table', 20),
    ('armchair', 30),
    ('rocker', 30),
    ('bookshelf', 30),
    ('xmastree', 40),
    ('bed', 40),
    ('sofa', 40),
    ('fireplace', 50),
    ('tv', 50),
    ('aquarium', 120),
    ('piano', 180),
    ('pool', 240),
    ('slide', 300)
),
owed AS (
  SELECT h.user_id, SUM(p.milk)::int AS milk
  FROM user_house h
  CROSS JOIN LATERAL jsonb_array_elements(h.layout) AS e(entry)
  JOIN price p ON p.item_id = e.entry->>'itemId'
  GROUP BY h.user_id
),
emptied AS (
  UPDATE user_house h
  SET layout = '[{"uid":"fridge","itemId":"fridge","x":0,"z":0,"rot":0}]'::jsonb,
      furniture_refund = h.furniture_refund + owed.milk,
      updated_at = now()
  FROM owed
  WHERE h.user_id = owed.user_id
  RETURNING h.user_id
)
UPDATE users u
SET bit_award = u.bit_award + owed.milk
FROM owed
WHERE u.id = owed.user_id;
