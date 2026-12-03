import { Badge } from '@/components/ui/Badge';

export function JobStatusBadge({ status }: { status: string }) {
  const accepted = status === 'accepted';
  return (
    <Badge status={accepted ? 'accepted' : 'awaiting_plan'} label={accepted ? '채택' : '진행'} />
  );
}
