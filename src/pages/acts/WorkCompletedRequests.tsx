import React, { useEffect, useRef, useState } from 'react';
import { licsApi } from '../../api/licsApi';
import { pickArray, unwrapLic } from '../../domain/objects';
import { useAuthStore } from '../../store/authStore';
import { normalizeAddress } from '../../utils/formatters';
import styles from './WorkCompleted.module.css';

export interface RequestServiceRow {
  id: string;
  work_id: string;
  work: string;
  equip_id: string;
  equipment: string;
  unit: string;
  amount: number;
  price: number;
  sum: number;
  done: string;
}

export interface LicEquipmentItem {
  id: string;
  name: string;
  qty: string;
}

const EQ_KEYS = [
  'eq_boiler_mark',
  'eq_boiler_qty',
  'eq_stove_mark',
  'eq_stove_qty',
  'eq_convector_mark',
  'eq_convector_qty',
  'eq_pipe_mark',
  'eq_pipe_qty',
  'eq_other_mark',
  'eq_other_qty',
];

const str = (v: unknown) => (v === null || v === undefined ? '' : String(v).trim());

function asText(value: unknown): string {
  if (value && typeof value === 'object') return normalizeAddress(value) || '';
  return str(value);
}

function money(n: number): string {
  return Number(n || 0).toLocaleString('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function equipLabel(eq: any): string {
  const type = str(eq?.tip ?? eq?.type ?? eq?.kind);
  const rest = str(eq?.name ?? eq?.title ?? eq?.model ?? eq?.number ?? eq?.code);
  if (type && rest) {
    const typeLower = type.toLowerCase();
    const restLower = rest.toLowerCase();
    if (restLower === typeLower || restLower.startsWith(`${typeLower} `)) return rest;
    return `${type} ${rest}`;
  }
  return type || rest || 'Оборудование';
}

function equipmentQty(eq: any): string {
  const qty = eq?.qty ?? eq?.quantity ?? eq?.amount ?? eq?.count;
  if (qty === null || qty === undefined || qty === '') return '';
  return String(qty);
}

export function licEquipmentItems(list: unknown[]): LicEquipmentItem[] {
  return list.map((eq: any, index) => {
    const id = str(eq?.id ?? eq?.equip_id) || `name:${equipLabel(eq)}#${index}`;
    return { id, name: equipLabel(eq), qty: equipmentQty(eq) };
  });
}

function serviceFromAny(raw: unknown, index: number): RequestServiceRow {
  const row = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const amountRaw = Number(row.amount ?? row.qty ?? row.quantity);
  const amount = amountRaw > 0 ? amountRaw : 1;
  const price = Number(row.price ?? row.tarif) || 0;
  const sum = Number(row.sum) || Math.round(amount * price * 100) / 100;
  return {
    id: str(row.id) || `svc_${index + 1}`,
    work_id: str(row.work_id),
    work: str(row.work ?? row.service ?? row.name),
    equip_id: str(row.equip_id),
    equipment: str(row.equipment),
    unit: str(row.unit) || 'операция',
    amount,
    price,
    sum,
    done: str(row.done) || 'Да',
  };
}

export function servicesFromDetails(data: Record<string, unknown>): RequestServiceRow[] {
  if (Array.isArray(data.services) && data.services.length) {
    return data.services.map(serviceFromAny);
  }
  const rows: RequestServiceRow[] = [];
  for (let n = 1; n <= 20; n += 1) {
    const work = str(data[`svc${n}_name`]);
    if (!work && n > 5) break;
    if (!work) continue;
    const amountRaw = Number(data[`svc${n}_qty`]);
    const amount = amountRaw > 0 ? amountRaw : 1;
    const price = Number(data[`svc${n}_price`]) || 0;
    rows.push({
      id: `svc_${n}`,
      work_id: '',
      work,
      equip_id: '',
      equipment: '',
      unit: str(data[`svc${n}_unit`]) || 'операция',
      amount,
      price,
      sum: Math.round(amount * price * 100) / 100,
      done: str(data[`svc${n}_done`]) || 'Да',
    });
  }
  return rows;
}

function Section({
  step,
  title,
  hint,
  children,
}: {
  step: string;
  title: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <section className={styles.section}>
      <div className={styles.sectionHead}>
        <span className={styles.step}>{step}</span>
        <div>
          <h2>{title}</h2>
          {hint ? <p>{hint}</p> : null}
        </div>
      </div>
      {children}
    </section>
  );
}

function Field({
  label,
  required,
  optional,
  children,
}: {
  label: string;
  required?: boolean;
  optional?: boolean;
  children: React.ReactNode;
}) {
  return (
    <label className={styles.field}>
      <span>
        {label}
        {required ? <b>*</b> : null}
        {optional ? <em>необязательно</em> : null}
      </span>
      {children}
    </label>
  );
}

function SignaturePad({ value, onChange }: { value: string; onChange: (val: string) => void }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [isDrawing, setIsDrawing] = useState(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.width = canvas.offsetWidth;
    canvas.height = 160;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.strokeStyle = '#182e78';
      ctx.lineWidth = 2;
      ctx.lineCap = 'round';
    }
  }, []);

  const point = (e: React.MouseEvent | React.TouchEvent) => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const src = 'touches' in e ? e.touches[0] : e;
    if (!src) return null;
    return { x: src.clientX - rect.left, y: src.clientY - rect.top };
  };

  const startDrawing = (e: React.MouseEvent | React.TouchEvent) => {
    const canvas = canvasRef.current;
    const pos = point(e);
    if (!canvas || !pos) return;
    setIsDrawing(true);
    canvas.getContext('2d')?.beginPath();
    canvas.getContext('2d')?.moveTo(pos.x, pos.y);
  };

  const draw = (e: React.MouseEvent | React.TouchEvent) => {
    if (!isDrawing) return;
    const canvas = canvasRef.current;
    const pos = point(e);
    const ctx = canvas?.getContext('2d');
    if (!ctx || !pos) return;
    ctx.lineTo(pos.x, pos.y);
    ctx.stroke();
  };

  const endDrawing = () => {
    if (!isDrawing) return;
    setIsDrawing(false);
    const canvas = canvasRef.current;
    if (canvas) onChange(canvas.toDataURL('image/png'));
  };

  if (value && !isDrawing) {
    return (
      <div className={styles.signPreview}>
        <img src={value} alt="Подпись" />
        <button type="button" className={styles.signClear} onClick={() => onChange('')}>
          Очистить
        </button>
      </div>
    );
  }

  return (
    <div className={styles.signPad}>
      <div className={styles.signCanvasWrap}>
        <canvas
          ref={canvasRef}
          className={styles.signCanvas}
          onMouseDown={startDrawing}
          onMouseMove={draw}
          onMouseUp={endDrawing}
          onMouseLeave={endDrawing}
          onTouchStart={startDrawing}
          onTouchMove={draw}
          onTouchEnd={endDrawing}
        />
        {!isDrawing && !value ? <div className={styles.signHint}>Расписаться</div> : null}
      </div>
      <div className={styles.signActions}>
        <button type="button" onClick={() => onChange('')}>
          Очистить
        </button>
      </div>
    </div>
  );
}

