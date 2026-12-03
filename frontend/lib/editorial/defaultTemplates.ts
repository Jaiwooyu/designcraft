export type DefaultSource = { id: string; name: string };

export function defaultTemplates(sources: DefaultSource[]) {
  return sources
    .flatMap((source) => {
      const single = /^\d{4,6}_(\d{1,3})\.idml$/i.exec(source.name);
      if (single) {
        const page = Number(single[1]);
        return page >= 1 && page <= 999
          ? [{ id: source.id, index: 0, page, label: `${page}면 공용 기본` }]
          : [];
      }
      const match = /^(?:\d{4,6}_)?(\d{1,3})면(?:,(\d{1,3})면)?\.(?:zip|idml)$/i.exec(
        source.name.normalize('NFC'),
      );
      return match
        ? [match[1], ...(match[2] ? [match[2]] : [])].map((page, index) => ({
            id: source.id,
            index,
            page: Number(page),
            label: `${page}면 공용 기본`,
          }))
        : [];
    })
    .sort((a, b) => a.page - b.page);
}
