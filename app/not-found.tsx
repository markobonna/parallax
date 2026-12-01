import Link from "next/link";

export default function NotFound() {
  return (
    <section className="px-5 py-24 sm:px-10">
      <p className="text-sm font-semibold uppercase tracking-widest text-ember">
        404
      </p>
      <h1 className="mt-2 font-serif text-5xl">No result here.</h1>
      <p className="mt-3 max-w-md text-ink-soft">
        That share link never finished a check, or its result has expired.
      </p>
      <Link
        href="/"
        className="mt-6 inline-block rounded-full bg-primary px-5 py-3 text-sm font-bold text-primary-foreground hover:bg-ember-soft"
      >
        Back to Parallax Live
      </Link>
    </section>
  );
}
