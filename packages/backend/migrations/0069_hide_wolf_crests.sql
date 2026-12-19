-- Retire the wolf-only batch, preserving revisions for any existing selections.
UPDATE uniform_assets
SET status = 'hidden'
WHERE id GLOB 'style-crest-wolf-*' AND status = 'published';
