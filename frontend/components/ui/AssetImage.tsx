import { FileText } from 'lucide-react';
import { useBlob } from '@/hooks/useBlob';

export function AssetImage({ id, alt = '기사 사진' }: { id: string; alt?: string }) {
  const { url, error } = useBlob(`/api/assets/${id}/download`);
  return url ? (
    <img className="asset-image" src={url} alt={alt} loading="lazy" />
  ) : (
    <div className="image-placeholder" aria-label={error || '사진 불러오는 중'}>
      <FileText size={22} />
    </div>
  );
}
