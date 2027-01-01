/**
 * Page entrance (ADR-009): a short fade and 4px rise on each navigation, CSS only, skipped under
 * prefers-reduced-motion. A template (unlike a layout) is re-created on navigation, so it replays.
 */
export default function SignedInTemplate({ children }: { children: React.ReactNode }) {
  return (
    <div className="duration-200 ease-out motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-bottom-1">
      {children}
    </div>
  );
}
