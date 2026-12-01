export type DefaultSource = { id: string; name: string };

export function defaultTemplates(sources: DefaultSource[]) {
  return sources
    .flatMap((source) => {
      const single = /^1867_(\d{2})\.idml$/i.exec(source.name);
      if (single) {
        const page = Number(single[1]);
        return page >= 1 && page <= 24
          ? [{ id: source.id, index: 0, page, label: `1867호 ${page}면 기본` }]
          : [];
      }
      const match = /^1867_(\d+)면(?:,(\d+)면)?\.(?:zip|idml)$/i.exec(source.name.normalize('NFC'));
      return match
        ? [match[1], ...(match[2] ? [match[2]] : [])].map((page, index) => ({
            id: source.id,
            index,
            page: Number(page),
            label: `1867호 ${page}면 기본`,
          }))
        : [];
    })
    .sort((a, b) => a.page - b.page);
}
