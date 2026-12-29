import { useState } from "react";
import { useNavigate } from "react-router";
import { Bell } from "lucide-react";
import { useTranslation } from "react-i18next";
import { trpc } from "@/providers/trpc";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

const SEEN_KEY = "nasab.inboxSeenAt";

function readSeenAt(): number {
  try {
    return Number(localStorage.getItem(SEEN_KEY) || "0") || 0;
  } catch {
    return 0;
  }
}

export default function NotificationBell() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const inbox = trpc.user.inbox.useQuery(undefined, {
    refetchInterval: 60_000,
  });
  const [seenAt, setSeenAt] = useState(readSeenAt);

  const unread =
    (inbox.data?.invites.length ?? 0) +
    (inbox.data?.events ?? []).filter(
      (event) => new Date(event.createdAt).getTime() > seenAt,
    ).length;

  const markSeen = () => {
    const next = Date.now();
    setSeenAt(next);
    try {
      localStorage.setItem(SEEN_KEY, String(next));
    } catch {
      /* ignore */
    }
  };

  const locale = i18n.language?.startsWith("en") ? "en-GB" : "ar";

  return (
    <DropdownMenu
      onOpenChange={(open) => {
        if (open) markSeen();
      }}
    >
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="sm"
          className="relative px-2"
          title={t("nav.notifications")}
        >
          <Bell className="h-4 w-4" />
          {unread > 0 ? (
            <span className="absolute -top-0.5 -end-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-bold text-primary-foreground">
              {unread > 9 ? "9+" : unread}
            </span>
          ) : null}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-80">
        <DropdownMenuLabel>{t("nav.notifications")}</DropdownMenuLabel>
        <DropdownMenuSeparator />
        {(inbox.data?.invites.length ?? 0) === 0 &&
        (inbox.data?.events.length ?? 0) === 0 ? (
          <p className="px-2 py-3 text-sm text-muted-foreground">
            {t("inbox.empty")}
          </p>
        ) : null}
        {(inbox.data?.invites ?? []).map((invite) => (
          <DropdownMenuItem
            key={invite.token}
            className="flex flex-col items-start gap-0.5"
            onClick={() => navigate(`/invite/${invite.token}`)}
          >
            <span className="font-medium">
              {t("inbox.invite", { tree: invite.treeName })}
            </span>
            <span className="text-xs text-muted-foreground">
              {t(`roles.${invite.role}`)}
            </span>
          </DropdownMenuItem>
        ))}
        {(inbox.data?.events ?? []).map((event) => (
          <DropdownMenuItem
            key={event.id}
            className="flex flex-col items-start gap-0.5"
            onClick={() => navigate(`/trees/${event.treeId}`)}
          >
            <span className="font-medium truncate max-w-full">
              {event.details || event.action}
            </span>
            <span className="text-xs text-muted-foreground">
              {event.treeName} ·{" "}
              {new Date(event.createdAt).toLocaleString(locale)}
            </span>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
