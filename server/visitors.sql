-- How many people came. Paste into the Cloudflare dashboard: D1 SQL database > vikrant-visitors > Console.
-- opened, entered: different browsers that day. new_...: those never counted before. The first row adds up the new ones: all-time.
SELECT 'ALL TIME' AS day, SUM(opened_first) AS opened, SUM(entered_first) AS entered, NULL AS new_opened, NULL AS new_entered FROM days
UNION ALL
SELECT * FROM (SELECT day, opened, entered, opened_first, entered_first FROM days ORDER BY day DESC LIMIT 60);
