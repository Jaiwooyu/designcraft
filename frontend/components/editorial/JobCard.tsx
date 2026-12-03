import { dateLabel } from '@/lib/api/client';
import { type Job } from '@/types/editorial';
import { useBlob } from '@/hooks/useBlob';
import { jobIdentity } from '@/lib/editorial/jobs';
import { JobStatusBadge } from '@/components/editorial/JobStatusBadge';

export function JobCard({ job, open }: { job: Job; open: () => void }) {
  const identity = jobIdentity(job);
  const attempt =
    job.data.attempts.find((a) => a.number === job.data.accepted_attempt) ||
    job.data.attempts.filter((a) => a.status === 'succeeded').at(-1);
  const file = attempt?.files.find((f) => f.name === 'layout.png');
  const { url } = useBlob(file?.download_url);
  return (
    <button className="job-card card" onClick={open}>
      <div className="job-card-content">
        <div className="job-card-top">
          <h3>
            {identity.issue}호 / {identity.printed_page}면
          </h3>
          <JobStatusBadge status={job.data.status} />
        </div>
        <div className="job-card-meta">
          <p>{identity.publication_date || dateLabel(job.updated_at)}</p>
          <span className="job-card-action">작업 열기</span>
        </div>
        <span className="sr-only">{identity.section} / AI 수정</span>
      </div>
      {url && (
        <div className="page-miniature has-preview" aria-hidden="true">
          <img src={url} alt="" />
        </div>
      )}
    </button>
  );
}
