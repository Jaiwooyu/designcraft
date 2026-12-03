import { FileText } from 'lucide-react';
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
      <div className="job-card-top">
        <span className="paper-icon">
          <FileText size={19} />
        </span>
        <JobStatusBadge status={job.data.status} />
      </div>
      <div className="job-card-body">
        <div>
          <h3>
            {identity.issue}호 / {identity.printed_page}면
          </h3>
          <p>{identity.publication_date || dateLabel(job.updated_at)}</p>
        </div>
        <div className={`page-miniature ${url ? 'has-preview' : ''}`} aria-hidden="true">
          {url ? <img src={url} alt="" /> : <FileText size={28} strokeWidth={1.3} />}
        </div>
      </div>
      <div className="job-card-foot">
        <span>작업 열기</span>
        <span className="sr-only">
          {identity.section} · {job.data.attempts.length}회 시도
        </span>
      </div>
    </button>
  );
}
