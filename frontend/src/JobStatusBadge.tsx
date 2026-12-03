import { Badge } from './components';

export function JobStatusBadge({ status }: { status: string }) {
  const accepted = status === 'accepted';
  return (
    <Badge status={accepted ? 'accepted' : 'awaiting_plan'} label={accepted ? '채택' : '진행'} />
  );
}
