import { Suspense } from "react";
import { CiteMindApp } from "@/components/CiteMindApp";

export default function HomePage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-zinc-950 text-sm text-zinc-400">
          Loading CiteMind...
        </div>
      }
    >
      <CiteMindApp />
    </Suspense>
  );
}
