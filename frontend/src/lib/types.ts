// Hand-written mirrors of backend/models/schemas.py — keep in sync.
import { ApiError } from "@/lib/api";

export type ExtraField = "turma" | "quantidade";
export type SlotState = "disponivel" | "ocupado" | "bloqueado";

export interface SlotDef { id: string; label: string; start: string; end: string }
export interface ShiftDef { id: string; label: string; slots: SlotDef[] }
export interface ResourceDef { id: string; label: string; extra: ExtraField; shared: boolean }
export interface Holiday { date: string; name: string }

export interface AppConfig {
  today: string;
  now: string;
  max_date: string;
  resources: ResourceDef[];
  shifts: ShiftDef[];
  holidays: Holiday[];
  email_domain: string;
}

export interface SlotStatus {
  shift: string;
  slot: string;
  label: string;
  start: string;
  end: string;
  status: SlotState;
  started: boolean;
  bookings_count: number;
  booked_by: string | null;
  detail: string | null;
}

export interface Availability {
  resource: string;
  date: string;
  business_day: boolean;
  reason: string | null;
  slots: SlotStatus[];
}

export interface Booking {
  id: string;
  resource: string;
  resource_label: string;
  date: string;
  shift: string;
  shift_label: string;
  slot: string;
  slot_label: string;
  start: string;
  end: string;
  user_id: string;
  user_name: string;
  user_email: string;
  turma: string | null;
  quantidade: number | null;
  created_at: string;
}

export interface BookingCreate {
  resource: string;
  date: string;
  shift: string;
  slot: string;
  email: string;
  pin: string;
  turma?: string | null;
  quantidade?: number | null;
}

export interface Message { message: string }

export interface UserOut {
  id: string;
  name: string;
  email: string;
  has_pin: boolean;
  created_at: string;
  bookings_count: number;
}

export interface TechOut { id: string; name: string; cpf: string; email: string }

export interface AdminUserCreate { name: string; email: string; pin: string }
export interface SlotRef { shift: string; slot: string }
export interface BatchBookingCreate {
  user_id: string;
  resource: string;
  date: string;
  slots: SlotRef[];
  turma?: string | null;
  quantidade?: number | null;
}

export const MSG_24H = "o agendamento deve ser feito com ao menos 24h de antecedência";
export const EMAIL_DOMAIN = "@edu.montesclaros.mg.gov.br";

/** Extract a human message from an ApiError (FastAPI `detail` string or 422 list). */
export function errorMessage(err: unknown): string {
  if (err instanceof ApiError) {
    const body = err.body as { detail?: unknown } | null;
    if (typeof body?.detail === "string") return body.detail;
    if (Array.isArray(body?.detail)) return "Verifique os dados informados.";
  }
  return "Não foi possível concluir. Tente novamente.";
}

/** "2026-12-01" -> local Date (no UTC shift). */
export function parseISODate(s: string): Date {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d);
}

export function toISODate(d: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

const WEEKDAYS = ["domingo", "segunda-feira", "terça-feira", "quarta-feira", "quinta-feira", "sexta-feira", "sábado"];

export function formatDateBR(s: string, withWeekday = true): string {
  const d = parseISODate(s);
  const base = d.toLocaleDateString("pt-BR");
  return withWeekday ? `${WEEKDAYS[d.getDay()]}, ${base}` : base;
}

export function formatCPF(v: string): string {
  const d = v.replace(/\D/g, "").slice(0, 11);
  return d
    .replace(/(\d{3})(\d)/, "$1.$2")
    .replace(/(\d{3})(\d)/, "$1.$2")
    .replace(/(\d{3})(\d{1,2})$/, "$1-$2");
}

export const LAST_EMAIL_KEY = "agendamento:last-email";
