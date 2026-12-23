import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";

export default function HomePage() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-6 p-4 text-center">
      <h1 className="text-3xl font-semibold">InvoiceFlow</h1>
      <p className="text-muted-foreground">
        Clients, projects, time and invoices in one place.
      </p>
      <div className="flex gap-3">
        <Link href="/sign-up" className={buttonVariants({ size: "lg" })}>
          Create an account
        </Link>
        <Link
          href="/sign-in"
          className={buttonVariants({ size: "lg", variant: "outline" })}
        >
          Sign in
        </Link>
      </div>
    </main>
  );
}
