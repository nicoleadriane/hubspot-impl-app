import Link from "next/link";
import { Panel } from "@/components/ui/panel";
import { Button } from "@/components/ui/button";

export default function LoginPage() {
  return (
    <Panel title="Log in" className="w-full max-w-sm">
      <form className="flex flex-col gap-3">
        <label className="flex flex-col gap-1">
          <span>Email</span>
          <input type="email" name="email" required />
        </label>
        <label className="flex flex-col gap-1">
          <span>Password</span>
          <input type="password" name="password" required />
        </label>
        <div className="flex justify-between items-center pt-2">
          <Link href="/register" className="text-accent underline">
            Create account
          </Link>
          <Button type="submit">Log in</Button>
        </div>
      </form>
    </Panel>
  );
}
