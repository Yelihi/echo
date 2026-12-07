begin;

create extension if not exists pgtap with schema extensions;
select plan(13);

select hasnt_table('public', 'grammar_notes', 'grammar notes are retired');
select hasnt_table('public', 'grammar_sessions', 'grammar sessions are retired');
select hasnt_table('public', 'grammar_exam_feedback', 'grammar feedback is retired');
select hasnt_table('public', 'grammar_audio_jobs', 'grammar audio jobs are retired');
select hasnt_table('public', 'grammar_audio_attempts', 'grammar audio attempts are retired');
select hasnt_column('public', 'user_profiles', 'example_difficulty', 'grammar settings are retired');
select is(
  (select count(*)::integer from cron.job where jobname = 'process-grammar-audio-job'),
  0,
  'grammar audio cron is unscheduled'
);
select is(
  (select count(*)::integer from pg_proc p
   join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public'
     and (p.proname like '%grammar%' or p.proname = 'example_audio_preparation')),
  0,
  'grammar-specific database functions are removed'
);
select has_table('public', 'roleplay_sessions', 'roleplay sessions remain');
select has_table('public', 'memorization_sessions', 'memorization sessions remain');
select has_table('public', 'accepted_recordings', 'recordings remain');
select has_table('public', 'ai_request_events', 'shared AI quota history remains');
select has_column('public', 'user_profiles', 'display_name', 'shared profile fields remain');

select * from finish();
rollback;
