# 운영 어법 연습 데이터 정리

앱 제거 PR #228이 운영에 배포되고 `/grammar`와 `/grammar-sessions`가 `/home`으로 이동하는 것을 확인한 뒤 진행합니다. 이 절차는 어법 노트, 세션, 시험 피드백, 예문 난이도, 생성 음성과 작업 이력을 영구 삭제합니다. 공용 사용자 프로필과 학습 기록, 녹음, AI 한도 기록은 유지합니다.

1. 운영 Supabase의 프로젝트 참조를 확인합니다. SQL Editor에서 아래 쿼리로 어법 음성 예약 작업만 중지합니다. 운영에 어법 음성 전용 Edge Function이 배포돼 있다면 실행 중인 호출이 끝난 뒤 해당 함수도 제거합니다.

   ```sql
   select cron.unschedule(jobid)
   from cron.job
   where jobname = 'process-grammar-audio-job';
   ```

2. 같은 프로젝트의 Storage에서 `grammar-audio` 버킷을 비우고 삭제합니다. 비우기 작업이 끝난 뒤 버킷 삭제의 성공을 확인합니다. Supabase Storage UI 또는 Storage API를 사용합니다. [Supabase 파일 삭제 문서](https://supabase.com/docs/guides/storage/management/delete-objects)

3. PR 2를 병합한 커밋의 마이그레이션을 운영에 적용합니다. 현재 배포 워크플로는 DB 변경을 미리 보기만 하므로, 운영 프로젝트에 연결한 터미널에서 `supabase db push --linked --dry-run`으로 적용 목록을 확인하고 `supabase db push --linked`를 실행합니다. 대상 마이그레이션은 `20261207090000_remove_grammar_practice.sql`입니다. 음성 객체가 남아 있으면 마이그레이션이 중단됩니다. Storage 삭제를 완료한 뒤 다시 실행합니다.

4. 아래 쿼리에서 버킷 수와 예약 작업 수가 모두 0이고 두 어법 테이블이 `null`인지 확인합니다. 배포된 앱에서 롤플레잉, 문단 암기, 마이페이지를 확인합니다.

   ```sql
   select
     (select count(*) from storage.buckets where id = 'grammar-audio') as buckets,
     (select count(*) from cron.job where jobname = 'process-grammar-audio-job') as scheduled_jobs,
     to_regclass('public.grammar_notes') as grammar_notes,
     to_regclass('public.grammar_sessions') as grammar_sessions;
   ```
