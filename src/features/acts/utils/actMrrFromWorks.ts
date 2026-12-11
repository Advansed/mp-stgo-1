import { pickArray } from '../../../domain/objects';

export type ActMrrEquipment = {
  equip_id: string;
  model: string;
  number: string;
  seal: string;
  amount: string;
  conclusion: string;
  verify_date: string;
  flow: string;
};

function asObj(raw: unknown): Record<string, unknown> {
  return raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
}

function str(v: unknown): string {
  return v === null || v === undefined ? '' : String(v).trim();
}

function normKey(v: unknown): string {
  return str(v).toLowerCase().replace(/\s+/g, '');
}

export function createEmptyActMrrEquipment(partial?: Partial<ActMrrEquipment>): ActMrrEquipment {
  return {
    equip_id: partial?.equip_id ?? '',
    model: partial?.model ?? '',
    number: partial?.number ?? '',
    seal: partial?.seal ?? '',
    amount: partial?.amount ?? '',
    conclusion: partial?.conclusion ?? '',
    verify_date: partial?.verify_date ?? '',
    flow: partial?.flow ?? '',
  };
}

function pickWorksRows(source: unknown): unknown[] {
  return pickArray(source, ['works', 'work_list', 'jobs', 'services_list']);
}

function pickCounters(lic: unknown): unknown[] {
  return pickArray(lic, ['counters', 'meters', 'pu']);
}

function markedNumber(text: string): string {
  const match = text.match(/№\s*([0-9A-Za-zА-Яа-я-]+)/);
  return match ? match[1] : '';
}

function counterNumber(c: Record<string, unknown>): string {
  return str(c.number ?? c.code ?? c.counter ?? c.num ?? c.serial) || markedNumber(str(c.name ?? c.title));
}

function counterIds(c: Record<string, unknown>): string[] {
  return [c.number, c.code, c.counter, c.num, c.serial, markedNumber(str(c.name ?? c.title))]
    .map((value) => normKey(value))
    .filter(Boolean);
}

function counterLabel(c: Record<string, unknown>): string {
  return normKey(c.tip ?? c.type ?? c.name ?? c.title ?? c.model);
}

function toIsoDate(v: string): string {
  const s = str(v);
  if (!s) return '';
  const dmy = s.match(/^(\d{2})\.(\d{2})\.(\d{4})$/);
  if (dmy) return `${dmy[3]}-${dmy[2]}-${dmy[1]}`;
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  return s;
}

function findCounter(
  counters: unknown[],
  number: string,
  modelHint = ''
): Record<string, unknown> | null {
  const byNumber = normKey(number);
  if (byNumber) {
    for (const raw of counters) {
      const c = asObj(raw);
      if (counterIds(c).includes(byNumber)) return c;
    }
  }

  const byModel = normKey(modelHint);
  if (!byModel) return null;
  const modelMatches = counters
    .map((raw) => asObj(raw))
    .filter((c) => {
      const label = counterLabel(c);
      return label && (label === byModel || label.includes(byModel) || byModel.includes(label));
    });
  return modelMatches.length === 1 ? modelMatches[0] : null;
}

function matchedCounter(counters: unknown[], number: string, modelHint = ''): Record<string, unknown> | null {
  return findCounter(counters, number, modelHint) ?? (counters.length === 1 ? asObj(counters[0]) : null);
}

function equipmentFromCounter(raw: unknown): ActMrrEquipment {
  const c = asObj(raw);
  return createEmptyActMrrEquipment({
    equip_id: str(c.counterId ?? c.id),
    model: str(c.tip ?? c.name ?? c.model),
    number: counterNumber(c),
    seal: counterSeal(c),
    amount: counterAmount(c),
    verify_date: counterVerifyDate(c),
    flow: counterFlow(c),
  });
}

function fillEquipmentFromCounters(row: ActMrrEquipment, counters: unknown[]): ActMrrEquipment {
  const matched = matchedCounter(counters, row.number, row.model);
  if (!matched) return row;
  const fromCounter = equipmentFromCounter(matched);
  return {
    ...row,
    equip_id: row.equip_id || fromCounter.equip_id,
    model: row.model || fromCounter.model,
    number: row.number || fromCounter.number,
    seal: row.seal || fromCounter.seal,
    amount: row.amount || fromCounter.amount,
    verify_date: row.verify_date || fromCounter.verify_date,
    flow: row.flow || fromCounter.flow,
  };
}

