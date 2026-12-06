ALTER TABLE commercial_offers ADD COLUMN audiences TEXT NOT NULL DEFAULT '';
ALTER TABLE commercial_offers ADD COLUMN age_min INTEGER;
ALTER TABLE commercial_offers ADD COLUMN age_max INTEGER;
ALTER TABLE commercial_offers ADD COLUMN category_description TEXT NOT NULL DEFAULT '';
