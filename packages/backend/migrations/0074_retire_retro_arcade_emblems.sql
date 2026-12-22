-- Withdraw the eight seeded retro arcade emblems from new selections.
-- Keep immutable versions and image objects for already-saved uniforms.
UPDATE uniform_assets
SET status = 'hidden', updated_at = CURRENT_TIMESTAMP
WHERE kind = 'emblem'
  AND category = 'レトロアーケード'
  AND id GLOB 'style-crest-pixel-*'
  AND status = 'published';
