"use client";

import { useTransition } from "react";
import { Button } from "@/components/ui/Button";
import { restoreAlbumAction } from "@/server/album-actions";

export function RestoreButton({ albumId }: { albumId: string }) {
  const [pending, start] = useTransition();
  return (
    <Button
      size="sm"
      variant="secondary"
      disabled={pending}
      onClick={() => start(() => restoreAlbumAction(albumId))}
    >
      Restore
    </Button>
  );
}
