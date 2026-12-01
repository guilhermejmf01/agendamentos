from datetime import datetime
from typing import Literal, Optional

from pydantic import BaseModel, Field


class SlotDef(BaseModel):
    id: str
    label: str
    start: str
    end: str


class ShiftDef(BaseModel):
    id: str
    label: str
    slots: list[SlotDef]


class ResourceDef(BaseModel):
    id: str
    label: str
    extra: Literal["turma", "quantidade"]
    shared: bool = False


class Holiday(BaseModel):
    date: str
    name: str


class AppConfig(BaseModel):
    today: str
    now: str
    max_date: str
    resources: list[ResourceDef]
    shifts: list[ShiftDef]
    holidays: list[Holiday]
    email_domain: str


class SlotStatus(BaseModel):
    shift: str
    slot: str
    label: str
    start: str
    end: str
    status: Literal["disponivel", "ocupado", "bloqueado"]
    started: bool = False
    bookings_count: int = 0
    booked_by: Optional[str] = None
    detail: Optional[str] = None


class Availability(BaseModel):
    resource: str
    date: str
    business_day: bool
    reason: Optional[str] = None
    slots: list[SlotStatus]


class Booking(BaseModel):
    id: str
    resource: str
    resource_label: str
    date: str
    shift: str
    shift_label: str
    slot: str
    slot_label: str
    start: str
    end: str
    user_id: str
    user_name: str
    user_email: str
    turma: Optional[str] = None
    quantidade: Optional[int] = None
    created_at: datetime


class BookingCreate(BaseModel):
    resource: str
    date: str
    shift: str
    slot: str
    email: str
    pin: str
    turma: Optional[str] = None
    quantidade: Optional[int] = Field(default=None, ge=1, le=200)


class CancelRequest(BaseModel):
    email: str
    pin: str


class CodeRequest(BaseModel):
    name: str = ""
    email: str


class SetPin(BaseModel):
    email: str
    code: str
    pin: str


class Message(BaseModel):
    message: str


class UserOut(BaseModel):
    id: str
    name: str
    email: str
    has_pin: bool
    created_at: datetime
    bookings_count: int = 0


class TechCodeRequest(BaseModel):
    cpf: str


class TechSetPassword(BaseModel):
    cpf: str
    code: str
    password: str


class TechLogin(BaseModel):
    cpf: str
    password: str


class TechOut(BaseModel):
    id: str
    name: str
    cpf: str
    email: str


class AdminUserCreate(BaseModel):
    name: str
    email: str
    pin: str


class SlotRef(BaseModel):
    shift: str
    slot: str


class BatchBookingCreate(BaseModel):
    user_id: str
    resource: str
    date: str
    slots: list[SlotRef] = Field(min_length=1, max_length=14)
    turma: Optional[str] = None
    quantidade: Optional[int] = Field(default=None, ge=1, le=200)
