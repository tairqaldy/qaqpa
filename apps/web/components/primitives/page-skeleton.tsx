import { Skeleton } from "@/components/ui/skeleton";

/** Mobile page placeholder while the first response loads. */
export function PageSkeleton() {
  return (
    <div className="mx-auto grid w-full max-w-[440px] gap-3.5 px-4 pt-6" aria-busy="true" aria-label="Loading">
      <Skeleton className="h-6 w-28" />
      <Skeleton className="h-48 rounded-[18px]" />
      <Skeleton className="h-64 rounded-[18px]" />
      <Skeleton className="h-20 rounded-[18px]" />
    </div>
  );
}

/** Shown when a token link doesn't resolve or the API is down. */
export function ErrorCard({ title, body, action }: { title: string; body: string; action?: React.ReactNode }) {
  return (
    <div className="mx-auto grid w-full max-w-[440px] gap-3 px-4 pt-16 text-center">
      <h1 className="font-serif text-4xl">{title}</h1>
      <p className="text-sm text-ink-2">{body}</p>
      {action}
    </div>
  );
}
