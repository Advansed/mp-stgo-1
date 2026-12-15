import React, { useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import {
  IonContent,
  IonPage,
  IonHeader,
  IonToolbar,
  IonTitle,
  IonButtons,
  IonBackButton,
  IonButton,
  IonIcon,
  IonModal,
  IonToast,
} from '@ionic/react';
import { printOutline, saveOutline } from 'ionicons/icons';
import styles from './WorkCompleted.module.css';
import WorkCompletedPrint, { type WorkCompletedPrintData } from './WorkCompletedPrint';
import printStyles from './WorkCompletedPrint.module.css';
import { SH_2_CHECKBOX_LABELS } from '../../features/acts/configs/htmlWc';
import { licsApi } from '../../api/licsApi';
import { getWorks, type PriceWork } from '../../api/worksApi';
import { pickArray, unwrapLic } from '../../domain/objects';
import { useAuthStore } from '../../store/authStore';
import {
  createEmptyService,
  validateWorkCompletedForm,
  type ActServiceRow,
  type WorkCompletedFormData,
} from './workCompletedAct';

export type { WorkCompletedFormData };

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
  hint,
  children,
}: {
  label: string;
  required?: boolean;
  optional?: boolean;
  hint?: string;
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
      {hint ? <small className={styles.hint}>{hint}</small> : null}
    </label>
  );
}

function getMonthName(monthIndex: number): string {
  const months = [
    'января', 'февраля', 'марта', 'апреля', 'мая', 'июня',
    'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря',
  ];
  return months[monthIndex];
}

/** Поля для бланка: число, месяц словом, год двумя цифрами */
export function deriveActDateParts(act_date: string): {
  act_day: string;
  act_month: string;
  act_year: string;
} {
  const iso = (act_date || '').trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) {
    return { act_day: '', act_month: '', act_year: '' };
  }
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  if (dt.getFullYear() !== y || dt.getMonth() !== m - 1 || dt.getDate() !== d) {
    return { act_day: '', act_month: '', act_year: '' };
  }
  return {
    act_day: String(d),
    act_month: getMonthName(dt.getMonth()),
    act_year: String(y).slice(-2),
  };
}

export type EquipmentKind = 'pipe' | 'boiler' | 'stove' | 'convector' | 'heater' | 'other';

export const EQUIPMENT_KIND_LABELS: Record<EquipmentKind, string> = {
  pipe: 'Газопровод',
  boiler: 'Котёл',
  stove: 'Плита',
  convector: 'Конвектор',
  heater: 'Водонагреватель',
  other: 'Иное',
};

export const EQUIPMENT_KINDS: EquipmentKind[] = ['pipe', 'boiler', 'stove', 'convector', 'heater', 'other'];

/** Строка оборудования: тип + поля (для pipe — свои, для приборов — mark/qty/дата/кВт) */
export interface EquipmentRow {
  id: string;
  kind: EquipmentKind;
  pipeBrand: string;
  pipeLength: string;
  pipeDiameter: string;
  shutoffDevice: string;
  pipeDate: string;
  mark: string;
  qty: string;
  mfgDate: string;
  powerKw: string;
  description: string;
}

