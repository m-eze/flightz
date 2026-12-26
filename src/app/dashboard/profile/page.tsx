"use client";

import Link from "next/link";
import { useSession } from "next-auth/react";
import { useState } from "react";
import { Loading, Notice, Page } from "@/components/Page";
import { ON_SITE_BOOKING } from "@/lib/booking";

export default function ProfilePage() {
  const { data: session, status } = useSession();
  if (status === "loading" && !session) return <Page title="My profile"><Loading what="profile" /></Page>;
  if (!session?.user) {
    return <Page title="My profile"><div className="empty"><h2>You&apos;re signed out</h2><p>Sign in to see your profile.</p><Link className="bk" href="/auth/login">Sign in</Link></div></Page>;
  }
  // The form mounts once the account is known, so the name starts filled in.
  return <Profile />;
}

function Profile() {
  const { data: session, update } = useSession();
  const user = session?.user as { name?: string | null; email?: string | null; role?: string } | undefined;
  const [name, setName] = useState(user?.name || "");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setMessage(null);
    try {
      const res = await fetch("/api/user/profile", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name }),
      });
      const data = await res.json();
      if (data.error) setMessage({ ok: false, text: data.error });
      else {
        await update({ ...session, user: { ...session?.user, name } });
        setMessage({ ok: true, text: "Your name is saved." });
      }
    } catch {
      setMessage({ ok: false, text: "We couldn't save that. Try again." });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Page title="My profile" sub={user?.email}>
      {message && <Notice tone={message.ok ? "good" : "bad"}>{message.text}</Notice>}
      <form onSubmit={handleSave} className="panel slim form">
        <label><span>Name</span><input className="field" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} /></label>
        <label><span>Email</span><input className="field" type="email" value={user?.email || ""} disabled /><small>You can&apos;t change your email.</small></label>
        <label><span>Account type</span><input className="field" value={user?.role === "admin" ? "Admin" : "Traveller"} disabled /></label>
        <div className="acts"><button type="submit" className="bk" disabled={saving}>{saving ? "Saving" : "Save name"}</button></div>
      </form>
      {(ON_SITE_BOOKING || user?.role === "admin") && (
        <div className="acts">
          {ON_SITE_BOOKING && <Link className="bk quiet" href="/dashboard">My bookings</Link>}
          {user?.role === "admin" && <Link className="bk quiet" href="/admin">Admin</Link>}
        </div>
      )}
    </Page>
  );
}
