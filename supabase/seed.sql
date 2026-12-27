-- Made-up sample data only. All names, phone numbers (+91 90000 000XX) and example.com emails are fictional.
-- Venue is fictional. Tokens below are sample values for local development; generate fresh ones for real use.

insert into public.weddings (id, slug, bride_name, groom_name, hashtag) values
  ('11111111-1111-4111-8111-111111111111', 'sravya-weds-kiran', 'Sravya', 'Kiran', '#SravyaKiranPelli');

insert into public.events (id, wedding_id, kind, starts_at, ends_at, venue_name, venue_address, map_url, sort_order) values
  ('22222222-0000-4000-8000-000000000001', '11111111-1111-4111-8111-111111111111', 'haldi',
   '2027-02-12 09:00+05:30', '2027-02-12 12:00+05:30', 'Bride''s family home (fictional)', '4-56 Example Colony, Rajahmundry, Andhra Pradesh', null, 1),
  ('22222222-0000-4000-8000-000000000002', '11111111-1111-4111-8111-111111111111', 'pelli',
   '2027-02-13 06:30+05:30', '2027-02-13 10:00+05:30', 'Kalyani Gardens (fictional)', '12 Example Road, Rajahmundry, Andhra Pradesh', null, 2),
  ('22222222-0000-4000-8000-000000000003', '11111111-1111-4111-8111-111111111111', 'reception',
   '2027-02-13 19:00+05:30', '2027-02-13 22:30+05:30', 'Kalyani Gardens (fictional)', '12 Example Road, Rajahmundry, Andhra Pradesh', null, 3);

insert into public.guests (id, wedding_id, display_name, token, allowed_count, phone, email) values
  ('33333333-0000-4000-8000-000000000001', '11111111-1111-4111-8111-111111111111', 'Lakshmi Aunty & Family', 'LkS9vQ2mXr7tPw4bYh1nZc8dFj3gKa6e', 4, '+91 90000 00001', 'lakshmi.family@example.com'),
  ('33333333-0000-4000-8000-000000000002', '11111111-1111-4111-8111-111111111111', 'Ravi Teja',              'Rv5TqW8zNc2mHp7xLb4sYd9fGk1jVa3u', 1, '+91 90000 00002', 'ravi.teja@example.com'),
  ('33333333-0000-4000-8000-000000000003', '11111111-1111-4111-8111-111111111111', 'Padma & Suresh Garu',    'Pd3WmK7qZx1vNb8tYc5rHj2gLf6sAe9u', 2, '+91 90000 00003', 'padma.suresh@example.com'),
  ('33333333-0000-4000-8000-000000000004', '11111111-1111-4111-8111-111111111111', 'Anil (college friends)', 'An8XcV3bQm6zLp1tWr4yKd7fHj2gSe5u', 3, '+91 90000 00004', 'anil.friends@example.com');

insert into public.guest_events (guest_id, event_id) values
  ('33333333-0000-4000-8000-000000000001', '22222222-0000-4000-8000-000000000001'),
  ('33333333-0000-4000-8000-000000000001', '22222222-0000-4000-8000-000000000002'),
  ('33333333-0000-4000-8000-000000000001', '22222222-0000-4000-8000-000000000003'),
  ('33333333-0000-4000-8000-000000000002', '22222222-0000-4000-8000-000000000003'),
  ('33333333-0000-4000-8000-000000000003', '22222222-0000-4000-8000-000000000002'),
  ('33333333-0000-4000-8000-000000000003', '22222222-0000-4000-8000-000000000003'),
  ('33333333-0000-4000-8000-000000000004', '22222222-0000-4000-8000-000000000002'),
  ('33333333-0000-4000-8000-000000000004', '22222222-0000-4000-8000-000000000003');

insert into public.rsvps (guest_id, attending, headcount, meal, message) values
  ('33333333-0000-4000-8000-000000000003', true, 2, 'veg', 'Blessings to the couple!');
