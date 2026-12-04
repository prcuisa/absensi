export default function Loading() {
  return (
    <div className="animate-pulse space-y-4" aria-busy="true" aria-label="Memuat">
      <div className="h-7 w-48 rounded-[8px] bg-surface-muted" />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="h-24 rounded-[14px] bg-surface-muted" />
        ))}
      </div>
      <div className="h-64 rounded-[14px] bg-surface-muted" />
    </div>
  );
}
