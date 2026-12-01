-- =============================================================================
-- Admin reset: undo a draw or start over.
--
--   mode 'draw'          delete the draw + assignments, clear reveal status;
--                        participants and fixed pairs are kept -> draw again.
--   mode 'participants'  as 'draw', then delete fixed pairs and participants;
--                        event settings are kept.
--   mode 'everything'    delete the event and everything in it.
--
-- Requires an admin and p_confirm = 'RESET' (guards against accidental calls).
-- Runs in one transaction; nothing is changed if any step fails.
-- =============================================================================

create or replace function public.reset_event(p_event_id uuid, p_mode text, p_confirm text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_status   public.event_status;
  v_deleted  integer := 0;
begin
  perform public.assert_admin();

  if p_confirm is distinct from 'RESET' then
    raise exception 'reset_not_confirmed' using errcode = 'P0001';
  end if;
  if p_mode not in ('draw', 'participants', 'everything') then
    raise exception 'reset_invalid_mode' using errcode = '22023';
  end if;

  -- same row lock as run_draw: a reset and a draw can never interleave
  select status into v_status from public.events where id = p_event_id for update;
  if not found then
    raise exception 'event_not_found' using errcode = 'P0002';
  end if;

  if p_mode = 'everything' then
    -- cascades to participants, fixed pairs, draws and assignments
    delete from public.events where id = p_event_id;
    return jsonb_build_object('mode', p_mode, 'eventDeleted', true);
  end if;

  -- 1. undo the draw
  delete from public.assignments where event_id = p_event_id;
  delete from public.draws where event_id = p_event_id;
  perform set_config('santa.internal_status_change', 'on', true);
  update public.events set status = 'draft' where id = p_event_id;
  update public.participants set first_revealed_at = null
   where event_id = p_event_id and first_revealed_at is not null;

  -- 2. optionally clear the people
  if p_mode = 'participants' then
    delete from public.fixed_pairs where event_id = p_event_id;
    delete from public.participants where event_id = p_event_id;
    get diagnostics v_deleted = row_count;
  end if;

  -- 3. recompute draft/ready from what remains
  perform public._refresh_event_status(p_event_id);
  select status into v_status from public.events where id = p_event_id;

  return jsonb_build_object(
    'mode', p_mode,
    'eventDeleted', false,
    'eventStatus', v_status,
    'participantsDeleted', v_deleted
  );
end;
$$;

revoke execute on function public.reset_event(uuid, text, text) from public, anon, authenticated;
grant execute on function public.reset_event(uuid, text, text) to authenticated;
