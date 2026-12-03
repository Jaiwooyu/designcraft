import { Check, LoaderCircle } from 'lucide-react';
import { statuses } from '@/lib/api/client';

export function Badge({ status, label }: { status: string; label?: string }) {
  return (
    <span className={`badge status-${status}`}>
      {['running', 'queued', 'cancelling'].includes(status) && (
        <LoaderCircle size={12} className="spin" />
      )}
      {status === 'accepted' && <Check size={12} />} {label || statuses[status] || status}
    </span>
  );
}
