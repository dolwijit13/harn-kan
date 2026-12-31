export default function AppRouteLoading() {
  return (
    <div className="space-y-4 animate-pulse" aria-busy="true" aria-label="กำลังโหลด">
      <div className="h-7 w-36 rounded-xl bg-surface-muted" />
      <div className="h-32 rounded-xl bg-surface-muted" />
      <div className="h-56 rounded-xl bg-surface-muted" />
    </div>
  );
}
