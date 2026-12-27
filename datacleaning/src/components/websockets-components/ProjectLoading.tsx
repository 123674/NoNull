import Link from "next/link";
import LoadingScreen from "@/components/widespread-components/LoadingScreen";

export default function ProjectLoading() {
  return (
    <div className="min-h-screen bg-background-dark font-Inter text-primary-headings-dark">
      <header className="border-b border-border-dark bg-background-dark">
        <nav className="mx-auto flex min-h-16 max-w-6xl items-center px-4 sm:px-8">
          <Link href="/" className="rounded-full bg-background2-dark px-3.5 py-2 text-sm font-semibold tracking-tight text-primary-headings-dark transition hover:bg-border-dark">NoNull</Link>
          <span className="ml-3 text-placeholder-dark">/</span>
          <span className="ml-3 text-sm text-mutedheadings-dark">Dataset workspace</span>
        </nav>
      </header>
      <main className="mx-auto max-w-5xl px-4 pt-3 sm:px-8">
        <LoadingScreen message="Opening your dataset workspace..." />
      </main>
    </div>
  );
}
