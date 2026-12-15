-- Keep all existing geometry and captures. Raise only the published count limit.
DROP TRIGGER starter_territory_limit;
CREATE TRIGGER starter_territory_limit BEFORE INSERT ON starter_territories
WHEN (SELECT COUNT(*) FROM starter_territories) >= 512
BEGIN
  SELECT RAISE(ABORT,'starter territory limit');
END;
