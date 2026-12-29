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
    <Page title="Privacy" sub="You can search without an account or giving your name. Last updated 28 December 2026.">
      <div className="prose">
        <section>
          <h2>When you search</h2>
          <ul>
            <li><b>Your search.</b> To find flights we send the cities and date to Google Flights, through a service called SerpApi. Airlines&apos; websites get those and the number of travellers. We don&apos;t send who you are.</li>
            <li><b>Totals.</b> We count how often each route is searched and each airline&apos;s site is opened, and how often deals are seen, copied or opened. These are daily totals. They don&apos;t include your name, IP address, device or travel date.</li>
            <li><b>Your IP address.</b> We hold it in memory for a short time so that one visitor can&apos;t use up everyone&apos;s live searches. We don&apos;t save it in our database. Our hosting company, Vercel, also handles it to deliver the site and keep it secure.</li>
          </ul>
        </section>

        <section>
          <h2>If you create an account</h2>
          <p>You don&apos;t need one to search or book. If you make one, we keep your name, your email address and a scrambled (hashed) copy of your password that we can&apos;t read. We use them to sign you in, and keep them until you ask us to delete the account.</p>
        </section>

        <section>
          <h2>Cookies</h2>
          <p>We use only the cookies that make sign-in work and keep it secure. There are no advertising or tracking cookies.</p>
        </section>

        <section>
          <h2>Other companies</h2>
          <ul>
            <li><b>Vercel</b> runs the site and <b>Neon</b> stores our database. Our database is in the United States, so account details are kept outside Nigeria.</li>
            <li><b>Airlines and Google</b> have their own privacy rules, which apply once you open their sites. Some airline logos load from Google, which can then see your IP address.</li>
          </ul>
          <p>We don&apos;t sell your information.</p>
        </section>

        <section>
          <h2>Why we&apos;re allowed to</h2>
          <p>We use account details to give you the account you asked for. We use IP addresses and totals because we have a legitimate interest in keeping the site running and learning which routes matter.</p>
        </section>

        <section>
          <h2>Your rights</h2>
          <p>Under the Nigeria Data Protection Act you can ask for a copy of your information, have it corrected or deleted, or object to how we use it. You can change your name yourself on your profile page.</p>
          <p>To ask for anything else: <Contact /></p>
          <p>If you&apos;re unhappy with our answer, you can complain to the Nigeria Data Protection Commission.</p>
        </section>

        <p><Link className="textlink" href="/about">How NFlightz works</Link></p>
      </div>
    </Page>
  );
}
