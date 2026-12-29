import type { Metadata } from "next";
import Link from "next/link";
import Contact from "@/components/Contact";
import { FareMark } from "@/components/Fare";
import { Page } from "@/components/Page";

const title = "How NFlightz works | NFlightz", description = "Where our fares come from, how fresh they are, and who sells you the ticket.";
export const metadata: Metadata = { title, description, alternates: { canonical: "/about" }, openGraph: { title, description, url: "/about" } };

export default function AboutPage() {
  return (
    <Page title="How NFlightz works" sub="Where our fares come from, how fresh they are, and who sells you the ticket.">
      <div className="prose">
        <section>
          <h2>We compare, the airline sells</h2>
          <p>NFlightz searches Nigerian domestic flights and shows them side by side. When you pick one, we send you to the airline&apos;s own website to book. We don&apos;t sell tickets, take payments or add a fee.</p>
          <p>Your ticket is between you and the airline, so ask them about changes, refunds, bags and check-in.</p>
        </section>

        <section id="prices">
          <h2>Where the prices come from</h2>
          <p>Every fare carries one of two marks:</p>
          <dl className="marks">
            <div><dt><FareMark confirmed />Airline&apos;s own fare</dt><dd>We read it from the airline&apos;s own website. We ask United Nigeria, ValueJet, Max Air and Rano Air when you search, and check Enugu Air once a day.</dd></div>
            <div><dt><FareMark confirmed={false} />Google estimate</dt><dd>We got it from Google Flights and changed it from US dollars to naira. The airline may charge more or less.</dd></div>
          </dl>
          <p>If we don&apos;t have a real fare for a flight, we say so. We never fill the gap with a guess.</p>
        </section>

        <section>
          <h2>How fresh they are</h2>
          <p>A search can reuse answers up to six hours old. The home page and route pages show the lowest fares found over the past week, so a fare there may have gone. Search the day to check it again.</p>
          <p>Fares change quickly and cheap seats sell out. The price on the airline&apos;s site when you pay is the one that counts.</p>
        </section>

        <section>
          <h2>How we order flights</h2>
          <p>By price, time or length, whichever you choose. No airline can pay to move up that list. If we ever show a paid spot, it will sit apart from the results and say &ldquo;Sponsored&rdquo;.</p>
          <p>Airline deals are offers the airlines run themselves. We never take a discount off the fares we show, because the airline applies it.</p>
        </section>

        <section>
          <h2>Who we are</h2>
          <p>NFlightz is an independent comparison site. We aren&apos;t an airline or a travel agent, and we aren&apos;t affiliated with or endorsed by the airlines shown here or by Google. Airline names and logos belong to their owners and are here only to show whose flight it is.</p>
        </section>

        <section id="contact">
          <h2>Contact us</h2>
          <p>Seen a wrong fare or a missing flight? Tell us the route, the date and the flight number.</p>
          <p><Contact /></p>
          <p>We can&apos;t see or change airline bookings, so contact the airline about those.</p>
        </section>
        <p><Link className="textlink" href="/privacy">How we handle your information</Link></p>
      </div>
    </Page>
  );
}
