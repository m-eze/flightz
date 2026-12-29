import type { Metadata } from "next";
import Link from "next/link";
import Contact from "@/components/Contact";
import { FareMark } from "@/components/Fare";
import { Page } from "@/components/Page";

const title = "How NFlightz works | NFlightz", description = "Where our prices come from, why they can be out of date, and how to book or contact us.";
export const metadata: Metadata = { title, description, alternates: { canonical: "/about" }, openGraph: { title, description, url: "/about" } };

export default function AboutPage() {
  return (
    <Page title="How NFlightz works" sub="Booking, prices and how to reach us.">
      <div className="prose">
        <section>
          <h2>Booking</h2>
          <p>We put flights from Nigerian airlines on one page so you can compare them. We don&apos;t sell tickets. When you pick a flight, we send you to the airline&apos;s website and you pay them. We don&apos;t add a fee.</p>
          <p>If you need to change your flight, get a refund or ask about bags, talk to the airline. They have your booking and we can&apos;t see it.</p>
        </section>

        <section id="prices">
          <h2>Prices</h2>
          <p>Look for the mark next to a fare. It tells you where we got it.</p>
          <dl className="marks">
            <div><dt><FareMark confirmed />Airline&apos;s own fare</dt><dd>This came from the airline&apos;s website. We check United Nigeria, ValueJet, Max Air and Rano Air when you search, and Enugu Air once a day.</dd></div>
            <div><dt><FareMark confirmed={false} />Google estimate</dt><dd>This came from Google Flights in US dollars and we converted it to naira. The airline&apos;s price may be different, and sometimes it&apos;s higher.</dd></div>
          </dl>
          <p>If a flight has no fare, we couldn&apos;t find one. We&apos;d rather tell you that than guess.</p>
        </section>

        <section>
          <h2>Why a fare might be out of date</h2>
          <p>If somebody searched the same route and day in the last six hours, you may get the fares they got. The home page and route pages go back further, up to a week, so some of those fares will be gone. Search the day you want to get a newer price.</p>
          <p>Cheap seats go quickly. The price on the airline&apos;s site when you pay is the one that counts.</p>
        </section>

        <section>
          <h2>Which flights come first</h2>
          <p>The cheapest, unless you sort by departure time or flight length. Airlines can&apos;t pay us to move up the list. If we ever run ads, they&apos;ll be kept out of the results and marked &ldquo;Sponsored&rdquo;.</p>
          <p>The deals on this site are the airlines&apos; own. You get the discount from them when you book, so we don&apos;t take it off the fares you see here.</p>
        </section>

        <section>
          <h2>Who we are</h2>
          <p>NFlightz is independent. We&apos;re not an airline or a travel agent, and we&apos;re not affiliated with or endorsed by Google or any airline on this site. Airline names and logos belong to the airlines. We show them so you can tell whose flight it is.</p>
        </section>

        <section id="contact">
          <h2>Contact us</h2>
          <p>If a fare is wrong or a flight is missing, please tell us. It helps to have the route, the date and the flight number.</p>
          <p><Contact /></p>
          <p>For anything to do with a booking, you&apos;ll need to contact the airline.</p>
        </section>
        <p><Link className="textlink" href="/privacy">What we do with your information</Link></p>
      </div>
    </Page>
  );
}
