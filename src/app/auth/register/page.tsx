"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Gate, Notice } from "@/components/Page";

export default function RegisterPage() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);

    if (password.length < 6) {
      setError("Use at least 6 characters for your password.");
      setLoading(false);
      return;
    }

    const res = await fetch("/api/auth/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, email, password }),
    });

    const data = await res.json();

    if (data.error) {
      setError(data.error);
      setLoading(false);
    } else {
      router.push("/auth/login?registered=true");
    }
  };

  return (
    <Gate title="Create an account" sub="All we need is a name, an email and a password.">
      {error && <Notice tone="bad">{error}</Notice>}
      <form onSubmit={handleSubmit} className="form">
        <label><span>Name</span><input className="field" type="text" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} required /></label>
        <label><span>Email</span><input className="field" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required /></label>
        <label><span>Password</span><input className="field" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} required /><small>At least 6 characters</small></label>
        <button type="submit" className="bk hotgo" disabled={loading}>{loading ? "Creating account" : "Create account"}</button>
      </form>
      <p className="meta" style={{ marginTop: 14 }}>We only use these to sign you in. <Link className="textlink" href="/privacy">What we do with your information</Link></p>
      <p className="swapto">Already have an account? <Link className="textlink" href="/auth/login">Sign in</Link></p>
    </Gate>
  );
}