function dateText(value: unknown): string {
  if (typeof value === 'number') return '';
  const text = str(value);
  if (!text || text === '0' || /^\d$/.test(text)) return '';
  return text;
}

function counterVerifyDate(c: Record<string, unknown>): string {
  const raw = [
    c.poverka_date,
    c.verify_date,
    c.verifyDate,
    c.verification_date,
    c.verificationDate,
    c.check_date,
    c.checkDate,
  ]
    .map(dateText)
    .find(Boolean);
  return toIsoDate(raw ?? '');
}

function counterFlow(c: Record<string, unknown>): string {
  return str(c.flow ?? c.direction ?? c.gas_flow ?? c.gasFlow ?? c.ход ?? c.hod);
}

function counterAmount(c: Record<string, unknown>): string {
  return str(c.predIndice ?? c.pred_indice ?? c.indice ?? c.value ?? c.indication ?? c.reading);
}

function counterSeal(c: Record<string, unknown>): string {
  return str(c.seal ?? c.seal_number ?? c.sealNumber);
}

function workToEquipment(work: unknown, counters: unknown[]): ActMrrEquipment {
  const w = asObj(work);
  const workNumber = str(w.number ?? w.num ?? w.serial ?? w.code);
  const workModel = str(
    w.equipment ?? w.equipments ?? w.equipment_name ?? w.equip_name ?? w.model ?? w.name ?? w.title ?? w.mark
  );
  const matched = matchedCounter(counters, workNumber, workModel);
  const factory = matched ? counterNumber(matched) : '';

  return createEmptyActMrrEquipment({
    equip_id: str(w.id ?? w.equip_id ?? w.equipment_id ?? matched?.counterId ?? matched?.id),
    model: workModel || str(matched?.tip ?? matched?.name ?? matched?.model),
    number: factory || markedNumber(workModel) || workNumber,
    seal: matched ? counterSeal(matched) : '',
    amount: matched ? counterAmount(matched) : '',
    conclusion: '',
    verify_date: matched ? counterVerifyDate(matched) : '',
    flow: matched ? counterFlow(matched) : '',
  });
}

function firstText(data: Record<string, unknown>, keys: string[]): string {
  for (const key of keys) {
    const value = str(data[key]);
    if (value) return value;
  }
  return '';
}

/** Конвертация старых flat meter_* / meter2_* / meter3_* акта пломбирования. */
export function legacyPlombFieldsToEquipments(data: Record<string, unknown>): ActMrrEquipment[] {
  const slots: Array<{ model: string[]; number: string[]; seal: string[]; note: string[]; reading: string[] }> = [
    {
      model: ['meter_model', 'm1_model'],
      number: ['meter_number', 'm1_number'],
      seal: ['seal_number', 'm1_seal_number'],
      note: ['note', 'm1_note'],
      reading: ['meter_reading', 'm1_reading'],
    },
    {
      model: ['meter2_model', 'm2_model'],
      number: ['meter2_number', 'm2_number'],
      seal: ['meter2_seal_number', 'm2_seal_number'],
      note: ['meter2_note', 'm2_note'],
      reading: ['meter2_reading', 'm2_reading'],
    },
    {
      model: ['meter3_model', 'm3_model'],
      number: ['meter3_number', 'm3_number'],
      seal: ['meter3_seal_number', 'm3_seal_number'],
      note: ['meter3_note', 'm3_note'],
      reading: ['meter3_reading', 'm3_reading'],
    },
  ];

  const out: ActMrrEquipment[] = [];
  for (const slot of slots) {
    const model = firstText(data, slot.model);
    const number = firstText(data, slot.number);
    const seal = firstText(data, slot.seal);
    const conclusion = firstText(data, slot.note);
    const amount = firstText(data, slot.reading);
    if (!model && !number && !seal && !conclusion && !amount) continue;
    out.push(createEmptyActMrrEquipment({ model, number, seal, amount, conclusion }));
  }
  return out;
}

