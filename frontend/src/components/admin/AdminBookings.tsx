import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Trash2 } from "lucide-react";
import { apiDelete, apiGet } from "@/lib/api";
import { errorMessage, formatDateBR, type AppConfig, type Booking, type Message } from "@/lib/types";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

const RES_LABELS: Record<string, string> = { all: "Todos os recursos", laboratorio: "Laboratório de Informática", tablets: "Tablets educacionais", projetor: "Projetor" };
const SHIFT_LABELS: Record<string, string> = { all: "Todos os turnos", manha: "Manhã", tarde: "Tarde", noite: "Noite" };

export default function AdminBookings() {
  const qc = useQueryClient();
  const [resource, setResource] = useState("all");
  const [shift, setShift] = useState("all");
  const [date, setDate] = useState("");
  const [q, setQ] = useState("");
  const [past, setPast] = useState(false);
  useQuery({ queryKey: ["config"], queryFn: () => apiGet<AppConfig>("/config") });

  const params = new URLSearchParams();
  if (resource !== "all") params.set("resource", resource);
  if (shift !== "all") params.set("shift", shift);
  if (date) params.set("date", date);
  if (q.trim()) params.set("q", q.trim());
  if (past) params.set("include_past", "true");
  const qs = params.toString();

  const list = useQuery({
    queryKey: ["admin-bookings", qs],
    queryFn: () => apiGet<Booking[]>(`/admin/bookings${qs ? `?${qs}` : ""}`),
  });

  const del = useMutation({
    mutationFn: (id: string) => apiDelete<Message>(`/admin/bookings/${id}`),
    onSuccess: (r) => {
      toast.success(r.message);
      qc.invalidateQueries({ queryKey: ["admin-bookings"] });
      qc.invalidateQueries({ queryKey: ["admin-users"] });
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  return (
    <Card>
      <CardContent className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
          <Select value={resource} onValueChange={setResource}>
            <SelectTrigger className="w-full" data-testid="admin-filter-resource"><SelectValue>{(v) => RES_LABELS[v as string]}</SelectValue></SelectTrigger>
            <SelectContent>
              {Object.entries(RES_LABELS).map(([k, v]) => <SelectItem key={k} value={k}>{v}</SelectItem>)}
            </SelectContent>
          </Select>
          <Select value={shift} onValueChange={setShift}>
            <SelectTrigger className="w-full" data-testid="admin-filter-shift"><SelectValue>{(v) => SHIFT_LABELS[v as string]}</SelectValue></SelectTrigger>
            <SelectContent>
              {Object.entries(SHIFT_LABELS).map(([k, v]) => <SelectItem key={k} value={k}>{v}</SelectItem>)}
            </SelectContent>
          </Select>
          <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} data-testid="admin-filter-date" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Nome, e-mail ou turma" data-testid="admin-filter-search" />
          <div className="flex items-center gap-2 h-9">
            <Checkbox id="adm-past" checked={past} onCheckedChange={(c) => setPast(!!c)} data-testid="admin-filter-past" />
            <Label htmlFor="adm-past" className="text-sm">Incluir passados</Label>
          </div>
        </div>

        <Table data-testid="admin-bookings-table">
          <TableHeader>
            <TableRow>
              <TableHead>Data</TableHead>
              <TableHead>Horário</TableHead>
              <TableHead>Recurso</TableHead>
              <TableHead>Usuário</TableHead>
              <TableHead>Turma / Qtd.</TableHead>
              <TableHead className="text-right">Ações</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {list.isLoading && (
              <TableRow><TableCell colSpan={6} className="text-muted-foreground">Carregando...</TableCell></TableRow>
            )}
            {list.isError && (
              <TableRow><TableCell colSpan={6} className="text-destructive">Não foi possível carregar.</TableCell></TableRow>
            )}
            {!list.isError && list.data?.length === 0 && (
              <TableRow><TableCell colSpan={6} className="text-muted-foreground" data-testid="admin-bookings-empty">Nenhum agendamento encontrado.</TableCell></TableRow>
            )}
            {!list.isError && list.data?.map((b) => (
              <TableRow key={b.id} data-testid={`admin-booking-row-${b.id}`}>
                <TableCell className="capitalize whitespace-nowrap">{formatDateBR(b.date)}</TableCell>
                <TableCell className="whitespace-nowrap">{b.shift_label} · {b.slot_label}</TableCell>
                <TableCell><Badge variant="secondary">{b.resource_label}</Badge></TableCell>
                <TableCell>
                  <div className="font-medium">{b.user_name}</div>
                  <div className="text-xs text-muted-foreground">{b.user_email}</div>
                </TableCell>
                <TableCell>{b.turma ?? `${b.quantidade} tablets`}</TableCell>
                <TableCell className="text-right">
                  <Button
                    size="sm"
                    variant="ghost"
                    className="text-destructive"
                    data-testid={`admin-booking-delete-${b.id}`}
                    disabled={del.isPending}
                    onClick={() => {
                      if (window.confirm("Cancelar este agendamento?")) del.mutate(b.id);
                    }}
                  >
                    <Trash2 className="size-4" /> Cancelar
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}
