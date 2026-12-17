import { pickArray } from '../../../domain/objects';
import type { ActTemplateConfig } from '../types';

export const WC_TO_MAX_SERVICES = 5;

type EqSlot = 'boiler' | 'stove' | 'convector' | 'pipe' | 'other';

function asObj(raw: unknown): Record<string, unknown> {
  return raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
}

function str(v: unknown): string {
  return v === null || v === undefined ? '' : String(v).trim();
}

function pickWorksRows(source: unknown): unknown[] {
  return pickArray(source, ['works', 'work_list', 'jobs', 'services_list']);
}

function savedDone(row: Record<string, unknown>, previous: Record<string, unknown>[]): string {
  const id = str(row.id);
  const workId = str(row.work_id);
  const equipId = str(row.equip_id);
  const found = previous.find((item) => {
    if (id && str(item.id) === id) return true;
    return Boolean(workId) && str(item.work_id) === workId && str(item.equip_id) === equipId;
  });
  return str(found?.done) || 'Да';
}

function classifyEquipment(row: Record<string, unknown>): EqSlot {
  const hay = `${str(row.type)} ${str(row.equipment)} ${str(row.model)} ${str(row.work)}`.toLowerCase();
  if (hay.includes('котёл') || hay.includes('котел')) return 'boiler';
  if (hay.includes('плит') || hay.includes('вароч')) return 'stove';
  if (hay.includes('конвектор')) return 'convector';
  if (hay.includes('газопровод') || hay.includes('разводк')) return 'pipe';
  return 'other';
}

/** Заполняет услуги акта работами текущей заявки. */
export function applyWorksToWcTo(
  data: Record<string, unknown>,
  source?: unknown
): Record<string, unknown> {
  const rows = pickWorksRows(source ?? data);
  const next = { ...data };
  const previous = Array.isArray(next.services) ? next.services.map(asObj) : [];

  next.services = rows.map((raw, index) => {
    const row = asObj(raw);
    const amountRaw = Number(row.amount ?? row.qty ?? row.quantity ?? row.count);
    const amount = amountRaw > 0 ? amountRaw : 1;
    const price = Number(row.price ?? row.tarif ?? row.cost) || 0;
    const work = str(row.work ?? row.service ?? row.type ?? row.name);
    return {
      id: str(row.id) || `svc_${index + 1}`,
      work_id: str(row.work_id),
      work,
      equip_id: str(row.equip_id),
      equipment: str(row.equipment ?? row.model ?? row.mark ?? row.name),
      unit: str(row.unit ?? row.ed) || 'операция',
      amount,
      price,
      sum: Number(row.sum) || Math.round(amount * price * 100) / 100,
      done: savedDone(row, previous),
    };
  });

  const slots = Math.max(rows.length, WC_TO_MAX_SERVICES);
  for (let n = 1; n <= slots; n += 1) {
    const service = asObj((next.services as Record<string, unknown>[])[n - 1]);
    const work = str(service.work);
    next[`svc${n}_name`] = work;
    next[`svc${n}_unit`] = work ? str(service.unit) || 'операция' : '';
    next[`svc${n}_qty`] = work ? service.amount : '';
    next[`svc${n}_price`] = work ? service.price : '';
    next[`svc${n}_done`] = work ? str(service.done) || 'Да' : '';
  }

  if (!rows.length) return next;

  const filledSlots = new Set<EqSlot>();
  for (const raw of rows) {
    const row = asObj(raw);
    const slot = classifyEquipment(row);
    if (filledSlots.has(slot)) continue;

    const markKey = `eq_${slot}_mark`;
    const qtyKey = `eq_${slot}_qty`;
    if (str(next[markKey]) || (next[qtyKey] !== undefined && next[qtyKey] !== null && next[qtyKey] !== '')) {
      filledSlots.add(slot);
      continue;
    }

    const mark = str(row.equipment ?? row.model ?? row.mark ?? row.name);
    const qty = row.amount ?? row.qty ?? row.quantity ?? row.count;
    if (mark) next[markKey] = mark;
    if (qty !== undefined && qty !== null && qty !== '') next[qtyKey] = qty;
    filledSlots.add(slot);
  }

  return next;
}

/** @deprecated используйте applyWorksToWcTo */
export const applyEquipmentsToWcToServices = applyWorksToWcTo;

/** Сколько секций «Услуга N» показывать (без пустых хвостов). */
export function countWcToServiceSlots(data: Record<string, unknown>): number {
  let last = 0;
  for (let n = 1; n <= WC_TO_MAX_SERVICES; n++) {
    if (str(data[`svc${n}_name`])) last = n;
  }
  return Math.max(last, 1);
}

export function trimWcToServiceFields(
  template: ActTemplateConfig,
  serviceCount: number
): ActTemplateConfig {
  if (!template.fields) return template;
  return {
    ...template,
    fields: template.fields.filter((f) => {
      const m = f.section?.match(/^Услуга\s+(\d+)$/i);
      if (!m) return true;
      return Number(m[1]) <= serviceCount;
    }),
  };
}
