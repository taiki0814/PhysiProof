-- Store the extent of each published starter geometry so claims read only nearby shapes.
CREATE TABLE starter_territory_bounds (
  id TEXT PRIMARY KEY,
  west REAL NOT NULL,
  south REAL NOT NULL,
  east REAL NOT NULL,
  north REAL NOT NULL
);
CREATE INDEX starter_territory_bounds_west ON starter_territory_bounds(west);

CREATE VIEW starter_territory_extents AS
SELECT t.id,
  MIN(json_extract(p.value,'$[0]')) AS west,
  MIN(json_extract(p.value,'$[1]')) AS south,
  MAX(json_extract(p.value,'$[0]')) AS east,
  MAX(json_extract(p.value,'$[1]')) AS north
FROM starter_territories t, json_tree(t.geometry_json,'$.coordinates') p
WHERE p.type='array' AND json_type(p.value,'$[0]') IN ('real','integer')
  AND json_type(p.value,'$[1]') IN ('real','integer')
GROUP BY t.id;

INSERT INTO starter_territory_bounds SELECT * FROM starter_territory_extents;

CREATE TRIGGER starter_bounds_insert AFTER INSERT ON starter_territories BEGIN
  INSERT INTO starter_territory_bounds SELECT * FROM starter_territory_extents WHERE id=NEW.id;
END;
CREATE TRIGGER starter_bounds_update AFTER UPDATE OF geometry_json ON starter_territories BEGIN
  DELETE FROM starter_territory_bounds WHERE id=OLD.id;
  INSERT INTO starter_territory_bounds SELECT * FROM starter_territory_extents WHERE id=NEW.id;
END;
CREATE TRIGGER starter_bounds_delete AFTER DELETE ON starter_territories BEGIN
  DELETE FROM starter_territory_bounds WHERE id=OLD.id;
END;
