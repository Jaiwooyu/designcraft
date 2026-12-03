import { useState } from 'react';
import { Download, FileText, Trash2, Upload } from 'lucide-react';
import { assetTypes } from '@/lib/api/client';
import { type Asset, type Collection, type Run } from '@/types/editorial';
import { AssetImage } from '@/components/ui/AssetImage';
import { Empty } from '@/components/ui/Empty';
import { useApi } from '@/hooks/useApi';

const assetLabels: Record<string, string> = {
  ...assetTypes,
  source: '기존 신문 IDML',
  template: '템플릿 IDML',
};

const assetFilters = [
  ['all', '모든 자료'],
  ['pages', '지면'],
  ['photo', '사진'],
  ['reference', 'PDF'],
  ['font', '폰트'],
] as const;

export default function LibraryPage({
  assets,
  upload,
  uploadFonts,
  run,
  more,
}: {
  assets: Collection<Asset>;
  upload: () => void;
  uploadFonts: () => void;
  run: Run;
  more: () => void;
}) {
  const api = useApi();
  const [filter, setFilter] = useState('all');
  const shown = assets.items.filter((asset) =>
    filter === 'all'
      ? true
      : filter === 'pages'
        ? ['source', 'template'].includes(asset.data.type)
        : asset.data.type === filter,
  );
  return (
    <>
      <div className="page-heading">
        <div>
          <h1>자료</h1>
        </div>
        <div className="heading-actions">
          <button className="btn button" onClick={uploadFonts}>
            공통 폰트 등록
          </button>
          <button className="btn button primary" onClick={upload}>
            <Upload size={17} />
            IDML / 패키지 ZIP 등록
          </button>
        </div>
      </div>
      <div className="list-toolbar">
        <select
          aria-label="자료 종류 필터"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        >
          {assetFilters.map(([key, label]) => (
            <option key={key} value={key}>
              {label}
            </option>
          ))}
        </select>
      </div>
      {shown.length ? (
        <div className="assets-grid">
          {shown.map((asset) => (
            <article className="asset-card" key={asset.id}>
              <div className="asset-preview">
                {asset.data.type === 'photo' ? (
                  <AssetImage id={asset.id} alt={asset.data.original_name} />
                ) : (
                  <>
                    <FileText size={32} strokeWidth={1.3} />
                    <span>{asset.data.original_name.split('.').at(-1)?.toUpperCase()}</span>
                  </>
                )}
              </div>
              <div className="asset-info">
                <h3 title={asset.data.original_name}>{asset.data.original_name}</h3>
                <p>{assetLabels[asset.data.type]}</p>
                <div>
                  <button
                    className="text-button"
                    onClick={() =>
                      void run(() =>
                        api.download(`/api/assets/${asset.id}/download`, asset.data.original_name),
                      )
                    }
                  >
                    <Download size={14} />
                    다운로드
                  </button>
                  <button
                    className="icon-button"
                    aria-label={`${asset.data.original_name} 삭제`}
                    onClick={() => {
                      if (confirm('이 자료를 삭제할까요? 참조 중인 자료는 삭제할 수 없습니다.'))
                        void run(() => api.remove(asset.id), '자료를 삭제했습니다.');
                    }}
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      ) : (
        <Empty title="아직 등록된 자료가 없습니다.">
          원본 IDML, 사진, 참고 PDF 또는 외부 폰트를 업로드하세요.
        </Empty>
      )}
      {assets.items.length < assets.total && (
        <button className="load-more" onClick={more}>
          자료 더 불러오기 ({assets.items.length}/{assets.total})
        </button>
      )}
    </>
  );
}
