-- Four more of the old site's active forums (QA round 3).
INSERT INTO forums (slug, name, blurb, sort) VALUES
  ('historical', 'Historical fiction', 'Stories set in other times.', 15),
  ('gems', 'Hidden Gems', 'Wonderful books most people haven’t found yet.', 16),
  ('kindness', 'Random Acts of Kindness', 'Small kindnesses between members.', 17),
  ('questions', 'Questions about PBS', 'How the club works, answered by members and the team.', 18)
ON CONFLICT (slug) DO NOTHING;
