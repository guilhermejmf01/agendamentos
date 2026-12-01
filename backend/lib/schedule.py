"""School scheduling rules: resources, shifts/slots, business days and the 24h rule."""

from datetime import date, datetime, time, timedelta
from zoneinfo import ZoneInfo

TZ = ZoneInfo("America/Sao_Paulo")
MAX_BUSINESS_DAYS = 60
MIN_ADVANCE = timedelta(hours=24)
MSG_24H = "o agendamento deve ser feito com ao menos 24h de antecedência"

RESOURCES: dict[str, dict] = {
    "laboratorio": {"label": "Laboratório de Informática", "extra": "turma"},
    "tablets": {"label": "Tablets educacionais", "extra": "quantidade", "shared": True},
    "projetor": {"label": "Projetor", "extra": "turma"},
}

SHIFTS: list[dict] = [
    {"id": "manha", "label": "Manhã", "slots": [
        {"id": "m1", "label": "Primeiro horário", "start": "07:00", "end": "07:50"},
        {"id": "m2", "label": "Segundo horário", "start": "07:50", "end": "08:40"},
        {"id": "m3", "label": "Terceiro horário", "start": "08:40", "end": "09:30"},
        {"id": "m4", "label": "Quarto horário", "start": "09:50", "end": "10:40"},
        {"id": "m5", "label": "Quinto horário", "start": "10:40", "end": "11:30"},
    ]},
    {"id": "tarde", "label": "Tarde", "slots": [
        {"id": "t1", "label": "Primeiro horário", "start": "13:00", "end": "13:50"},
        {"id": "t2", "label": "Segundo horário", "start": "13:50", "end": "14:40"},
        {"id": "t3", "label": "Terceiro horário", "start": "14:40", "end": "15:30"},
        {"id": "t4", "label": "Quarto horário", "start": "15:50", "end": "16:40"},
        {"id": "t5", "label": "Quinto horário", "start": "16:40", "end": "17:30"},
    ]},
    {"id": "noite", "label": "Noite", "slots": [
        {"id": "n0", "label": "Pré-horário", "start": "18:20", "end": "19:00"},
        {"id": "n1", "label": "Primeiro horário", "start": "19:00", "end": "19:45"},
        {"id": "n2", "label": "Segundo horário", "start": "19:45", "end": "20:30"},
        {"id": "n3", "label": "Terceiro horário", "start": "20:45", "end": "21:30"},
        {"id": "n4", "label": "Quarto horário", "start": "21:30", "end": "22:15"},
    ]},
]

WEEKDAYS_PT = ["Segunda-feira", "Terça-feira", "Quarta-feira", "Quinta-feira", "Sexta-feira", "Sábado", "Domingo"]

SHIFT_BY_ID = {s["id"]: s for s in SHIFTS}


def find_slot(shift_id: str, slot_id: str) -> dict | None:
    shift = SHIFT_BY_ID.get(shift_id)
    if not shift:
        return None
    return next((s for s in shift["slots"] if s["id"] == slot_id), None)


def sort_key(d: str, shift_id: str, slot_id: str) -> tuple:
    si = next((i for i, s in enumerate(SHIFTS) if s["id"] == shift_id), 9)
    slots = SHIFT_BY_ID.get(shift_id, {"slots": []})["slots"]
    li = next((i for i, s in enumerate(slots) if s["id"] == slot_id), 9)
    return (d, si, li)


def _easter(year: int) -> date:
    a = year % 19
    b, c = divmod(year, 100)
    d, e = divmod(b, 4)
    f = (b + 8) // 25
    g = (b - f + 1) // 3
    h = (19 * a + b - d - g + 15) % 30
    i, k = divmod(c, 4)
    l_ = (32 + 2 * e + 2 * i - h - k) % 7
    m = (a + 11 * h + 22 * l_) // 451
    month = (h + l_ - 7 * m + 114) // 31
    day = ((h + l_ - 7 * m + 114) % 31) + 1
    return date(year, month, day)


def national_holidays(year: int) -> dict[date, str]:
    fixed = {
        (1, 1): "Confraternização Universal",
        (4, 21): "Tiradentes",
        (5, 1): "Dia do Trabalho",
        (9, 7): "Independência do Brasil",
        (10, 12): "Nossa Senhora Aparecida",
        (11, 2): "Finados",
        (11, 15): "Proclamação da República",
        (11, 20): "Dia Nacional de Zumbi e da Consciência Negra",
        (12, 25): "Natal",
    }
    out = {date(year, m, d): name for (m, d), name in fixed.items()}
    out[_easter(year) - timedelta(days=2)] = "Sexta-feira Santa"
    return out


def holiday_name(d: date) -> str | None:
    return national_holidays(d.year).get(d)


def is_business_day(d: date) -> bool:
    return d.weekday() < 5 and holiday_name(d) is None


def now_local() -> datetime:
    return datetime.now(TZ)


def today_local() -> date:
    return now_local().date()


def max_date() -> date:
    """The 60th business day after today."""
    d, count = today_local(), 0
    while count < MAX_BUSINESS_DAYS:
        d += timedelta(days=1)
        if is_business_day(d):
            count += 1
    return d


def holidays_between(start: date, end: date) -> list[tuple[date, str]]:
    out: list[tuple[date, str]] = []
    for y in range(start.year, end.year + 1):
        out += [(d, n) for d, n in national_holidays(y).items() if start <= d <= end]
    return sorted(out)


def slot_start(d: date, slot: dict) -> datetime:
    hh, mm = map(int, slot["start"].split(":"))
    return datetime.combine(d, time(hh, mm), TZ)


def is_locked(d: date, slot: dict) -> bool:
    return slot_start(d, slot) - now_local() < MIN_ADVANCE
