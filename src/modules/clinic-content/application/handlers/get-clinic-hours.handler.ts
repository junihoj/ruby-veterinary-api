import { QueryHandler, IQueryHandler } from '@nestjs/cqrs';
import { HttpException, HttpStatus } from '@nestjs/common';
import { GetClinicHoursQuery } from '../queries/get-clinic-hours.query';
import { HoursRepository } from '../../infrastructure/repositories/hours.repository';
import { ClinicRepository } from '../../infrastructure/repositories/clinic.repository';
import { ClinicHoursDto } from '../dto/clinic-content.dto';

interface LocalNow {
  date: string; // YYYY-MM-DD
  weekday: number; // 0 = Sunday
  minutes: number; // minutes since local midnight
}

const WEEKDAY_INDEX: Record<string, number> = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
};

function localNow(timeZone: string, now = new Date()): LocalNow {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    weekday: 'short',
  }).formatToParts(now);
  const value = (type: string) =>
    parts.find((part) => part.type === type)?.value ?? '0';
  const hour = Number(value('hour')) % 24;
  return {
    date: `${value('year')}-${value('month')}-${value('day')}`,
    weekday: WEEKDAY_INDEX[value('weekday')] ?? 0,
    minutes: hour * 60 + Number(value('minute')),
  };
}

function timeString(date: Date | null | undefined): string | null {
  if (!date) return null;
  return date.toISOString().slice(11, 19);
}

function dateString(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function inRange(date: string, start: string, end: string): boolean {
  return date >= start && date <= end;
}

@QueryHandler(GetClinicHoursQuery)
export class GetClinicHoursHandler implements IQueryHandler<GetClinicHoursQuery> {
  constructor(
    private readonly hours: HoursRepository,
    private readonly clinics: ClinicRepository,
  ) {}

  async execute(query: GetClinicHoursQuery): Promise<ClinicHoursDto> {
    void query;
    const clinic = await this.clinics.findClinic();
    if (!clinic) {
      throw new HttpException(
        { code: 'RESOURCE_NOT_FOUND', message: 'Clinic not found.' },
        HttpStatus.NOT_FOUND,
      );
    }

    const [standard, holidays, exceptions] = await Promise.all([
      this.hours.findStandardHours(),
      this.hours.findHolidayHours(),
      this.hours.findExceptions(),
    ]);

    const now = localNow(clinic.timezone);
    const standardToday = standard.find((h) => h.weekday === now.weekday);
    const holidayToday = holidays.find(
      (h) => dateString(h.holidayDate) === now.date,
    );
    const exceptionToday = exceptions.find((exception) =>
      inRange(
        now.date,
        dateString(exception.startsOn),
        dateString(exception.endsOn),
      ),
    );

    let effectiveToday: ClinicHoursDto['effectiveToday'];
    if (exceptionToday) {
      effectiveToday = {
        date: now.date,
        opensAt: exceptionToday.closed
          ? null
          : timeString(exceptionToday.opensAt),
        closesAt: exceptionToday.closed
          ? null
          : timeString(exceptionToday.closesAt),
        closed: exceptionToday.closed,
        source: 'exception',
      };
    } else if (holidayToday) {
      effectiveToday = {
        date: now.date,
        opensAt: holidayToday.closed ? null : timeString(holidayToday.opensAt),
        closesAt: holidayToday.closed
          ? null
          : timeString(holidayToday.closesAt),
        closed: holidayToday.closed,
        source: 'exception',
      };
    } else {
      effectiveToday = {
        date: now.date,
        opensAt: standardToday?.closed
          ? null
          : timeString(standardToday?.opensAt),
        closesAt: standardToday?.closed
          ? null
          : timeString(standardToday?.closesAt),
        closed: standardToday?.closed ?? true,
        source: 'standard',
      };
    }

    const upcomingExceptions = exceptions
      .filter((exception) => dateString(exception.endsOn) >= now.date)
      .map((exception) => ({
        id: exception.id,
        startsOn: dateString(exception.startsOn),
        endsOn: dateString(exception.endsOn),
        label: exception.label,
      }));

    return {
      timezone: clinic.timezone,
      openNow: this.isOpenNow(effectiveToday, now.minutes),
      standard: standard.map((h) => ({
        weekday: h.weekday,
        opensAt: h.closed ? null : timeString(h.opensAt),
        closesAt: h.closed ? null : timeString(h.closesAt),
        closed: h.closed,
      })),
      holidays: holidays.map((h) => ({
        date: dateString(h.holidayDate),
        opensAt: h.closed ? null : h.opensAt ? timeString(h.opensAt) : null,
        closesAt: h.closed ? null : h.closesAt ? timeString(h.closesAt) : null,
        closed: h.closed,
      })),
      exceptions: exceptions.map((exception) => ({
        id: exception.id,
        startsOn: dateString(exception.startsOn),
        endsOn: dateString(exception.endsOn),
        opensAt: exception.closed ? null : timeString(exception.opensAt),
        closesAt: exception.closed ? null : timeString(exception.closesAt),
        closed: exception.closed,
        label: exception.label,
      })),
      effectiveToday,
      upcomingExceptions,
    };
  }

  private isOpenNow(
    today: ClinicHoursDto['effectiveToday'],
    minutes: number,
  ): boolean {
    if (today.closed || !today.opensAt || !today.closesAt) return false;
    const open = parseTime(today.opensAt);
    const close = parseTime(today.closesAt);
    if (open === null || close === null) return false;
    return minutes >= open && minutes <= close;
  }
}

function parseTime(value: string): number | null {
  const match = /^(\d{2}):(\d{2})/.exec(value);
  if (!match) return null;
  return Number(match[1]) * 60 + Number(match[2]);
}