interface FormState {
  act_number: string;
  act_date: string;
  act_time: string;
  request_kind: string;
  request_text: string;
  price_order_number: string;
  price_order_date: string;
  owner_name: string;
  object_address: string;
  house: string;
  apartment: string;
  owner_phone: string;
  lic: string;
  contract: string;
  note: string;
  technician_name: string;
  technician_position: string;
  technician_signature: string;
  owner_signature: string;
  services: RequestServiceRow[];
}

function stateFromData(data: Record<string, unknown>): FormState {
  const date = str(data.act_date).slice(0, 10);
  return {
    act_number: str(data.act_number),
    act_date: /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : new Date().toISOString().slice(0, 10),
    act_time: str(data.act_time),
    request_kind: str(data.request_kind),
    request_text: str(data.request_text),
    price_order_number: str(data.price_order_number),
    price_order_date: str(data.price_order_date).slice(0, 10),
    owner_name: str(data.owner_name),
    object_address: asText(data.object_address),
    house: str(data.house),
    apartment: str(data.apartment),
    owner_phone: str(data.owner_phone),
    lic: str(data.lic),
    contract: str(data.contract),
    note: str(data.note),
    technician_name: str(data.technician_name),
    technician_position: str(data.technician_position),
    technician_signature: str(data.technician_signature),
    owner_signature: str(data.owner_signature),
    services: servicesFromDetails(data),
  };
}

function validate(form: FormState): string {
  if (!form.act_number) return 'Укажите номер акта';
  if (!form.act_date) return 'Укажите дату акта';
  if (!form.owner_name) return 'Укажите ФИО абонента';
  if (!form.object_address) return 'Укажите адрес';
  if (!form.technician_name) return 'Укажите ФИО исполнителя';
  return '';
}

