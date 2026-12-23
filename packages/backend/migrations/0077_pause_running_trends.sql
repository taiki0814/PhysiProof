-- Hide the retired menu for existing clients as well as the updated UI.
-- Keep historical runs, steps, consent records and statistical area definitions.
INSERT OR REPLACE INTO system_settings (key, value)
VALUES ('show_running_trends_menu', 'false');
