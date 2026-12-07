-- Retire the app and clear the dedicated bucket via the Storage API before applying this migration.
do $$
begin
  if exists (select 1 from storage.objects where bucket_id = 'grammar-audio') then
    raise exception 'Remove grammar-audio objects through the Storage API before dropping grammar tables';
  end if;
end;
$$;

select cron.unschedule(jobid) from cron.job where jobname = 'process-grammar-audio-job';

drop function public.schedule_grammar_audio_processor_cron(text, text, text);
drop function public.finish_grammar_audio_job(uuid, uuid, text);
drop function public.claim_grammar_audio_job();
drop function public.example_audio_preparation(uuid, uuid, text[], text, boolean, boolean, text);
drop function public.grammar_audio_revision(text, text);

drop function public.save_grammar_exam_feedback(uuid, text, text, jsonb);
drop function public.set_grammar_exam_prompts(uuid, jsonb);
drop function public.list_grammar_session_history(uuid, integer, integer);
drop function public.complete_grammar_session(uuid, integer);
drop function public.save_grammar_session_answers(uuid, integer, jsonb, text, integer);
drop function public.start_grammar_session(uuid, uuid, text);
drop function public.list_grammar_notes(integer, integer, text);
drop function public.update_grammar_note(uuid, integer, jsonb);
drop function public.create_grammar_note(uuid, jsonb);

drop table public.grammar_audio_attempts;
drop table public.grammar_audio_jobs;
drop table public.grammar_exam_feedback;
drop table public.grammar_sessions;
drop table public.grammar_notes;

drop function public.is_valid_grammar_note_content(jsonb);

alter table public.user_profiles drop column example_difficulty;
