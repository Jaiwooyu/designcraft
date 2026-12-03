import { type Collection, type Job } from '@/types/editorial';
import { Empty } from '@/components/ui/Empty';
import { JobCard } from '@/components/editorial/JobCard';

export default function HistoryPage({
  jobs,
  openJob,
  more,
}: {
  jobs: Collection<Job>;
  openJob: (job: Job) => void;
  more: () => void;
}) {
  return (
    <>
      <div className="page-heading">
        <div>
          <h1>작업 기록</h1>
        </div>
      </div>
      {jobs.items.length ? (
        <div className="job-grid history-grid">
          {jobs.items.map((j) => (
            <JobCard key={j.id} job={j} open={() => openJob(j)} />
          ))}
        </div>
      ) : (
        <Empty title="아직 편집 작업이 없습니다.">
          새 지면을 만들면 AI 수정 결과와 검수 기록이 여기에 남습니다.
        </Empty>
      )}
      {jobs.items.length < jobs.total && (
        <button className="load-more" onClick={more}>
          작업 더 불러오기
        </button>
      )}
    </>
  );
}
