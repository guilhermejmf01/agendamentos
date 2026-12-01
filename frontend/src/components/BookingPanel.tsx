import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ptBR } from "date-fns/locale";
import { CheckCircle2, Lock, Monitor, Projector, Tablet, UserRound } from "lucide-react";
import { apiGet, apiPost } from "@/lib/api";
import {
  LAST_EMAIL_KEY, MSG_24H, errorMessage, formatDateBR, parseISODate, toISODate,
  type AppConfig, type Availability, type Booking, type BookingCreate, type ResourceDef, type SlotStatus,
} from "@/lib/types";
import { cn } from "@/lib/utils";
import { Calendar } from "@/components/ui/calendar";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

const RESOURCE_STYLE: Record<string, { icon: typeof Monitor; card: string; img: string; desc: string }> = {
  laboratorio: {
    icon: Monitor,
    card: "bg-blue-50 text-blue-950",
    img: "https://images.unsplash.com/photo-1719159381981-1327b22aff9b?crop=entropy&cs=srgb&fm=jpg&q=70&w=600",
    desc: "Computadores com internet para aulas práticas.",
  },
  tablets: {
    icon: Tablet,
    card: "bg-green-50 text-green-950",
    img: "https://images.unsplash.com/photo-1585790050230-5dd28404ccb9?crop=entropy&cs=srgb&fm=jpg&q=70&w=600",
    desc: "Kit de tablets para atividades interativas.",
  },
  projetor: {
    icon: Projector,
    card: "bg-amber-50 text-amber-950",
    img: "https://images.unsplash.com/photo-1643199187247-b3b6009bf0bb?crop=entropy&cs=srgb&fm=jpg&q=70&w=600",
    desc: "Projetor multimídia para exibições em sala.",
  },
};

const FALLBACK_CONFIG: AppConfig = {
  today: toISODate(new Date()),
  now: new Date().toISOString(),
  max_date: toISODate(new Date(Date.now() + 86_400_000 * 84)),
  resources: [
    { id: "laboratorio", label: "Laboratório de Informática", extra: "turma", shared: false },
    { id: "tablets", label: "Tablets educacionais", extra: "quantidade", shared: true },
    { id: "projetor", label: "Projetor", extra: "turma", shared: false },
  ],
  shifts: [],
  holidays: [],
  email_domain: "@edu.montesclaros.mg.gov.br",
};

