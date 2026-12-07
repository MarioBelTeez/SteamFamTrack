-- 006_family_attribution.sql
-- Lightweight first-touch acquisition source & coarse 2-letter country code
-- on saved families (no IP addresses or PII stored).

ALTER TABLE steamfam.families
  ADD COLUMN IF NOT EXISTS created_source text,
  ADD COLUMN IF NOT EXISTS created_country text;
