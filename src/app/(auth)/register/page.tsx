import Link from "next/link";
import { Panel } from "@/components/ui/panel";
import { Button } from "@/components/ui/button";

export default function RegisterPage() {
  return (
    <Panel title="Register" className="w-full max-w-sm">
      <form className="flex flex-col gap-3">
        <label className="flex flex-col gap-1">
          <span>Name</span>
          <input type="text" name="name" required />
        </label>
        <label className="flex flex-col gap-1">
          <span>Email</span>
          <input type="email" name="email" required />
        </label>
        <label className="flex flex-col gap-1">
          <span>Password</span>
          <input type="password" name="password" required />
        </label>
        <div className="flex justify-between items-center pt-2">
          <Link href="/login" className="text-accent underline">
            Already have an account?
          </Link>
          <Button type="submit">Register</Button>
        </div>
      </form>
    </Panel>
  );
}