export default function BookingPanel() {
  const qc = useQueryClient();
  const configQ = useQuery({ queryKey: ["config"], queryFn: () => apiGet<AppConfig>("/config") });
  const config = configQ.data ?? FALLBACK_CONFIG;

  const [resource, setResource] = useState<string>("laboratorio");
  const [date, setDate] = useState<string | null>(null);
  const [shift, setShift] = useState<string>("manha");
  const [picked, setPicked] = useState<SlotStatus | null>(null);
  const [email, setEmail] = useState(() => localStorage.getItem(LAST_EMAIL_KEY) ?? "");
  const [pin, setPin] = useState("");
  const [turma, setTurma] = useState("");
  const [qtd, setQtd] = useState("");
  const [lastBooking, setLastBooking] = useState<Booking | null>(null);

  const res: ResourceDef = config.resources.find((r) => r.id === resource) ?? config.resources[0];
  const holidaySet = useMemo(() => new Set(config.holidays.map((h) => h.date)), [config.holidays]);
  const minDate = parseISODate(config.today);
  const maxDate = parseISODate(config.max_date);

  const availQ = useQuery({
    queryKey: ["availability", resource, date],
    queryFn: () => apiGet<Availability>(`/availability?resource=${resource}&date=${date}`),
    enabled: !!date,
  });

  const book = useMutation({
    mutationFn: (body: BookingCreate) => apiPost<Booking>("/bookings", body),
    onSuccess: (b) => {
      toast.success("Agendamento confirmado!");
      localStorage.setItem(LAST_EMAIL_KEY, b.user_email);
      setLastBooking(b);
      setPicked(null);
      setPin("");
      setTurma("");
      setQtd("");
      qc.invalidateQueries({ queryKey: ["availability"] });
      qc.invalidateQueries({ queryKey: ["my-bookings"] });
    },
    onError: (e) => {
      toast.error(errorMessage(e));
      qc.invalidateQueries({ queryKey: ["availability"] });
    },
  });

  const shiftSlots = (availQ.data && !availQ.isError ? availQ.data.slots : []).filter((s) => s.shift === shift);
  const shiftDef = config.shifts.find((s) => s.id === shift);

  function onSlotClick(s: SlotStatus) {
    if (s.status === "bloqueado") {
      toast.error(MSG_24H);
      return;
    }
    if (s.status === "ocupado") {
      toast.info(`Horário ocupado por ${s.booked_by}`);
      return;
    }
    setLastBooking(null);
    setPicked(s);
  }

  function submit() {
    if (!picked || !date) return;
    book.mutate({
      resource, date, shift: picked.shift, slot: picked.slot, email: email.trim().toLowerCase(), pin,
      turma: res.extra === "turma" ? turma : null,
      quantidade: res.extra === "quantidade" ? Number(qtd) : null,
    });
  }

  const formOk = /^\d{4}$/.test(pin) && email.includes("@") &&
    (res.extra === "turma" ? turma.trim().length > 0 : Number(qtd) >= 1);

  return (
    <div className="space-y-8">
      {/* 1. Resource selector */}
      <section className="space-y-3">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">1. Escolha o recurso</h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {config.resources.map((r) => {
            const st = RESOURCE_STYLE[r.id];
            const Icon = st?.icon ?? Monitor;
            const active = r.id === resource;
            return (
              <button
                key={r.id}
                type="button"
                data-testid={`resource-option-${r.id}`}
                aria-pressed={active}
                onClick={() => {
                  setResource(r.id);
                  setPicked(null);
                }}
                className={cn(
                  "group relative overflow-hidden rounded-2xl text-left ring-1 ring-black/5 transition-[transform,box-shadow] duration-200 hover:-translate-y-0.5 hover:shadow-lg",
                  st?.card,
                  active && "ring-2 ring-primary ring-offset-2 ring-offset-background shadow-md",
                )}
              >
                <div className="h-24 overflow-hidden">
                  <img src={st?.img} alt="" className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105" />
                </div>
                <div className="p-4 flex items-start gap-3">
                  <span className="grid place-items-center size-10 rounded-xl bg-white/80 shadow-sm shrink-0">
                    <Icon className="size-5" />
                  </span>
                  <div>
                    <p className="font-heading font-bold text-lg leading-tight">{r.label}</p>
                    <p className="text-sm opacity-75">{st?.desc}</p>
                  </div>
                  {active && <CheckCircle2 className="ml-auto size-5 text-primary shrink-0" />}
                </div>
              </button>
            );
          })}
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* 2. Calendar */}
        <section className="lg:col-span-4 space-y-3">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">2. Escolha o dia</h2>
          <Card className="p-2" data-testid="booking-calendar">
            <Calendar
              mode="single"
              locale={ptBR}
              selected={date ? parseISODate(date) : undefined}
              onSelect={(d) => {
                if (!d) return;
                setDate(toISODate(d));
                setPicked(null);
                setLastBooking(null);
              }}
              defaultMonth={minDate}
              startMonth={minDate}
              endMonth={maxDate}
              disabled={[
                { before: minDate },
                { after: maxDate },
                { dayOfWeek: [0, 6] },
                (d: Date) => holidaySet.has(toISODate(d)),
              ]}
              className="w-full [--cell-size:2.4rem]"
            />
          </Card>
          <ul className="text-xs text-muted-foreground space-y-1 px-1" data-testid="calendar-rules">
            <li>• Somente dias úteis (segunda a sexta-feira, exceto feriados nacionais).</li>
            <li>• Até 60 dias úteis à frente (até {formatDateBR(config.max_date, false)}).</li>
            <li>• Antecedência mínima de 24 horas.</li>
          </ul>
        </section>

        {/* 3. Slots */}
        <section className="lg:col-span-8 space-y-3">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">3. Escolha o horário</h2>
          <Card>
            <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <CardTitle className="font-heading text-xl" data-testid="selected-date-title">
                {date ? <span className="capitalize">{formatDateBR(date)}</span> : "Selecione um dia no calendário"}
              </CardTitle>
              <Tabs value={shift} onValueChange={(v) => setShift(String(v))}>
                <TabsList data-testid="shift-tabs">
                  {(config.shifts.length ? config.shifts : [{ id: "manha", label: "Manhã" }, { id: "tarde", label: "Tarde" }, { id: "noite", label: "Noite" }]).map((s) => (
                    <TabsTrigger key={s.id} value={s.id} data-testid={`shift-tab-${s.id}`}>{s.label}</TabsTrigger>
                  ))}
                </TabsList>
              </Tabs>
            </CardHeader>
            <CardContent>
              {!date && (
                <p className="text-sm text-muted-foreground py-8 text-center" data-testid="slots-placeholder">
                  Os horários de {shiftDef?.label.toLowerCase() ?? "cada turno"} aparecerão aqui.
                </p>
              )}
              {date && availQ.isLoading && <div className="h-28 rounded-xl bg-muted animate-pulse" />}
              {date && availQ.isError && <p className="text-sm text-destructive">Não foi possível carregar os horários.</p>}
              {date && shiftSlots.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3" data-testid="slot-grid">
                  {shiftSlots.map((s, i) => (
                    <button
                      key={s.slot}
                      type="button"
                      onClick={() => onSlotClick(s)}
                      data-testid={`slot-${s.slot}`}
                      data-status={s.status}
                      aria-label={`${s.label}, ${res.label}, ${s.status}`}
                      style={{ animationDelay: `${i * 40}ms` }}
                      className={cn(
                        "rise-in rounded-xl border p-3 text-left transition-[transform,box-shadow,border-color] duration-150",
                        s.status === "disponivel" && "bg-card hover:border-primary hover:shadow-md hover:-translate-y-0.5",
                        s.status === "ocupado" && "bg-red-50 border-red-200 cursor-not-allowed",
                        s.status === "bloqueado" && "bg-slate-100 border-slate-200 text-slate-500",
                        picked?.slot === s.slot && "ring-2 ring-primary",
                      )}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold">{s.label}</span>
                      </div>
                      <div className="mt-2 text-xs">
                        {s.status === "disponivel" && (
                          <span className="inline-flex items-center rounded-full bg-green-100 text-green-800 px-2 py-0.5 font-medium">Disponível</span>
                        )}
                        {s.status === "ocupado" && (
                          <span className="flex flex-col gap-1">
                            <span className="inline-flex w-fit items-center rounded-full bg-red-100 text-red-800 px-2 py-0.5 font-medium">Ocupado</span>
                            <span className="flex items-center gap-1 text-red-900"><UserRound className="size-3" /> {s.booked_by}</span>
                            <span className="text-red-800/80">{s.detail}</span>
                          </span>
                        )}
                        {s.status === "bloqueado" && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-slate-200 text-slate-700 px-2 py-0.5 font-medium">
                            <Lock className="size-3" /> Bloqueado (&lt; 24h)
                          </span>
                        )}
                        {s.status !== "ocupado" && s.bookings_count > 0 && (
                          <span className="mt-1.5 flex flex-col gap-0.5 text-sky-900" data-testid={`slot-shared-info-${s.slot}`}>
                            <span className="flex items-center gap-1"><UserRound className="size-3" /> {s.booked_by}</span>
                            <span className="opacity-80">{s.detail}</span>
                          </span>
                        )}
                      </div>
                    </button>
                  ))}
                </div>
              )}
              {lastBooking && (
                <div className="mt-4 rounded-xl bg-green-50 border border-green-200 p-4 text-green-900 rise-in" data-testid="booking-success-banner">
                  <p className="font-semibold flex items-center gap-2"><CheckCircle2 className="size-4" /> Agendamento confirmado</p>
                  <p className="text-sm mt-1">
                    {lastBooking.resource_label} · <span className="capitalize">{formatDateBR(lastBooking.date)}</span> · {lastBooking.shift_label} · {lastBooking.slot_label}
                  </p>
                </div>
              )}
            </CardContent>
          </Card>
        </section>
      </div>

      <Dialog open={!!picked} onOpenChange={(o) => !o && setPicked(null)}>
        <DialogContent data-testid="booking-dialog">
          <DialogHeader>
            <DialogTitle className="font-heading">Confirmar agendamento</DialogTitle>
            <DialogDescription>
              {picked && date && (
                <span className="capitalize">
                  {res.label} · {formatDateBR(date)} · {shiftDef?.label} · {picked.label}
                </span>
              )}
            </DialogDescription>
          </DialogHeader>
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              submit();
            }}
          >
            <div className="space-y-1.5">
              <Label htmlFor="bk-email">E-mail institucional</Label>
              <Input id="bk-email" type="email" data-testid="booking-email-input" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="nome@edu.montesclaros.mg.gov.br" />
            </div>
            {res.extra === "turma" ? (
              <div className="space-y-1.5">
                <Label htmlFor="bk-turma">Turma de alunos</Label>
                <Input id="bk-turma" data-testid="booking-turma-input" value={turma} onChange={(e) => setTurma(e.target.value)} placeholder="Ex.: 6º ano A" />
              </div>
            ) : (
              <div className="space-y-1.5">
                <Label htmlFor="bk-qtd">Quantidade de tablets</Label>
                <Input id="bk-qtd" type="number" min={1} max={200} data-testid="booking-quantidade-input" value={qtd} onChange={(e) => setQtd(e.target.value)} placeholder="Ex.: 25" />
              </div>
            )}
            <div className="space-y-1.5">
              <Label htmlFor="bk-pin">Senha de 4 números</Label>
              <Input id="bk-pin" type="password" inputMode="numeric" maxLength={4} data-testid="booking-pin-input" value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))} className="font-mono tracking-[0.5em]" />
              <p className="text-xs text-muted-foreground">Ainda não tem senha? Use a aba “Primeiro acesso”.</p>
            </div>
            <DialogFooter>
              <Button type="submit" className="h-10 w-full sm:w-auto" disabled={!formOk || book.isPending} data-testid="booking-confirm-button">
                {book.isPending ? "Confirmando..." : "Confirmar agendamento"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
