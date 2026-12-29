import { useState } from "react";
import { useNavigate } from "react-router";
import { trpc } from "@/providers/trpc";
import { useTranslation } from "react-i18next";
import { useLabels } from "@/lib/labels";
import type { FemaleDisplay, TreeRole, TreeVisibility } from "@contracts/constants";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Eye } from "lucide-react";
import { toast } from "sonner";

type Props = {
  treeId: number;
  open: boolean;
  onOpenChange: (o: boolean) => void;
  tree: {
    name: string;
    tribe: string | null;
    region: string | null;
    description: string | null;
    visibility: TreeVisibility;
    femaleDisplay: FemaleDisplay;
    hideLiving: boolean;
  };
  myRole: TreeRole;
};

export default function TreeSettingsDialog({
  treeId,
  open,
  onOpenChange,
  tree,
  myRole,
}: Props) {
  const utils = trpc.useUtils();
  const navigate = useNavigate();
  const { t } = useTranslation();
  const L = useLabels();
  const [name, setName] = useState(tree.name);
  const [tribe, setTribe] = useState(tree.tribe ?? "");
  const [region, setRegion] = useState(tree.region ?? "");
  const [description, setDescription] = useState(tree.description ?? "");
  const [visibility, setVisibility] = useState<TreeVisibility>(tree.visibility);
  const [femaleDisplay, setFemaleDisplay] = useState<FemaleDisplay>(tree.femaleDisplay);
  const [hideLiving, setHideLiving] = useState(tree.hideLiving);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);

  const updateMut = trpc.tree.update.useMutation({
    onSuccess: async () => {
      toast.success(t("settings.saved"));
      await utils.tree.get.invalidate({ id: treeId });
      onOpenChange(false);
    },
    onError: (e) => toast.error(e.message),
  });

  const deleteMut = trpc.tree.remove.useMutation({
    onSuccess: async () => {
      toast.success(t("settings.deleted"));
      await utils.tree.listMine.invalidate();
      navigate("/dashboard");
    },
    onError: (e) => toast.error(e.message),
  });

  const dedupeMut = trpc.person.removeDuplicates.useMutation({
    onSuccess: async (res) => {
      toast.success(
        t("settings.removeDuplicatesDone", {
          removed: res.removed,
          kept: res.kept,
        }),
      );
      await utils.person.list.invalidate({ treeId });
      await utils.tree.get.invalidate({ id: treeId });
    },
    onError: (e) => toast.error(e.message),
  });

  const clearMut = trpc.person.clearAll.useMutation({
    onSuccess: async (res) => {
      toast.success(t("settings.clearPeopleDone", { cleared: res.cleared }));
      setConfirmClear(false);
      await utils.person.list.invalidate({ treeId });
      await utils.tree.get.invalidate({ id: treeId });
    },
    onError: (e) => toast.error(e.message),
  });

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="sm:max-w-lg max-h-[90vh] overflow-y-auto w-[calc(100%-1.5rem)]">
          <DialogHeader className="text-start pe-8">
            <DialogTitle className="font-display text-xl">{t("settings.title")}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label>{t("settings.name")}</Label>
              <Input value={name} onChange={(e) => setName(e.target.value)} />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-2">
                <Label>{t("settings.tribe")}</Label>
                <Input value={tribe} onChange={(e) => setTribe(e.target.value)} />
              </div>
              <div className="space-y-2">
                <Label>{t("settings.region")}</Label>
                <Input value={region} onChange={(e) => setRegion(e.target.value)} />
              </div>
            </div>
            <div className="space-y-2">
              <Label>{t("settings.desc")}</Label>
              <Textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={2} />
            </div>

            <div className="rounded-xl border p-4 space-y-4">
              <p className="font-bold text-sm flex items-center gap-2">
                <Eye className="h-4 w-4 text-primary" /> {t("settings.privacyTitle")}
              </p>
              <div className="space-y-2">
                <Label>{t("settings.whoSees")}</Label>
                <Select value={visibility} onValueChange={(v) => setVisibility(v as TreeVisibility)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {(Object.keys(L.visibility) as TreeVisibility[]).map((k) => (
                      <SelectItem key={k} value={k}>
                        {L.visibility[k]} {t("common.emDash")}{" "}
                        {L.visibilityDescriptions[k]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>{t("settings.femaleNames")}</Label>
                <Select value={femaleDisplay} onValueChange={(v) => setFemaleDisplay(v as FemaleDisplay)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {(Object.keys(L.femaleDisplay) as FemaleDisplay[]).map((k) => (
                      <SelectItem key={k} value={k}>{L.femaleDisplay[k]}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="flex items-center justify-between rounded-lg border p-3">
                <Label>{t("settings.hideLiving")}</Label>
                <Switch checked={hideLiving} onCheckedChange={setHideLiving} />
              </div>
            </div>

            {(myRole === "owner" || myRole === "admin") && (
              <div className="rounded-xl border border-amber-500/40 p-4 space-y-3">
                <p className="font-bold text-sm">{t("settings.removeDuplicates")}</p>
                <p className="text-xs text-muted-foreground">
                  {t("settings.removeDuplicatesHint")}
                </p>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={dedupeMut.isPending}
                  onClick={() => dedupeMut.mutate({ treeId })}
                >
                  {dedupeMut.isPending
                    ? t("common.saving")
                    : t("settings.removeDuplicates")}
                </Button>
              </div>
            )}

            {myRole === "owner" && (
              <div className="rounded-xl border border-destructive/40 p-4 space-y-3">
                <p className="font-bold text-sm text-destructive mb-2">{t("settings.danger")}</p>
                <div className="space-y-2">
                  <p className="text-xs text-muted-foreground">{t("settings.clearPeopleHint")}</p>
                  <Button
                    variant="outline"
                    size="sm"
                    className="border-destructive/50 text-destructive"
                    onClick={() => setConfirmClear(true)}
                  >
                    {t("settings.clearPeople")}
                  </Button>
                </div>
                <Button variant="destructive" size="sm" onClick={() => setConfirmDelete(true)}>
                  {t("settings.deleteTree")}
                </Button>
              </div>
            )}
          </div>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => onOpenChange(false)}>{t("common.cancel")}</Button>
            <Button
              onClick={() =>
                updateMut.mutate({
                  id: treeId,
                  name: name.trim(),
                  tribe: tribe.trim() || null,
                  region: region.trim() || null,
                  description: description.trim() || null,
                  visibility,
                  femaleDisplay,
                  hideLiving,
                })
              }
              disabled={!name.trim() || updateMut.isPending}
            >
              {updateMut.isPending ? t("common.saving") : t("common.save")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={confirmClear} onOpenChange={setConfirmClear}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("settings.clearPeopleTitle")}</AlertDialogTitle>
            <AlertDialogDescription>{t("settings.clearPeopleBody")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="gap-2">
            <AlertDialogCancel>{t("common.goBack")}</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => clearMut.mutate({ treeId })}
            >
              {t("settings.clearPeopleConfirm")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={confirmDelete} onOpenChange={setConfirmDelete}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("settings.deleteTreeTitle")}</AlertDialogTitle>
            <AlertDialogDescription>{t("settings.deleteTreeBody")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="gap-2">
            <AlertDialogCancel>{t("common.goBack")}</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => deleteMut.mutate({ id: treeId })}
            >
              {t("settings.deleteTreeConfirm")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
