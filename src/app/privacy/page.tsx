import type { Metadata } from "next";
import Link from "next/link";
import Contact from "@/components/Contact";
import { Page } from "@/components/Page";

// Describes what the code really does. Update it when that changes: accounts (api/auth), counting (api/count),
// the visitor limit (flight-providers/google-budget.ts), or a new outside service.
const title = "Privacy | NFlightz", description = "What NFlightz collects, why, and how to have it removed.";
export const metadata: Metadata = { title, description, alternates: { canonical: "/privacy" }, openGraph: { title, description, url: "/privacy" } };

export default function PrivacyPage() {
  return (
    <Page title="Privacy" sub="You can search without an account, and we don't ask who you are. Last updated 28 December 2026.">
      <div className="prose">
        <section>
          <h2>When you search</h2>
          <p>We pass the cities and date to Google Flights through a company called SerpApi. We pass them to the airlines too, along with the number of travellers. We don&apos;t tell any of them who you are.</p>
          <p>We keep a daily count of how often each route is searched and each airline&apos;s site is opened, and how often people see, copy or open a deal. These are just totals. There&apos;s no name, IP address, device or travel date attached.</p>
          <p>We also look at your IP address, so that one person can&apos;t use up all our live searches. It&apos;s held in memory for a short time and never saved in our database. Vercel, the company that hosts the site, handles it as well to deliver pages and keep the site secure.</p>
        </section>

        <section>
          <h2>If you create an account</h2>
          <p>You don&apos;t need one to search or book. If you do sign up, we store your name, your email address and your password. The password is scrambled (hashed) first, so we can&apos;t read it. We use these to sign you in, and we keep them until you ask us to delete your account.</p>
        </section>

        <section>
          <h2>Cookies</h2>
          <p>The only cookies we set are for signing in and keeping that secure. You may get them even if you never sign in. We don&apos;t use advertising or tracking cookies.</p>
        </section>

        <section>
          <h2>Other companies</h2>
          <p>Vercel hosts the site and Neon runs our database. The database is in the United States, so if you have an account, that&apos;s where your details are kept.</p>
          <p>Once you open an airline&apos;s site or Google, their privacy rules apply. Some of the airline logos you see here load from Google, which means Google can see your IP address.</p>
          <p>We don&apos;t sell your information.</p>
        </section>

        <section>
          <h2>Our legal reasons</h2>
          <p>We use your account details because you asked us for an account. We use IP addresses and daily totals because we have a legitimate interest in keeping the site running and knowing which routes people want.</p>
        </section>

        <section>
          <h2>Your rights</h2>
          <p>The Nigeria Data Protection Act lets you ask for a copy of the information we have about you. You can also have it corrected or deleted, or object to how we use it. You can change your name yourself on your profile page.</p>
          <p>For anything else, email us: <Contact /></p>
          <p>If you&apos;re not happy with our answer, you can complain to the Nigeria Data Protection Commission.</p>
        </section>

        <p><Link className="textlink" href="/about">How NFlightz works</Link></p>
      </div>
    </Page>
  );
}
