import marker from "@/assets/marker.svg";
import { cn } from "@/lib/utils";

export function Brand({ className }: { className?: string }) {
  return (
    <div className={cn("flex h-9 items-center", className)}>
      <img src={marker} alt="Marker" className="h-7 w-auto" />
    </div>
  );
}
