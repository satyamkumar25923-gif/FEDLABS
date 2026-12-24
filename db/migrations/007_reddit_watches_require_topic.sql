-- A watch must have a topic.
--
-- 006 allowed `topic` to be null, meaning "scrape whatever is hot in these
-- communities". That was wrong. r/startups' hot list is mostly noise for any
-- particular founder - launch announcements, memes, general advice - so a
-- scheduled job reading it burns rate limit to cache data nobody asked for,
-- and fills the Trends page with material that is not about anything the user
-- is working on.
--
-- Scraping now follows a question rather than preceding it: the user searches
-- a topic, sees whether the results are useful, and only then saves that exact
-- search to run on a schedule. The topic is what makes the data relevant, so
-- it is required at the database level, not just in the form.
--
-- Existing topicless rows are deleted rather than migrated. There is no honest
-- topic to infer for them, and a watch that was scraping broad noise is not
-- worth preserving.

delete from reddit_watches where topic is null or btrim(topic) = '';

alter table reddit_watches
  alter column topic set not null;

alter table reddit_watches
  drop constraint if exists reddit_watches_topic_not_blank;

alter table reddit_watches
  add constraint reddit_watches_topic_not_blank
  check (btrim(topic) <> '');

-- The same topic in the same communities twice is duplicated work at double
-- the request rate. The label stays unique too, but that only stops two
-- watches sharing a NAME - this stops two watches asking the same QUESTION.
create unique index if not exists reddit_watches_no_dupe_question
  on reddit_watches (user_id, lower(btrim(topic)), subreddits);
