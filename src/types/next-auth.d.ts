import type { DefaultSession } from "next-auth";

// What auth.ts adds to the signed-in user.
declare module "next-auth" {
  interface Session { user: { id: string; role: string } & DefaultSession["user"] }
}
