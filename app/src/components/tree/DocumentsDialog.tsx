import { useState } from "react";
import { trpc } from "@/providers/trpc";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { PersonPrivacy } from "@contracts/constants";
import { toast } from "sonner";

type Props = {
  treeId: number;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  canEdit: boolean;
};

export default function DocumentsDialog({
  treeId,
  open,
  onOpenChange,
  canEdit,
}: Props) {
  const { t } = useTranslation();
  const utils = trpc.useUtils();
  const listQuery = trpc.document.list.useQuery(
    { treeId },
    { enabled: open && treeId > 0 },
  );
  const [title, setTitle] = useState("");
  const [notes, setNotes] = useState("");
  const [privacy, setPrivacy] = useState<PersonPrivacy>("family");

  const createMut = trpc.document.create.useMutation({
    onSuccess: async () => {
      setTitle("");
      setNotes("");
      await utils.document.list.invalidate({ treeId });
    },
    onError: (e) => toast.error(e.message),
  });
  const removeMut = trpc.document.remove.useMutation({
    onSuccess: async () => {
      await utils.document.list.invalidate({ treeId });
    },
    onError: (e) => toast.error(e.message),
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{t("tree.documents")}</DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          {(listQuery.data ?? []).length === 0 ? (
            <p className="text-sm text-muted-foreground">{t("common.emDash")}</p>
          ) : (
            <ul className="space-y-2">
              {(listQuery.data ?? []).map((doc) => (
                <li key={doc.id} className="rounded-lg border p-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-medium">{doc.title}</p>
                      {doc.notes ? (
                        <p className="text-sm text-muted-foreground mt-1">
                          {doc.notes}
                        </p>
                      ) : null}
                      <p className="text-xs text-muted-foreground mt-1">
                        {doc.privacy}
                      </p>
                    </div>
                    {canEdit ? (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() =>
                          removeMut.mutate({ id: doc.id, treeId })
                        }
                      >
                        {t("members.remove")}
                      </Button>
                    ) : null}
                  </div>
                </li>
              ))}
            </ul>
          )}
          {canEdit ? (
            <div className="space-y-3 border-t pt-3">
              <div className="space-y-1.5">
                <Label>{t("tree.documents")}</Label>
                <Input value={title} onChange={(e) => setTitle(e.target.value)} />
              </div>
              <Textarea
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
              <Select
                value={privacy}
                onValueChange={(v) => setPrivacy(v as PersonPrivacy)}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {(["private", "family", "linked", "public"] as PersonPrivacy[]).map(
                    (level) => (
                      <SelectItem key={level} value={level}>
                        {level}
                      </SelectItem>
                    ),
                  )}
                </SelectContent>
              </Select>
              <Button
                disabled={!title.trim() || createMut.isPending}
                onClick={() =>
                  createMut.mutate({
                    treeId,
                    title: title.trim(),
                    notes: notes.trim() || null,
                    privacy,
                  })
                }
              >
                {t("tree.addPerson")}
              </Button>
            </div>
          ) : null}
        </div>
      </DialogContent>
    </Dialog>
  );
}
