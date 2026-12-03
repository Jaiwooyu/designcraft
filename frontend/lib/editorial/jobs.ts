import type { Job, Identity } from '@/types/editorial';

export function jobIdentity(job: Job): Identity {
  return (job.data.snapshot as { request: Identity }).request;
}
