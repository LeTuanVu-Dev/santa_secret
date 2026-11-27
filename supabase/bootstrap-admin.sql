-- Admin bootstrap — run ONCE in Supabase Dashboard → SQL Editor, after creating the
-- admin user in Dashboard → Authentication → Users → "Add user" (email + password,
-- tick "Auto Confirm User").
--
-- Replace the email below with the admin account you just created. No password is
-- stored here; Supabase Auth stores only a hash.

insert into public.admin_users (user_id)
select id from auth.users where lower(email) = lower('REPLACE_WITH_ADMIN_EMAIL@example.com')
on conflict (user_id) do nothing;

-- Verify (should return one row):
select u.email, a.created_at
  from public.admin_users a
  join auth.users u on u.id = a.user_id;

-- To revoke an admin later:
-- delete from public.admin_users where user_id = (select id from auth.users where email = '...');
