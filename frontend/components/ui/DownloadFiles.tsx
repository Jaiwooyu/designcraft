import { FileText, Download } from 'lucide-react';
import { type FileInfo, type Run } from '@/types/editorial';
import { useApi } from '@/hooks/useApi';

export function DownloadFiles({ files, run }: { files: FileInfo[]; run: Run }) {
  const api = useApi();
  return (
    <div className="file-list">
      {files.map((file) => (
        <button
          key={file.name}
          className="file-link"
          onClick={() => void run(() => api.download(file.download_url, file.name))}
        >
          <FileText size={16} />
          <span>{file.name}</span>
          <Download size={15} />
        </button>
      ))}
    </div>
  );
}
