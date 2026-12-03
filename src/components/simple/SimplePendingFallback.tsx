export function SimplePendingFallback() {
  return (
    <div
      aria-busy="true"
      aria-label="Loading"
      className="min-h-[100dvh] w-full bg-[#0f0d0e] text-[#f4f1f0]"
    />
  );
}
