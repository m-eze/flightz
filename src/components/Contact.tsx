import { CONTACT_EMAIL } from "@/lib/site";

/** Our email address as a link, or a plain line until there is one. */
export default function Contact() {
  return CONTACT_EMAIL ? <a className="textlink" href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a> : <>We&apos;re setting up a contact address and will add it here.</>;
}
