import { GOOGLE_SIGN_IN } from "@/lib/auth";
import LoginForm from "./LoginForm";

export default function LoginPage() {
  return <LoginForm google={GOOGLE_SIGN_IN} />;
}
