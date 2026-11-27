import Link from "next/link";
import { signOutAction } from "@/server/auth/actions";
import { getCurrentUser } from "@/server/auth/session";
import { viewUrl } from "@/server/media-urls";

export function AvatarPlaceholder() {
  return <span aria-hidden className="block size-9 animate-pulse rounded bg-surface-raised" />;
}

/** Reads the session, so it renders inside a <Suspense> boundary in the nav bar. */
export async function UserMenu() {
  const user = await getCurrentUser();
  if (!user) {
    return (
      <Link href="/sign-in" className="text-sm text-text hover:underline">
        Sign in
      </Link>
    );
  }
  const canAdmin = user.role === "OWNER" || user.role === "ADMIN";
  const photo = user.avatarKey ? await viewUrl(user.avatarKey).catch(() => null) : null;
  return (
    <details className="relative">
      <summary
        aria-label={`Account menu for ${user.name}`}
        className="grid size-9 cursor-pointer list-none place-items-center overflow-hidden rounded bg-gradient-to-br from-accent to-primary font-display text-lg text-bg [&::-webkit-details-marker]:hidden"
      >
        {photo ? (
          // eslint-disable-next-line @next/next/no-img-element -- short-lived signed URL, already resized
          <img src={photo} alt="" className="size-full object-cover" />
        ) : (
          user.name.slice(0, 1).toUpperCase()
        )}
      </summary>
      <div className="absolute right-0 mt-2 w-56 rounded bg-surface-raised p-2 text-sm shadow-xl ring-1 ring-white/10">
        <p className="px-2 pt-1 font-semibold">{user.name}</p>
        <p className="truncate px-2 pb-2 text-xs text-text-muted">{user.email}</p>
        <Link href="/profile" className="block rounded px-2 py-2 hover:bg-white/10">
          My profile
        </Link>
        <Link href="/help" className="block rounded px-2 py-2 hover:bg-white/10">
          How it works
        </Link>
        {canAdmin ? (
          <>
            <Link href="/admin/people" className="block rounded px-2 py-2 hover:bg-white/10">
              People and invites
            </Link>
            <Link href="/admin" className="block rounded px-2 py-2 hover:bg-white/10">
              Admin overview
            </Link>
          </>
        ) : null}
        <form action={signOutAction}>
          <button type="submit" className="w-full rounded px-2 py-2 text-left hover:bg-white/10">
            Sign out
          </button>
        </form>
      </div>
    </details>
  );
}
