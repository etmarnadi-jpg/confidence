-- Final fixes part 2 (27 Sep 2026, Ethan): ages 13 and up. Additive only.
-- The age band the person gave once, with age_confirmed_at: '13_17' or '18_plus'.
-- Under 13 never gets an account, so it is never stored. Existing accounts count as
-- 18 or older (a NULL band with a confirmed age is read as '18_plus' in code too).
-- 13 to 17: every photo of the person is off (physique, posture, outfit, progress photos).
ALTER TABLE users ADD COLUMN age_band TEXT;
UPDATE users SET age_band = '18_plus' WHERE age_confirmed_at IS NOT NULL AND age_band IS NULL;
