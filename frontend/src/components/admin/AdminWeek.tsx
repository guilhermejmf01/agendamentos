import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, Printer } from "lucide-react";
import { apiGet } from "@/lib/api";
import { parseISODate, toISODate, type AppConfig, type Booking } from "@/lib/types";
import { cn } from "@/lib/utils";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";

const DAY_NAMES = ["Segunda", "Terça", "Quarta", "Quinta", "Sexta"];
const RES_STYLE: Record<string, string> = {
  laboratorio: "bg-blue-50 border-blue-200 text-blue-950",
  tablets: "bg-green-50 border-green-200 text-green-950",
  projetor: "bg-amber-50 border-amber-200 text-amber-950",
};
const RES_SHORT: Record<string, string> = { laboratorio: "Laboratório", tablets: "Tablets", projetor: "Projetor" };

function mondayOf(d: Date): Date {
  const m = new Date(d);
  const wd = (m.getDay() + 6) % 7; // 0 = Monday
  m.setDate(m.getDate() - wd);
  return m;
}

function addDays(d: Date, n: number): Date {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
}

export default function AdminWeek() {
  const configQ = useQuery({ queryKey: ["config"], queryFn: () => apiGet<AppConfig>("/config") });
  const config = configQ.data && !configQ.isError ? configQ.data : null;
  const [offset, setOffset] = useState(0);

  const base = mondayOf(config ? parseISODate(config.today) : new Date());
  const monday = addDays(base, offset * 7);
  const days = Array.from({ length: 5 }, (_, i) => toISODate(addDays(monday, i)));
  const from = days[0];
  const to = days[4];

  const list = useQuery({
    queryKey: ["admin-bookings", `week-${from}`],
    queryFn: () => apiGet<Booking[]>(`/admin/bookings?date_from=${from}&date_to=${to}`),
  });

  const byCell = useMemo(() => {
    const m = new Map<string, Booking[]>();
    for (const b of list.data && !list.isError ? list.data : []) {
      const k = `${b.date}|${b.shift}|${b.slot}`;
      m.set(k, [...(m.get(k) ?? []), b]);
    }
    return m;
  }, [list.data, list.isError]);

  const holidays = new Map((config?.holidays ?? []).map((h) => [h.date, h.name]));
  const fmt = (s: string) => parseISODate(s).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });
  const total = list.data && !list.isError ? list.data.length : 0;

  return (
    <Card className="print-area" data-testid="admin-week-view">
      <CardContent className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <p className="hidden print:block text-sm">Escola Municipal Maria de Lourdes Pinheiro · Agenda de recursos</p>
            <h2 className="font-heading text-xl font-bold" data-testid="admin-week-title">
              Semana de {fmt(from)} a {fmt(to)}/{parseISODate(to).getFullYear()}
            </h2>
            <p className="text-sm text-muted-foreground" data-testid="admin-week-count">{total} agendamento(s) na semana</p>
          </div>
          <div className="flex items-center gap-2 print:hidden">
            <Button variant="outline" size="icon" onClick={() => setOffset((o) => o - 1)} aria-label="Semana anterior" data-testid="admin-week-prev">
              <ChevronLeft className="size-4" />
            </Button>
            <Button variant="outline" onClick={() => setOffset(0)} data-testid="admin-week-current">Semana atual</Button>
            <Button variant="outline" size="icon" onClick={() => setOffset((o) => o + 1)} aria-label="Próxima semana" data-testid="admin-week-next">
              <ChevronRight className="size-4" />
            </Button>
            <Button onClick={() => window.print()} data-testid="admin-week-print">
              <Printer className="size-4" /> Imprimir
            </Button>
          </div>
        </div>

        <div className="flex flex-wrap gap-2 text-xs">
          {Object.entries(RES_SHORT).map(([k, v]) => (
            <span key={k} className={cn("rounded-full border px-2 py-0.5", RES_STYLE[k])}>{v}</span>
          ))}
        </div>

        {list.isError && <p className="text-sm text-destructive">Não foi possível carregar a semana.</p>}

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-xs week-table" data-testid="admin-week-table">
            <thead>
              <tr>
                <th className="border bg-muted p-2 text-left w-36">Horário</th>
                {days.map((d, i) => (
                  <th key={d} className="border bg-muted p-2 text-left" data-testid={`admin-week-day-${d}`}>
                    {DAY_NAMES[i]} <span className="font-normal text-muted-foreground">{fmt(d)}</span>
                    {holidays.get(d) && <div className="font-normal text-destructive">Feriado: {holidays.get(d)}</div>}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {(config?.shifts ?? []).map((shift) => [
                <tr key={shift.id}>
                  <td colSpan={6} className="border bg-brand text-white font-semibold px-2 py-1 print-shift">{shift.label}</td>
                </tr>,
                ...shift.slots.map((slot) => (
                  <tr key={`${shift.id}-${slot.id}`} className="break-inside-avoid">
                    <td className="border p-2 font-medium align-top">{slot.label}</td>
                    {days.map((d) => {
                      const items = byCell.get(`${d}|${shift.id}|${slot.id}`) ?? [];
                      return (
                        <td key={d} className="border p-1 align-top min-w-32" data-testid={`admin-week-cell-${d}-${slot.id}`}>
                          <div className="space-y-1">
                            {items.map((b) => (
                              <div key={b.id} className={cn("rounded border px-1.5 py-1 leading-tight", RES_STYLE[b.resource])}>
                                <div className="font-semibold">{RES_SHORT[b.resource] ?? b.resource_label}</div>
                                <div>{b.user_name}</div>
                                <div className="opacity-75">{b.turma ?? `${b.quantidade} tablets`}</div>
                              </div>
                            ))}
                          </div>
                        </td>
                      );
                    })}
                  </tr>
                )),
              ])}
            </tbody>
          </table>
        </div>
      </CardContent>
    </Card>
  );
}