function newEquipmentId(): string {
  return `eq_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export function createEmptyEquipment(kind: EquipmentKind): EquipmentRow {
  const base: EquipmentRow = {
    id: newEquipmentId(),
    kind,
    pipeBrand: '',
    pipeLength: '',
    pipeDiameter: '',
    shutoffDevice: '',
    pipeDate: '',
    mark: '',
    qty: '',
    mfgDate: '',
    powerKw: '',
    description: '',
  };
  switch (kind) {
    case 'pipe':
      return {
        ...base,
        pipeBrand: 'ПЭ 80',
        pipeDiameter: '63',
        shutoffDevice: 'Кран шаровой',
      };
    case 'boiler':
      return { ...base, qty: '1', powerKw: '24' };
    case 'stove':
      return { ...base, qty: '1', powerKw: '10' };
    case 'convector':
      return { ...base, qty: '0' };
    case 'heater':
      return { ...base, qty: '0' };
    default:
      return base;
  }
}

/** Один учётный узел: счётчик + список оборудования + площади и жильцы */
export interface MeterWithEquipment {
  id: string;
  meterType: string;
  meterNumber: string;
  meterValue: string;
  meterSeal: string;
  meterColor: string;
  equipment: EquipmentRow[];
  livingArea: string;
  nonlivingArea: string;
  residentsCount: string;
}

function newMeterId(): string {
  return `m_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 9)}`;
}

export function createEmptyMeter(): MeterWithEquipment {
  return {
    id: newMeterId(),
    meterType: '4',
    meterNumber: '',
    meterValue: '',
    meterSeal: '',
    meterColor: 'красный',
    equipment: [],
    livingArea: '',
    nonlivingArea: '',
    residentsCount: '',
  };
}

/** Совместимость со старым плоским JSON: берём первый экземпляр каждого типа, «иное» — склейка всех */
function legacyFieldsFromMeter(m: MeterWithEquipment) {
  const first = (k: EquipmentKind) => m.equipment.find((e) => e.kind === k);
  const allOther = m.equipment.filter((e) => e.kind === 'other');
  const pipe = first('pipe');
  const boiler = first('boiler');
  const stove = first('stove');
  const convector = first('convector');
  const heater = first('heater');
  return {
    pipeBrand: pipe?.pipeBrand ?? '',
    pipeLength: pipe?.pipeLength ?? '',
    pipeDiameter: pipe?.pipeDiameter ?? '',
    shutoffDevice: pipe?.shutoffDevice ?? '',
    pipeDate: pipe?.pipeDate ?? '',
    boilerMark: boiler?.mark ?? '',
    boilerQty: boiler?.qty ?? '',
    boilerDate: boiler?.mfgDate ?? '',
    boilerPower: boiler?.powerKw ?? '',
    stoveMark: stove?.mark ?? '',
    stoveQty: stove?.qty ?? '',
    stoveDate: stove?.mfgDate ?? '',
    stovePower: stove?.powerKw ?? '',
    convectorMark: convector?.mark ?? '',
    convectorQty: convector?.qty ?? '',
    convectorDate: convector?.mfgDate ?? '',
    convectorPower: convector?.powerKw ?? '',
    heaterMark: heater?.mark ?? '',
    heaterQty: heater?.qty ?? '',
    heaterDate: heater?.mfgDate ?? '',
    heaterPower: heater?.powerKw ?? '',
    otherEquipment: allOther
      .map((e) => e.description.trim())
      .filter(Boolean)
      .join('; '),
  };
}

interface FormData extends WorkCompletedFormData {}

export interface WorkCompletedFormHandle {
  getFormData(): WorkCompletedFormData;
  validate(): { ok: boolean; message?: string };
}

export interface WorkCompletedProps {
  embedded?: boolean;
  defaultBackHref?: string;
  /** YYYY-MM-DD с бэка / родителя; day и month для бланка считаются через deriveActDateParts */
  initialActDate?: string;
  initialValues?: Partial<WorkCompletedFormData>;
  formRef?: React.Ref<WorkCompletedFormHandle>;
  /** Номер акта с сервера (read-only подсказка) */
  serverActNumber?: string;
  onSave?: () => void;
  saving?: boolean;
}

function normalizeActDateYmd(v: string | undefined): string {
  if (!v) return '';
  const s = String(v).trim().slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : '';
}

function equipLabel(eq: any): string {
  const type = String(eq?.tip ?? eq?.type ?? eq?.kind ?? '').trim();
  const rest = String(eq?.name ?? eq?.title ?? eq?.model ?? eq?.number ?? eq?.code ?? '').trim();
  if (type && rest) {
    const typeLower = type.toLowerCase();
    const restLower = rest.toLowerCase();
    if (restLower === typeLower || restLower.startsWith(`${typeLower} `)) return rest;
    return `${type} ${rest}`;
  }
  return type || rest || 'Оборудование';
}

function money(n: number): string {
  return Number(n || 0).toLocaleString('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function MeterBundle({
  index,
  meter: m,
  onPatchMeter,
  onRemove,
  canRemove,
}: {
  index: number;
  meter: MeterWithEquipment;
  onPatchMeter: (patch: Partial<Omit<MeterWithEquipment, 'equipment'>>) => void;
  onRemove: () => void;
  canRemove: boolean;
}) {
  const n = index + 1;
  return (
    <div className={styles.card}>
      <div className={styles.cardHead}>
        <h3 className={styles.cardTitle}>Учётный узел №{n}</h3>
        <button type="button" className={styles.trash} disabled={!canRemove} onClick={onRemove}>
          Удалить
        </button>
      </div>
      <div className={styles.pair}>
        <Field label="Тип G" optional>
          <input value={m.meterType} placeholder="например, 4" onChange={(e) => onPatchMeter({ meterType: e.target.value })} />
        </Field>
        <Field label="Заводской №" optional>
          <input value={m.meterNumber} placeholder="номер прибора" onChange={(e) => onPatchMeter({ meterNumber: e.target.value })} />
        </Field>
        <Field label="Показания, м³" optional>
          <input value={m.meterValue} placeholder="целое или с десятичными" onChange={(e) => onPatchMeter({ meterValue: e.target.value })} />
        </Field>
        <Field label="Пломба" optional>
          <input value={m.meterSeal} placeholder="№ пломбы" onChange={(e) => onPatchMeter({ meterSeal: e.target.value })} />
        </Field>
        <Field label="Цвет пломбы" optional>
          <select value={m.meterColor} onChange={(e) => onPatchMeter({ meterColor: e.target.value })}>
            <option value="красный">красный</option>
            <option value="синий">синий</option>
            <option value="зеленый">зеленый</option>
            <option value="желтый">желтый</option>
          </select>
        </Field>
      </div>
      <div className={styles.pair}>
        <Field label="Жилая площадь, м²" optional>
          <input value={m.livingArea} placeholder="м²" onChange={(e) => onPatchMeter({ livingArea: e.target.value })} />
        </Field>
        <Field label="Нежилая площадь, м²" optional>
          <input value={m.nonlivingArea} placeholder="м²" onChange={(e) => onPatchMeter({ nonlivingArea: e.target.value })} />
        </Field>
        <Field label="Количество проживающих" optional>
          <input value={m.residentsCount} placeholder="чел." onChange={(e) => onPatchMeter({ residentsCount: e.target.value })} />
        </Field>
      </div>
    </div>
  );
}

const WorkCompleted: React.FC<WorkCompletedProps> = ({
  embedded = false,
  defaultBackHref = '/home',
  initialActDate,
  initialValues,
  formRef,
  serverActNumber,
  onSave,
  saving = false,
}) => {
  const [formData, setFormData] = useState<FormData>({
    actNumber: '',
    act_date: normalizeActDateYmd(initialActDate) || new Date().toISOString().split('T')[0],
    inspectorName: '',
    subscriberFullname: '',
    address: '',
    personalAccount: '',
    idDocument: '',
    subscriberSecond: '',
    idDocumentSecond: '',
    inspectionDate: new Date().toISOString().split('T')[0],
    inspectionTime: '',
    inspectionResult: 'Замечаний нет',
    meters: [createEmptyMeter()],
    services: [],
    conclusion: 'Газовое оборудование находится в исправном состоянии. Замечаний нет.',
    recommendations: 'Своевременно проходить техническое обслуживание.',
    inspectorSignature: false,
    subscriberSignature: false,
    serviceChecks: Array.from({ length: 16 }, () => false),
    workConfirmed: false,
    instructPassed: false,
    subscriberPhone: '',
    gbu: 'no',
    rating: '2',
    generalNote: '',
  });

  const token = useAuthStore((s) => s.token);
  const [accountEquipments, setAccountEquipments] = useState<any[]>([]);
  const [equipmentsLoading, setEquipmentsLoading] = useState(false);
  const [priceWorks, setPriceWorks] = useState<PriceWork[]>([]);
  const [worksLoading, setWorksLoading] = useState(false);
  const [openServiceId, setOpenServiceId] = useState('');
  const [priceSearch, setPriceSearch] = useState('');
  const [showToast, setShowToast] = useState(false);
  const [toastMessage, setToastMessage] = useState('');
  const [isPrintModalOpen, setIsPrintModalOpen] = useState(false);
  const [printData, setPrintData] = useState<WorkCompletedPrintData | null>(null);
  const printIframeRef = useRef<HTMLIFrameElement>(null);

  useImperativeHandle(
    formRef,
    () => ({
      getFormData: () => formData,
      validate: () => validateWorkCompletedForm(formData),
    }),
    [formData]
  );

  useEffect(() => {
    if (!initialValues || Object.keys(initialValues).length === 0) return;
    setFormData((prev) => ({
      ...prev,
      ...initialValues,
      meters: initialValues.meters?.length ? initialValues.meters : prev.meters,
      services: Array.isArray(initialValues.services) ? initialValues.services : prev.services,
      serviceChecks: initialValues.serviceChecks?.length
        ? initialValues.serviceChecks
        : prev.serviceChecks,
    }));
  }, [initialValues]);

  useEffect(() => {
    const ymd = normalizeActDateYmd(initialActDate);
    if (!ymd) return;
    setFormData((prev) => (prev.act_date === ymd ? prev : { ...prev, act_date: ymd }));
  }, [initialActDate]);

  useEffect(() => {
    const code = formData.personalAccount.trim();
    if (!token || !code) {
      setAccountEquipments([]);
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
        setAccountEquipments(pickArray(lic, ['equipments', 'equips', 'equipment', 'devices', 'vdgo']));
      })
      .catch(() => {
        if (!cancelled) setAccountEquipments([]);
      })
      .finally(() => {
        if (!cancelled) setEquipmentsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [token, formData.personalAccount]);

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    setWorksLoading(true);
    getWorks(token)
      .then((list) => {
        if (!cancelled) setPriceWorks(list);
      })
      .catch(() => {
        if (!cancelled) setPriceWorks([]);
      })
      .finally(() => {
        if (!cancelled) setWorksLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [token]);

  const filteredPriceWorks = useMemo(() => {
    const query = priceSearch.trim().toLowerCase();
    if (!query) return priceWorks;
    return priceWorks.filter((work) => work.name.toLowerCase().includes(query));
  }, [priceWorks, priceSearch]);

  const servicesTotal = formData.services.reduce((sum, row) => sum + (row.work_id ? Number(row.sum) || 0 : 0), 0);

  const handleInputChange = <K extends keyof FormData>(field: K, value: FormData[K]) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
  };

  const setServiceCheck = (index: number, checked: boolean) => {
    setFormData((prev) => {
      const next = [...prev.serviceChecks];
      next[index] = checked;
      return { ...prev, serviceChecks: next };
    });
  };

  const patchMeter = (index: number, patch: Partial<Omit<MeterWithEquipment, 'equipment'>>) => {
    setFormData((prev) => ({
      ...prev,
      meters: prev.meters.map((row, i) => (i === index ? { ...row, ...patch } : row)),
    }));
  };

  const addService = () => {
    const row = createEmptyService();
    setFormData((prev) => ({ ...prev, services: [...prev.services, row] }));
    setOpenServiceId(row.id);
    setPriceSearch('');
  };

  const removeService = (id: string) => {
    setFormData((prev) => ({ ...prev, services: prev.services.filter((row) => row.id !== id) }));
    setOpenServiceId((current) => (current === id ? '' : current));
  };

  const patchService = (id: string, patch: Partial<ActServiceRow>) => {
    setFormData((prev) => ({
      ...prev,
      services: prev.services.map((row) => {
        if (row.id !== id) return row;
        const next = { ...row, ...patch };
        next.sum = Math.round((Number(next.amount) || 0) * (Number(next.price) || 0) * 100) / 100;
        return next;
      }),
    }));
  };

  const addMeter = () => {
    setFormData((prev) => ({ ...prev, meters: [...prev.meters, createEmptyMeter()] }));
  };

  const removeMeter = (index: number) => {
    setFormData((prev) => {
      if (prev.meters.length <= 1) return prev;
      return { ...prev, meters: prev.meters.filter((_, i) => i !== index) };
    });
  };

  const handlePrint = () => {
    setPrintData(formData as unknown as WorkCompletedPrintData);
    setIsPrintModalOpen(true);
    setToastMessage('Предпросмотр открыт. Нажмите «Печать» в модальном окне.');
    setShowToast(true);
  };

  const handleSave = () => {
    const { act_day, act_month, act_year } = deriveActDateParts(formData.act_date);
    const m0 = formData.meters[0];
    const legacyFirst = m0
      ? {
          meter1Type: m0.meterType,
          meter1Number: m0.meterNumber,
          meter1Value: m0.meterValue,
          meter1Seal: m0.meterSeal,
          meter1Color: m0.meterColor,
          ...legacyFieldsFromMeter(m0),
          livingArea: m0.livingArea,
          nonlivingArea: m0.nonlivingArea,
          residentsCount: m0.residentsCount,
        }
      : {};
    const payload = {
      ...formData,
      act_day,
      act_month,
      act_year,
      actDay: act_day,
      actMonth: act_month,
      actYear: act_year,
      ...legacyFirst,
    };
    localStorage.setItem('actFormData', JSON.stringify(payload));
    setToastMessage('Черновик сохранён локально');
    setShowToast(true);
  };

  const dateHint = (() => {
    const { act_day, act_month, act_year } = deriveActDateParts(formData.act_date);
    if (!act_day) return 'Выберите дату — для бланка подставятся день и месяц.';
    return `Для бланка: день «${act_day}», месяц «${act_month}», год «20${act_year}».`;
  })();

  const formInner = (
    <>
      <Section step="01" title="Номер и дата акта" hint="Номер по журналу и дата составления.">
        <div className={styles.pair}>
          <Field
            label="Номер (ААА №)"
            optional
            hint={serverActNumber ? `Номер акта в системе: ${serverActNumber}` : 'Внутренний номер акта'}
          >
            <input
              value={formData.actNumber}
              placeholder="по журналу"
              onChange={(e) => handleInputChange('actNumber', e.target.value)}
            />
          </Field>
          <Field label="Дата акта" optional hint={dateHint}>
            <input type="date" value={formData.act_date} onChange={(e) => handleInputChange('act_date', e.target.value)} />
          </Field>
        </div>
      </Section>

      <Section step="02" title="Стороны" hint="Кто проводил осмотр и данные абонента.">
        <div className={styles.pair}>
          <Field label="Представитель ГРО" required hint="Кто проводил осмотр">
            <input
              value={formData.inspectorName}
              placeholder="ФИО полностью"
              onChange={(e) => handleInputChange('inspectorName', e.target.value)}
            />
          </Field>
          <Field label="Абонент" required>
            <input
              value={formData.subscriberFullname}
              placeholder="ФИО"
              onChange={(e) => handleInputChange('subscriberFullname', e.target.value)}
            />
          </Field>
        </div>
        <Field label="Адрес объекта" required>
          <input
            value={formData.address}
            placeholder="полный адрес"
            onChange={(e) => handleInputChange('address', e.target.value)}
          />
        </Field>
        <div className={styles.pair}>
          <Field label="Лицевой счёт" required>
            <input
              value={formData.personalAccount}
              placeholder="л/с"
              onChange={(e) => handleInputChange('personalAccount', e.target.value)}
            />
          </Field>
          <Field label="Документ, удостоверяющий личность" optional>
            <input
              value={formData.idDocument}
              placeholder="серия, номер, кем выдан"
              onChange={(e) => handleInputChange('idDocument', e.target.value)}
            />
          </Field>
        </div>
        <div className={styles.pair}>
          <Field label="Второе лицо при осмотре" optional>
            <input
              value={formData.subscriberSecond}
              placeholder="ФИО собственника / представителя"
              onChange={(e) => handleInputChange('subscriberSecond', e.target.value)}
            />
          </Field>
          <Field label="Документ второго лица" optional>
            <input
              value={formData.idDocumentSecond}
              placeholder="при необходимости"
              onChange={(e) => handleInputChange('idDocumentSecond', e.target.value)}
            />
          </Field>
        </div>
      </Section>

      <Section step="03" title="Осмотр" hint="Когда проверили объект и что увидели.">
        <div className={styles.pair}>
          <Field label="Дата проверки" optional>
            <input
              type="date"
              value={formData.inspectionDate}
              onChange={(e) => handleInputChange('inspectionDate', e.target.value)}
            />
          </Field>
          <Field label="Время" optional>
            <input
              type="time"
              value={formData.inspectionTime}
              onChange={(e) => handleInputChange('inspectionTime', e.target.value)}
            />
          </Field>
        </div>
        <Field label="Результат осмотра" optional>
          <textarea
            rows={3}
            value={formData.inspectionResult}
            placeholder="что выявлено"
            onChange={(e) => handleInputChange('inspectionResult', e.target.value)}
          />
        </Field>
      </Section>

      <Section
        step="04"
        title="Счётчики, оборудование и услуги"
        hint="Оборудование берётся с лицевого счёта. Услуги добавляются строками из прейскуранта."
      >
        {formData.meters.map((meter, index) => (
          <MeterBundle
            key={meter.id}
            index={index}
            meter={meter}
            onPatchMeter={(patch) => patchMeter(index, patch)}
            onRemove={() => removeMeter(index)}
            canRemove={formData.meters.length > 1}
          />
        ))}
        <button type="button" className={styles.chip} onClick={addMeter}>
          + Добавить счётчик
        </button>

        <div>
          <div className={styles.cardHead}>
            <h3 className={styles.cardTitle}>Оборудование лицевого счёта</h3>
            <span className={styles.count}>{accountEquipments.length}</span>
          </div>
          {equipmentsLoading ? (
            <p className={styles.empty}>Данные получаются</p>
          ) : accountEquipments.length > 0 ? (
            <div className={styles.chips}>
              {accountEquipments.map((eq, index) => (
                <span key={`${String(eq?.id || eq?.equip_id || 'eq')}#${index}`} className={styles.equipItem}>
                  {equipLabel(eq)}
                </span>
              ))}
            </div>
          ) : (
            <p className={styles.empty}>
              {formData.personalAccount.trim()
                ? 'Оборудований не найдено'
                : 'Оборудование появится после указания лицевого счёта.'}
            </p>
          )}
        </div>

        <div>
          <div className={styles.cardHead}>
            <h3 className={styles.cardTitle}>Услуги</h3>
            <button type="button" className={styles.chip} onClick={addService}>
              + Добавить услугу
            </button>
          </div>
          {formData.services.length === 0 ? (
            <p className={styles.empty}>Услуги пока не добавлены. Добавьте строку и выберите работу из прейскуранта.</p>
          ) : (
            formData.services.map((row, index) => {
              const open = openServiceId === row.id;
              return (
                <article key={row.id} className={styles.card}>
                  <div className={styles.cardHead}>
                    <h3 className={styles.cardTitle}>{row.work || `Услуга ${index + 1}`}</h3>
                    <button type="button" className={styles.trash} onClick={() => removeService(row.id)}>
                      Удалить
                    </button>
                  </div>
                  <Field label="Прейскурант" required>
                    <button
                      type="button"
                      className={styles.picker}
                      onClick={() => {
                        setOpenServiceId(open ? '' : row.id);
                        setPriceSearch('');
                      }}
                    >
                      {worksLoading ? 'Загружаем прейскурант…' : row.work || 'Выберите услугу'}
                    </button>
                    {open && (
                      <div className={styles.menu}>
                        <input
                          type="search"
                          className={styles.menuSearch}
                          placeholder="Найти услугу"
                          value={priceSearch}
                          onChange={(e) => setPriceSearch(e.target.value)}
                        />
                        {worksLoading ? (
                          <p>Загрузка…</p>
                        ) : filteredPriceWorks.length === 0 ? (
                          <p>{priceWorks.length ? 'Ничего не найдено' : 'Прейскурант пуст'}</p>
                        ) : (
                          filteredPriceWorks.map((work) => (
                            <button
                              type="button"
                              key={work.id}
                              className={row.work_id === work.id ? styles.menuSelected : undefined}
                              onClick={() => {
                                patchService(row.id, { work_id: work.id, work: work.name, price: work.price });
                                setOpenServiceId('');
                                setPriceSearch('');
                              }}
                            >
                              {work.name}
                              <small>{money(work.price)}</small>
                            </button>
                          ))
                        )}
                      </div>
                    )}
                  </Field>
                  <div className={styles.pair}>
                    <Field label="Оборудование" optional>
                      <select
                        value={row.equip_id || (row.equipment ? `name:${row.equipment}` : '')}
                        onChange={(e) => {
                          const equipId = e.target.value;
                          const selected = accountEquipments.find((eq) => {
                            const id = String(eq?.id || eq?.equip_id || '');
                            return id === equipId || `name:${equipLabel(eq)}` === equipId;
                          });
                          patchService(row.id, {
                            equip_id: selected ? String(selected.id || selected.equip_id || '') : '',
                            equipment: selected ? equipLabel(selected) : '',
                          });
                        }}
                      >
                        <option value="">Без оборудования</option>
                        {accountEquipments.map((eq, eqIndex) => {
                          const id = String(eq?.id || eq?.equip_id || '');
                          const value = id || `name:${equipLabel(eq)}`;
                          return (
                            <option key={`${value}#${eqIndex}`} value={value}>
                              {equipLabel(eq)}
                            </option>
                          );
                        })}
                      </select>
                    </Field>
                    <Field label="Количество">
                      <input
                        type="number"
                        min={1}
                        step={1}
                        inputMode="numeric"
                        value={row.amount}
                        onChange={(e) => patchService(row.id, { amount: Math.max(1, Number(e.target.value) || 1) })}
                      />
                    </Field>
                  </div>
                  <p className={styles.hint}>
                    {row.work_id ? `${money(row.price)} · ${money(row.sum)}` : 'Выберите услугу по прейскуранту'}
                  </p>
                </article>
              );
            })
          )}
          <div className={styles.total}>
            <span>Итого по выбранным услугам</span>
            <strong>{money(servicesTotal)}</strong>
          </div>
        </div>
      </Section>

      <Section step="05" title="Техническое обслуживание" hint="Отметьте выполненные пункты и оценку работ.">
        {Array.from({ length: 16 }).map((_, i) => (
          <label key={i} className={styles.check}>
            <input
              type="checkbox"
              checked={formData.serviceChecks[i]}
              onChange={(e) => setServiceCheck(i, e.target.checked)}
            />
            <span>{SH_2_CHECKBOX_LABELS[i] ?? `Пункт ${i + 1}`}</span>
          </label>
        ))}
        <label className={styles.check}>
          <input
            type="checkbox"
            checked={formData.workConfirmed}
            onChange={(e) => handleInputChange('workConfirmed', e.target.checked)}
          />
          <span>
            По выполненным работам по договору технического обслуживания (ремонта) ВДГО и (или) ВКГО проведено в полном объеме, претензий не имею.
          </span>
        </label>
        <label className={styles.check}>
          <input
            type="checkbox"
            checked={formData.instructPassed}
            onChange={(e) => handleInputChange('instructPassed', e.target.checked)}
          />
          <span>Проведен инструктаж по безопасному пользованию газом в быту.</span>
        </label>
        <div className={styles.pair}>
          <Field label="Номер телефона абонента" optional>
            <input
              value={formData.subscriberPhone}
              placeholder="телефон"
              onChange={(e) => handleInputChange('subscriberPhone', e.target.value)}
            />
          </Field>
          <Field label="Наличие ГБУ" optional>
            <select
              value={formData.gbu}
              onChange={(e) => handleInputChange('gbu', e.target.value as FormData['gbu'])}
            >
              <option value="yes">Да</option>
              <option value="no">Нет</option>
            </select>
          </Field>
        </div>
        <Field label="Оценка работ по ТО ВДГО" optional>
          <select
            value={formData.rating}
            onChange={(e) => handleInputChange('rating', e.target.value as FormData['rating'])}
          >
            <option value="bad">Неуд.</option>
            <option value="2">2</option>
            <option value="3">3</option>
            <option value="4">4</option>
            <option value="excellent">Отл.</option>
          </select>
        </Field>
        <Field label="Примечание" optional>
          <textarea
            rows={2}
            value={formData.generalNote}
            placeholder="доп. примечание"
            onChange={(e) => handleInputChange('generalNote', e.target.value)}
          />
        </Field>
      </Section>

      <Section step="06" title="Заключение" hint="Итог осмотра и что рекомендовать абоненту.">
        <Field label="Заключение" optional>
          <textarea
            rows={3}
            value={formData.conclusion}
            placeholder="итог осмотра"
            onChange={(e) => handleInputChange('conclusion', e.target.value)}
          />
        </Field>
        <Field label="Рекомендации абоненту" optional>
          <textarea
            rows={3}
            value={formData.recommendations}
            placeholder="что рекомендовать"
            onChange={(e) => handleInputChange('recommendations', e.target.value)}
          />
        </Field>
      </Section>

      <Section step="07" title="Подписи" hint="Отметки после подписи на бумаге.">
        <label className={styles.check}>
          <input
            type="checkbox"
            checked={formData.inspectorSignature}
            onChange={(e) => handleInputChange('inspectorSignature', e.target.checked)}
          />
          <span>Представитель ГРО подписал (после подписи на бумаге)</span>
        </label>
        <label className={styles.check}>
          <input
            type="checkbox"
            checked={formData.subscriberSignature}
            onChange={(e) => handleInputChange('subscriberSignature', e.target.checked)}
          />
          <span>Абонент подписал</span>
        </label>
      </Section>

      <div className={styles.footer}>
        <button type="button" className={styles.ghost} onClick={handlePrint}>
          Печать
        </button>
        {onSave && (
          <button type="button" className={styles.save} disabled={saving} onClick={onSave}>
            {saving ? 'Сохранение...' : 'Сохранить акт'}
          </button>
        )}
      </div>

      <IonToast
        isOpen={showToast}
        onDidDismiss={() => setShowToast(false)}
        message={toastMessage}
        duration={2000}
      />
    </>
  );

  const body = <div className={styles.page}>{formInner}</div>;

  const printModal = (
    <IonModal isOpen={isPrintModalOpen} onDidDismiss={() => setIsPrintModalOpen(false)}>
      <IonHeader>
        <IonToolbar>
          <IonTitle>Печать акта</IonTitle>
          <IonButtons slot="end">
            <IonButton onClick={() => setIsPrintModalOpen(false)}>Закрыть</IonButton>
          </IonButtons>
        </IonToolbar>
      </IonHeader>
      <IonContent>
        {printData && (
          <>
            <div style={{ padding: 12 }}>
              <WorkCompletedPrint
                data={printData}
                className={printStyles.previewFrame}
                iframeRef={printIframeRef}
              />
            </div>
            <div style={{ padding: '0 12px 18px' }}>
              <IonButton
                expand="block"
                color="primary"
                onClick={() => {
                  try {
                    printIframeRef.current?.contentWindow?.print();
                  } catch {
                    // ignore
                  }
                }}
              >
                <IonIcon icon={printOutline} slot="start" />
                Печать
              </IonButton>
            </div>
          </>
        )}
      </IonContent>
    </IonModal>
  );

  if (embedded) {
    return (
      <>
        <div className={styles.embeddedWrap}>{body}</div>
        {printModal}
      </>
    );
  }

  return (
    <IonPage>
      <IonHeader>
        <IonToolbar>
          <IonButtons slot="start">
            <IonBackButton defaultHref={defaultBackHref} />
          </IonButtons>
          <IonTitle>Акт проверки объекта</IonTitle>
          <IonButtons slot="end">
            <IonButton onClick={handleSave} aria-label="Сохранить черновик">
              <IonIcon icon={saveOutline} className={styles.toolbarLucide} />
            </IonButton>
            <IonButton onClick={handlePrint} aria-label="Печать">
              <IonIcon icon={printOutline} className={styles.toolbarLucide} />
            </IonButton>
          </IonButtons>
        </IonToolbar>
      </IonHeader>

      <IonContent className={styles.pageContent}>{body}</IonContent>
      {printModal}
    </IonPage>
  );
};

export default WorkCompleted;
