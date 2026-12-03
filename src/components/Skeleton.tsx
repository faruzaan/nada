export function Skeleton({ className = '' }: { className?: string }) {
  return <div className={`skeleton ${className}`} aria-hidden="true" />;
}

export function CardSkeleton() {
  return (
    <div className="card-skeleton">
      <Skeleton className="card-skeleton__cover" />
      <Skeleton className="card-skeleton__line" />
      <Skeleton className="card-skeleton__line card-skeleton__line--short" />
    </div>
  );
}

export function RowSkeleton({ count = 6 }: { count?: number }) {
  return (
    <div className="row-skeleton">
      {Array.from({ length: count }).map((_, index) => (
        <Skeleton key={index} className="row-skeleton__row" />
      ))}
    </div>
  );
}
