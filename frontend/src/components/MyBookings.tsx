import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { CalendarX2, Search } from "lucide-react";
import { apiPost } from "@/lib/api";
import { LAST_EMAIL_KEY, errorMessage, formatDateBR, type Booking, type Message } from "@/lib/types";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

export default function MyBookings() {
  const qc = useQueryClient();
  const [email, setEmail] = useState(() => localStorage.getItem(LAST_EMAIL_KEY) ?? "");
  const [lookupPin, setLookupPin] = useState("");
  // Credentials of the last successful lookup (kept in memory only, never persisted).
  const [creds, setCreds] = useState<{ email: string; pin: string } | null>(null);
  const [target, setTarget] = useState<Booking | null>(null);
  const [pin, setPin] = useState("");

  const lookup = useMutation({
    mutationFn: (c: { email: string; pin: string }) => apiPost<Booking[]>("/bookings/mine", c),
    onSuccess: (_list, c) => setCreds(c),
    onError: (e) => {
      setCreds(null);
      toast.error(errorMessage(e));
    },
  });

  const cancel = useMutation({
    mutationFn: (b: Booking) => apiPost<Message>(`/bookings/${b.id}/cancel`, { email: creds?.email ?? "", pin }),
    onSuccess: (r) => {
      toast.success(r.message);
      setTarget(null);
      setPin("");
      if (creds) lookup.mutate(creds);
      qc.invalidateQueries({ queryKey: ["availability"] });
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const list = creds && !lookup.isError ? lookup.data : undefined;

  return (
    <div className="space-y-6 rise-in">
      <Card>
        <CardHeader>
          <CardTitle className="font-heading text-2xl">Meus agendamentos</CardTitle>
          <CardDescription>Consulte seus horários futuros e cancele usando sua senha de 4 números.</CardDescription>
        </CardHeader>
        <CardContent>
          <form
            className="flex flex-col sm:flex-row gap-3 sm:items-end"
            onSubmit={(e) => {
              e.preventDefault();
              lookup.mutate({ email: email.trim().toLowerCase(), pin: lookupPin });
            }}
          >
            <div className="flex-1 space-y-1.5">
              <Label htmlFor="mb-email">E-mail institucional</Label>
              <Input id="mb-email" type="email" data-testid="my-bookings-email-input" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="nome@edu.montesclaros.mg.gov.br" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="mb-pin">Senha de 4 números</Label>
              <Input id="mb-pin" type="password" inputMode="numeric" maxLength={4} data-testid="my-bookings-pin-input" value={lookupPin} onChange={(e) => setLookupPin(e.target.value.replace(/\D/g, ""))} className="font-mono tracking-[0.5em] sm:w-36" />
            </div>
            <Button type="submit" className="h-9" disabled={!email.trim() || lookupPin.length !== 4 || lookup.isPending} data-testid="my-bookings-search-button">
              <Search className="size-4" /> Buscar
            </Button>
          </form>
        </CardContent>
      </Card>

      {(creds || lookup.isPending) && (
        <div className="space-y-3" data-testid="my-bookings-list">
          {lookup.isPending && !list && <p className="text-sm text-muted-foreground">Carregando...</p>}
          {list && list.length === 0 && (
            <div className="flex items-center gap-3 rounded-xl border border-dashed p-6 text-muted-foreground" data-testid="my-bookings-empty">
              <CalendarX2 className="size-5" /> Nenhum agendamento futuro para este e-mail.
            </div>
          )}
          {list?.map((b) => (
              <div key={b.id} className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border bg-card p-4 hover:shadow-sm transition-shadow" data-testid={`my-booking-${b.id}`}>
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="secondary">{b.resource_label}</Badge>
                    <span className="text-sm font-medium capitalize">{formatDateBR(b.date)}</span>
                  </div>
                  <p className="text-sm">
                    {b.shift_label} · {b.slot_label}
                  </p>
                  <p className="text-xs text-muted-foreground">{b.turma ? `Turma: ${b.turma}` : `${b.quantidade} tablets`}</p>
                </div>
                <Button variant="outline" className="text-destructive" onClick={() => setTarget(b)} data-testid={`my-booking-cancel-button-${b.id}`}>
                  Cancelar
                </Button>
              </div>
            ))}
        </div>
      )}

      <Dialog open={!!target} onOpenChange={(o) => !o && setTarget(null)}>
        <DialogContent data-testid="cancel-dialog">
          <DialogHeader>
            <DialogTitle>Cancelar agendamento</DialogTitle>
            <DialogDescription>
              {target && `${target.resource_label} · ${formatDateBR(target.date)} · ${target.shift_label} · ${target.slot_label}`}
            </DialogDescription>
          </DialogHeader>
          <form
            className="space-y-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (target) cancel.mutate(target);
            }}
          >
            <Label htmlFor="cancel-pin">Sua senha de 4 números</Label>
            <Input id="cancel-pin" type="password" inputMode="numeric" maxLength={4} data-testid="cancel-pin-input" value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))} className="font-mono tracking-[0.5em]" />
            <DialogFooter className="pt-3">
              <Button type="submit" variant="destructive" disabled={pin.length !== 4 || cancel.isPending} data-testid="cancel-confirm-button">
                {cancel.isPending ? "Cancelando..." : "Confirmar cancelamento"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
