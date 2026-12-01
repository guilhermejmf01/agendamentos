import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ptBR } from "date-fns/locale";
import { CalendarPlus, CheckCircle2 } from "lucide-react";
import { apiGet, apiPost } from "@/lib/api";
import {
  errorMessage, formatDateBR, parseISODate, toISODate,
  type AppConfig, type Availability, type BatchBookingCreate, type Booking, type UserOut,
} from "@/lib/types";
import { cn } from "@/lib/utils";
import { Calendar } from "@/components/ui/calendar";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

export default function AdminBatchBooking() {
  const qc = useQueryClient();
  const configQ = useQuery({ queryKey: ["config"], queryFn: () => apiGet<AppConfig>("/config") });
  const usersQ = useQuery({ queryKey: ["admin-users"], queryFn: () => apiGet<UserOut[]>("/admin/users") });
  const config = configQ.data && !configQ.isError ? configQ.data : null;
  const users = usersQ.data && !usersQ.isError ? usersQ.data : [];

  const [userId, setUserId] = useState("");
  const [resource, setResource] = useState("laboratorio");
  const [date, setDate] = useState<string | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [turma, setTurma] = useState("");
  const [qtd, setQtd] = useState("");
  const [done, setDone] = useState<Booking[] | null>(null);

  const res = config?.resources.find((r) => r.id === resource);
  const holidaySet = useMemo(() => new Set((config?.holidays ?? []).map((h) => h.date)), [config]);
  const userLabels = useMemo(() => Object.fromEntries(users.map((u) => [u.id, `${u.name} (${u.email})`])), [users]);
  const resLabels = useMemo(() => Object.fromEntries((config?.resources ?? []).map((r) => [r.id, r.label])), [config]);

  const availQ = useQuery({
    queryKey: ["availability", resource, date],
    queryFn: () => apiGet<Availability>(`/availability?resource=${resource}&date=${date}`),
    enabled: !!date,
  });
  const slots = availQ.data && !availQ.isError ? availQ.data.slots : [];

  const book = useMutation({
    mutationFn: (body: BatchBookingCreate) => apiPost<Booking[]>("/admin/bookings/batch", body),
    onSuccess: (list) => {
      toast.success(`${list.length} horário(s) agendado(s)`);
      setDone(list);
      setSelected(new Set());
      qc.invalidateQueries({ queryKey: ["availability"] });
      qc.invalidateQueries({ queryKey: ["admin-bookings"] });
      qc.invalidateQueries({ queryKey: ["admin-users"] });
    },
    onError: (e) => {
      toast.error(errorMessage(e));
      qc.invalidateQueries({ queryKey: ["availability"] });
    },
  });

  const toggle = (k: string) =>
    setSelected((prev) => {
      const n = new Set(prev);
      if (n.has(k)) n.delete(k);
      else n.add(k);
      return n;
    });

  const extraOk = res?.extra === "turma" ? turma.trim().length > 0 : Number(qtd) >= 1;
  const canSubmit = !!userId && !!date && selected.size > 0 && extraOk && !book.isPending;

  function submit() {
    if (!date) return;
    book.mutate({
      user_id: userId, resource, date,
      slots: [...selected].map((k) => {
        const [shift, slot] = k.split("|");
        return { shift, slot };
      }),
      turma: res?.extra === "turma" ? turma : null,
      quantidade: res?.extra === "quantidade" ? Number(qtd) : null,
    });
  }

  return (
    <Card data-testid="admin-batch-booking">
      <CardHeader>
        <CardTitle className="font-heading text-xl flex items-center gap-2"><CalendarPlus className="size-5 text-primary" /> Agendar vários horários</CardTitle>
        <CardDescription>
          Reserve vários horários de uma vez em nome de um usuário cadastrado. Sem a regra das 24h; valem os dias úteis e o limite de 60 dias úteis. O usuário recebe um e-mail de confirmação.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <Label>Usuário</Label>
            <Select value={userId} onValueChange={setUserId}>
              <SelectTrigger className="w-full" data-testid="batch-user-select">
                <SelectValue>{(v) => (v ? userLabels[v as string] : "Selecione o professor/supervisor/direção")}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                {users.map((u) => <SelectItem key={u.id} value={u.id}>{u.name} ({u.email})</SelectItem>)}
              </SelectContent>
            </Select>
            {usersQ.isSuccess && users.length === 0 && <p className="text-xs text-muted-foreground">Nenhum usuário cadastrado. Crie um na aba “Usuários”.</p>}
          </div>
          <div className="space-y-1.5">
            <Label>Recurso</Label>
            <Select value={resource} onValueChange={(v) => { setResource(v); setSelected(new Set()); setDone(null); }}>
              <SelectTrigger className="w-full" data-testid="batch-resource-select"><SelectValue>{(v) => resLabels[v as string] ?? ""}</SelectValue></SelectTrigger>
              <SelectContent>
                {(config?.resources ?? []).map((r) => <SelectItem key={r.id} value={r.id}>{r.label}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-4">
            <Card className="p-2" data-testid="batch-calendar">
              {config && (
                <Calendar
                  mode="single"
                  locale={ptBR}
                  selected={date ? parseISODate(date) : undefined}
                  onSelect={(d) => { if (d) { setDate(toISODate(d)); setSelected(new Set()); setDone(null); } }}
                  defaultMonth={parseISODate(config.today)}
                  startMonth={parseISODate(config.today)}
                  endMonth={parseISODate(config.max_date)}
                  disabled={[
                    { before: parseISODate(config.today) },
                    { after: parseISODate(config.max_date) },
                    { dayOfWeek: [0, 6] },
                    (d: Date) => holidaySet.has(toISODate(d)),
                  ]}
                  className="w-full [--cell-size:2.3rem]"
                />
              )}
            </Card>
          </div>

          <div className="lg:col-span-8 space-y-4">
            <p className="font-medium" data-testid="batch-selected-date">
              {date ? <span className="capitalize">{formatDateBR(date)}</span> : "Selecione um dia no calendário"}
            </p>
            {date && (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4" data-testid="batch-slot-list">
                {(config?.shifts ?? []).map((shift) => (
                  <div key={shift.id} className="rounded-xl border p-3 space-y-2">
                    <p className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">{shift.label}</p>
                    {slots.filter((s) => s.shift === shift.id).map((s) => {
                      const k = `${s.shift}|${s.slot}`;
                      const disabled = s.status === "ocupado" || s.started;
                      return (
                        <label
                          key={k}
                          className={cn(
                            "flex items-start gap-2 rounded-lg px-2 py-1.5 text-sm transition-colors",
                            disabled ? "opacity-60 cursor-not-allowed" : "cursor-pointer hover:bg-accent",
                            selected.has(k) && "bg-accent",
                          )}
                        >
                          <Checkbox checked={selected.has(k)} disabled={disabled} onCheckedChange={() => toggle(k)} data-testid={`batch-slot-${s.slot}`} />
                          <span>
                            {s.label}
                            {s.status === "ocupado" && <span className="block text-xs text-red-700">Ocupado: {s.booked_by}</span>}
                            {s.status !== "ocupado" && s.bookings_count > 0 && <span className="block text-xs text-sky-800">Já agendado: {s.booked_by}</span>}
                            {s.status !== "ocupado" && s.started && <span className="block text-xs text-muted-foreground">Já iniciado</span>}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                ))}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-end">
              {res?.extra === "quantidade" ? (
                <div className="space-y-1.5">
                  <Label htmlFor="batch-qtd">Quantidade de tablets</Label>
                  <Input id="batch-qtd" type="number" min={1} max={200} value={qtd} onChange={(e) => setQtd(e.target.value)} data-testid="batch-quantidade-input" />
                </div>
              ) : (
                <div className="space-y-1.5">
                  <Label htmlFor="batch-turma">Turma de alunos</Label>
                  <Input id="batch-turma" value={turma} onChange={(e) => setTurma(e.target.value)} placeholder="Ex.: 6º ano A" data-testid="batch-turma-input" />
                </div>
              )}
              <Button className="h-10" disabled={!canSubmit} onClick={submit} data-testid="batch-submit-button">
                {book.isPending ? "Agendando..." : `Agendar ${selected.size || ""} horário(s)`}
              </Button>
            </div>

            {done && (
              <div className="rounded-xl bg-green-50 border border-green-200 p-4 text-green-900 rise-in" data-testid="batch-success">
                <p className="font-semibold flex items-center gap-2"><CheckCircle2 className="size-4" /> {done.length} horário(s) agendado(s) para {done[0]?.user_name}</p>
                <ul className="text-sm mt-1 list-disc pl-5">
                  {done.map((b) => <li key={b.id}>{b.resource_label} · {b.shift_label} · {b.slot_label}</li>)}
                </ul>
              </div>
            )}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