export function buildRequestActDetails(
  initialData: Record<string, unknown>,
  form: FormState,
  equipments: LicEquipmentItem[]
): Record<string, unknown> {
  const details: Record<string, unknown> = { ...initialData, ...form, lic_equipments: equipments };
  for (const key of EQ_KEYS) delete details[key];
  const slots = Math.max(form.services.length, 5);
  for (let n = 1; n <= slots; n += 1) {
    const row = form.services[n - 1];
    details[`svc${n}_name`] = row?.work || '';
    details[`svc${n}_unit`] = row?.work ? row.unit || 'операция' : '';
    details[`svc${n}_qty`] = row?.work ? row.amount : '';
    details[`svc${n}_price`] = row?.work ? row.price : '';
    details[`svc${n}_done`] = row?.work ? row.done || 'Да' : '';
  }
  return details;
}

interface WorkCompletedRequestsProps {
  initialData?: Record<string, unknown>;
  onSave: (data: Record<string, unknown>) => void | Promise<void>;
}

const WorkCompletedRequests: React.FC<WorkCompletedRequestsProps> = ({ initialData = {}, onSave }) => {
  const token = useAuthStore((s) => s.token);
  const [form, setForm] = useState<FormState>(() => stateFromData(initialData));
  const servicesKey = JSON.stringify(
    (Array.isArray(initialData.services) ? initialData.services : []).map((row) => {
      const item = row && typeof row === 'object' ? (row as Record<string, unknown>) : {};
      return [item.id, item.work_id, item.work, item.equip_id, item.equipment, item.amount, item.price, item.sum];
    })
  );

  useEffect(() => {
    setForm((prev) => {
      const incoming = servicesFromDetails(initialData);
      const services = incoming.map((row) => {
        const current = prev.services.find(
          (item) => item.id === row.id || (item.work_id && item.work_id === row.work_id && item.equip_id === row.equip_id)
        );
        return current ? { ...row, done: current.done } : row;
      });
      return { ...prev, services };
    });
  }, [servicesKey, initialData]);
  const [equipments, setEquipments] = useState<LicEquipmentItem[]>([]);
  const [equipmentsLoading, setEquipmentsLoading] = useState(false);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const code = form.lic.trim();
    if (!token || !code) {
      setEquipments([]);
      setEquipmentsLoading(false);
      return;
    }
    let cancelled = false;
    setEquipmentsLoading(true);
    licsApi
      .getLic(token, code)
      .then((res) => {
        if (cancelled) return;
        const lic = unwrapLic(res);
        const list = pickArray(lic, ['equipments', 'equips', 'equipment', 'devices', 'vdgo']);
        setEquipments(licEquipmentItems(list));
      })
      .catch(() => {
        if (!cancelled) setEquipments([]);
      })
      .finally(() => {
        if (!cancelled) setEquipmentsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [token, form.lic]);

  const total = form.services.reduce((sum, row) => sum + (row.work ? Number(row.sum) || 0 : 0), 0);

  const patch = (next: Partial<FormState>) => setForm((prev) => ({ ...prev, ...next }));

  const setDone = (id: string, done: string) => {
    setForm((prev) => ({
      ...prev,
      services: prev.services.map((row) => (row.id === id ? { ...row, done } : row)),
    }));
  };

  const submit = async () => {
    const message = validate(form);
    setError(message);
    if (message) return;
    setSaving(true);
    try {
      const snapshot =
        equipmentsLoading && !equipments.length && Array.isArray(initialData.lic_equipments)
          ? (initialData.lic_equipments as LicEquipmentItem[])
          : equipments;
      await onSave(buildRequestActDetails(initialData, form, snapshot));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className={styles.page}>
      <Section step="01" title="Реквизиты" hint="Номер акта, заявка и приказ прейскуранта.">
        <div className={styles.pair}>
          <Field label="Номер акта" required>
            <input value={form.act_number} onChange={(e) => patch({ act_number: e.target.value })} />
          </Field>
          <Field label="Дата акта" required>
            <input type="date" value={form.act_date} onChange={(e) => patch({ act_date: e.target.value })} />
          </Field>
        </div>
        <div className={styles.pair}>
          <Field label="Время" optional>
            <input type="time" value={form.act_time} onChange={(e) => patch({ act_time: e.target.value })} />
          </Field>
          <Field label="Характер заявки" optional>
            <input value={form.request_kind} onChange={(e) => patch({ request_kind: e.target.value })} />
          </Field>
        </div>
        <Field label="Текст заявки" optional>
          <textarea rows={3} value={form.request_text} onChange={(e) => patch({ request_text: e.target.value })} />
        </Field>
        <div className={styles.pair}>
          <Field label="Приказ прейскуранта №" optional>
            <input value={form.price_order_number} onChange={(e) => patch({ price_order_number: e.target.value })} />
          </Field>
          <Field label="Дата приказа" optional>
            <input type="date" value={form.price_order_date} onChange={(e) => patch({ price_order_date: e.target.value })} />
          </Field>
        </div>
      </Section>

      <Section step="02" title="Абонент" hint="Кто принимает работы и где объект.">
        <Field label="ФИО абонента" required>
          <input value={form.owner_name} onChange={(e) => patch({ owner_name: e.target.value })} />
        </Field>
        <Field label="Адрес" required>
          <textarea rows={2} value={form.object_address} onChange={(e) => patch({ object_address: e.target.value })} />
        </Field>
        <div className={styles.pair}>
          <Field label="Дом" optional>
            <input value={form.house} onChange={(e) => patch({ house: e.target.value })} />
          </Field>
          <Field label="Квартира" optional>
            <input value={form.apartment} onChange={(e) => patch({ apartment: e.target.value })} />
          </Field>
        </div>
        <div className={styles.pair}>
          <Field label="Телефон" optional>
            <input value={form.owner_phone} onChange={(e) => patch({ owner_phone: e.target.value })} />
          </Field>
          <Field label="Лицевой счёт" optional>
            <input value={form.lic} onChange={(e) => patch({ lic: e.target.value })} />
          </Field>
        </div>
        <Field label="Договор" optional>
          <input value={form.contract} onChange={(e) => patch({ contract: e.target.value })} />
        </Field>
        <Field label="Примечание" optional>
          <textarea rows={2} value={form.note} onChange={(e) => patch({ note: e.target.value })} />
        </Field>
      </Section>

      <Section step="03" title="Оборудование" hint="Список с лицевого счёта. Добавить своё нельзя.">
        <div className={styles.cardHead}>
          <h3 className={styles.cardTitle}>С лицевого счёта</h3>
          <span className={styles.count}>{equipments.length}</span>
        </div>
        {equipmentsLoading ? (
          <p className={styles.empty}>Данные получаются</p>
        ) : equipments.length > 0 ? (
          <div className={styles.chips}>
            {equipments.map((eq) => (
              <span key={eq.id} className={styles.equipItem}>
                {eq.name}
              </span>
            ))}
          </div>
        ) : (
          <p className={styles.empty}>
            {form.lic.trim() ? 'Оборудований не найдено' : 'Оборудование появится после указания лицевого счёта.'}
          </p>
        )}
      </Section>

      <Section step="04" title="Услуги" hint="Строки берутся из заявки. Здесь можно отметить, выполнена ли работа.">
        {form.services.length === 0 ? (
          <p className={styles.empty}>В заявке нет работ.</p>
        ) : (
          form.services.map((row, index) => (
            <article key={row.id} className={styles.card}>
              <div className={styles.cardHead}>
                <h3 className={styles.cardTitle}>{row.work || `Услуга ${index + 1}`}</h3>
              </div>
              <p className={styles.hint}>
                {row.equipment || 'Без оборудования'}
                {` · ${row.amount} ${row.unit || 'операция'}`}
                {` · ${money(row.price)} · ${money(row.sum)}`}
              </p>
              <Field label="Выполнено">
                <select value={row.done} onChange={(e) => setDone(row.id, e.target.value)}>
                  <option value="Да">Да</option>
                  <option value="Нет">Нет</option>
                </select>
              </Field>
            </article>
          ))
        )}
        <div className={styles.total}>
          <span>Итого по выбранным услугам</span>
          <strong>{money(total)}</strong>
        </div>
      </Section>

      <Section step="05" title="Подписи" hint="Исполнитель и заказчик.">
        <div className={styles.pair}>
          <Field label="ФИО исполнителя" required>
            <input value={form.technician_name} onChange={(e) => patch({ technician_name: e.target.value })} />
          </Field>
          <Field label="Должность исполнителя" optional>
            <input value={form.technician_position} onChange={(e) => patch({ technician_position: e.target.value })} />
          </Field>
        </div>
        <Field label="Подпись исполнителя" optional>
          <SignaturePad value={form.technician_signature} onChange={(technician_signature) => patch({ technician_signature })} />
        </Field>
        <Field label="Подпись заказчика" optional>
          <SignaturePad value={form.owner_signature} onChange={(owner_signature) => patch({ owner_signature })} />
        </Field>
      </Section>

      {error ? <p className={styles.error}>{error}</p> : null}
      <div className={styles.footer}>
        <button type="button" className={styles.save} disabled={saving} onClick={submit}>
          {saving ? 'Сохранение...' : 'Сохранить акт'}
        </button>
      </div>
    </div>
  );
};

export default WorkCompletedRequests;