/** Конвертация старых flat mr1_*…mr3_* в equipments[]. */
export function legacyMrFieldsToEquipments(data: Record<string, unknown>): ActMrrEquipment[] {
  const out: ActMrrEquipment[] = [];
  for (let i = 1; i <= 3; i++) {
    const model = str(data[`mr${i}_model`]);
    const number = str(data[`mr${i}_number`]);
    const seal = str(data[`mr${i}_seal`]);
    const amount = str(data[`mr${i}_reading`]);
    const verify_date = str(data[`mr${i}_verify_date`]);
    const flow = str(data[`mr${i}_flow`]);
    if (!model && !number && !seal && !amount && !verify_date && !flow) continue;
    out.push(
      createEmptyActMrrEquipment({
        equip_id: '',
        model,
        number,
        seal,
        amount,
        conclusion: i === 1 ? str(data.mr_conclusion) : '',
        verify_date,
        flow,
      })
    );
  }
  return out;
}

export function normalizeActMrrEquipments(raw: unknown): ActMrrEquipment[] {
  if (!Array.isArray(raw)) return [];
  return raw.map((row) => {
    const r = asObj(row);
    return createEmptyActMrrEquipment({
      equip_id: str(r.equip_id ?? r.id),
      model: str(r.model),
      number: str(r.number),
      seal: str(r.seal),
      amount: str(r.amount ?? r.reading),
      conclusion: str(r.conclusion),
      verify_date: str(r.verify_date ?? r.verifyDate),
      flow: str(r.flow),
    });
  });
}

/**
 * Строит equipments из works заявки + counters ЛС.
 * Непустой `equipments` считаем уже заданным (сервер/сохранение).
 * Пустой массив не блокирует prefill из works+LIC.
 * Если works пуст — строки берутся из счётчиков лицевого счёта.
 */
export function buildActMrrEquipments(
  data: Record<string, unknown>,
  invoice?: unknown,
  lic?: unknown
): ActMrrEquipment[] {
  const counters = pickCounters(lic);

  if (Array.isArray(data.equipments) && data.equipments.length > 0) {
    return normalizeActMrrEquipments(data.equipments).map((row) => fillEquipmentFromCounters(row, counters));
  }

  const legacy = legacyMrFieldsToEquipments(data);
  if (legacy.length) return legacy.map((row) => fillEquipmentFromCounters(row, counters));

  const legacyPlomb = legacyPlombFieldsToEquipments(data);
  if (legacyPlomb.length) return legacyPlomb.map((row) => fillEquipmentFromCounters(row, counters));

  const works = pickWorksRows(invoice ?? data);
  if (!works.length) return counters.map(equipmentFromCounter);

  return works.map((w) => workToEquipment(w, counters));
}

/** Подмешивает equipments в initialData для actmrr и actplomb. */
export function applyActMrrEquipments(
  data: Record<string, unknown>,
  invoice?: unknown,
  lic?: unknown
): Record<string, unknown> {
  const equipments = buildActMrrEquipments(data, invoice, lic);
  const next = { ...data, equipments };
  // не тащим старые flat-ключи в форму
  for (let i = 1; i <= 3; i++) {
    delete next[`mr${i}_model`];
    delete next[`mr${i}_number`];
    delete next[`mr${i}_seal`];
    delete next[`mr${i}_verify_date`];
    delete next[`mr${i}_reading`];
    delete next[`mr${i}_flow`];
  }
  delete next.mr_conclusion;
  for (const key of [
    'meter_model',
    'meter_number',
    'meter_reading',
    'seal_number',
    'note',
    'meter2_model',
    'meter2_number',
    'meter2_reading',
    'meter2_seal_number',
    'meter2_note',
    'meter3_model',
    'meter3_number',
    'meter3_reading',
    'meter3_seal_number',
    'meter3_note',
    'm1_model',
    'm1_number',
    'm1_seal_number',
    'm1_note',
    'm1_reading',
    'm2_model',
    'm2_number',
    'm2_seal_number',
    'm2_note',
    'm2_reading',
    'm3_model',
    'm3_number',
    'm3_seal_number',
    'm3_note',
    'm3_reading',
  ]) {
    delete next[key];
  }
  return next;
}
