import { type Template } from '@/types/editorial';

export function AdSlotSwitches({
  template,
  values,
  disabled = false,
  change,
}: {
  template: Template;
  values: Record<string, boolean>;
  disabled?: boolean;
  change: (key: string, enabled: boolean) => void;
}) {
  const slots = Object.entries(template.data.ad_slots || {});
  const analysis = template.data.observations?.source_analysis as
    | {
        width_pt?: number;
        height_pt?: number;
        page_origin?: number[];
        fixed_ad_slots?: string[];
      }
    | undefined;
  const origin = analysis?.page_origin || [0, 0];
  const width = analysis?.width_pt || Math.max(1, ...slots.map(([, r]) => r.x + r.width));
  const height = analysis?.height_pt || Math.max(1, ...slots.map(([, r]) => r.y + r.height));
  return (
    <div className="ad-slot-switches">
      {slots.length > 0 && (
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="ad-slot-map"
          role="img"
          aria-label="분석한 광고 위치. 채워진 영역은 ON, 점선 영역은 OFF입니다."
        >
          <rect width={width} height={height} fill="var(--surface)" stroke="var(--line-strong)" />
          {slots.map(([key, rect]) => (
            <g key={key}>
              <rect
                x={rect.x - origin[0]}
                y={rect.y - origin[1]}
                width={rect.width}
                height={rect.height}
                fill={values[key] ? 'var(--accent-subtle)' : 'none'}
                stroke="var(--accent)"
                strokeWidth={Math.max(width / 250, 1)}
                strokeDasharray={values[key] ? undefined : `${width / 60}`}
              />
              <text
                x={rect.x - origin[0] + rect.width / 2}
                y={rect.y - origin[1] + rect.height / 2}
                textAnchor="middle"
                dominantBaseline="middle"
                fontSize={width / 24}
                fill="var(--ink)"
              >
                {key}
              </text>
            </g>
          ))}
        </svg>
      )}
      <div className="ad-slot-controls">
        {slots.map(([key]) => (
          <label key={key} className="check-line">
            <input
              type="checkbox"
              role="switch"
              aria-label={`${key} 사용`}
              checked={values[key] ?? true}
              disabled={disabled || analysis?.fixed_ad_slots?.includes(key)}
              onChange={(e) => change(key, e.target.checked)}
            />
            {key} ·{' '}
            {analysis?.fixed_ad_slots?.includes(key)
              ? '고정 광고 — 공간 확보'
              : values[key]
                ? 'ON — 광고 공간 확보'
                : 'OFF — 기사 공간으로 사용'}
          </label>
        ))}
        {!slots.length && (
          <p className="hint">
            자동 식별된 광고 자리가 없습니다. 원본에서 누락된 광고가 없는지 확인해주세요.
          </p>
        )}
      </div>
    </div>
  );
}

export function adDefaults(template: Template): Record<string, boolean> {
  return Object.fromEntries(
    Object.keys(template.data.ad_slots || {}).map((key) => [
      key,
      template.data.ad_defaults?.[key] ?? true,
    ]),
  );
}

export function pageGroups(templates: Template[]) {
  const groups = new Map<number, Template[]>();
  for (const template of templates) {
    const page = template.data.printed_page || 0;
    groups.set(page, [...(groups.get(page) || []), template]);
  }
  return [...groups.entries()].sort(([a], [b]) => (a || Infinity) - (b || Infinity));
}
