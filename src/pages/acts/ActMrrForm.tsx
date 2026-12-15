import React, { useEffect, useRef, useState } from 'react';
import { Controller, useFieldArray, useForm } from 'react-hook-form';
import { licsApi } from '../../api/licsApi';
import { unwrapLic } from '../../domain/objects';
import {
  accountMetersFromLic,
  createEmptyActMrrEquipment,
  normalizeActMrrEquipments,
  type ActMrrEquipment,
} from '../../features/acts/utils/actMrrFromWorks';
import { useAuthStore } from '../../store/authStore';
import { normalizeAddress } from '../../utils/formatters';
import styles from './WorkCompleted.module.css';

const OBJECT_TYPE_PRESETS = ['Жилой дом', 'Квартира', 'Гараж', 'Баня'] as const;
const OBJECT_TYPE_OTHER = 'Другое';

export type ActMrrFormValues = {
  act_number: string;
  act_date: string;
  owner_name: string;
  owner_phone: string;
  object_type: string;
  object_type_other: string;
  object_address: string;
  technician_name: string;
  technician_signature: string;
  owner_signature: string;
  equipments: ActMrrEquipment[];
};

function resolveObjectTypeFields(objectTypeRaw: string, otherRaw = ''): {
  object_type: string;
  object_type_other: string;
} {
  const value = String(objectTypeRaw || '').trim();
  const other = String(otherRaw || '').trim();
  if (!value) return { object_type: '', object_type_other: other };
  if ((OBJECT_TYPE_PRESETS as readonly string[]).includes(value)) {
    return { object_type: value, object_type_other: '' };
  }
  return {
    object_type: OBJECT_TYPE_OTHER,
    object_type_other: value === OBJECT_TYPE_OTHER ? other : value || other,
  };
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
    const ctx = canvas.getContext('2d');
    ctx?.beginPath();
    ctx?.moveTo(pos.x, pos.y);
  };

  const draw = (e: React.MouseEvent | React.TouchEvent) => {
    if (!isDrawing) return;
    const pos = point(e);
    const ctx = canvasRef.current?.getContext('2d');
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

  const dataUrl =
    typeof value === 'string'
      ? value
      : value && typeof value === 'object' && 'dataUrl' in (value as object)
        ? String((value as { dataUrl?: string }).dataUrl || '')
        : '';

  if (dataUrl && !isDrawing) {
    return (
      <div className={styles.signPreview}>
        <img src={dataUrl} alt="Подпись" />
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
        {!isDrawing && !dataUrl ? <div className={styles.signHint}>Расписаться</div> : null}
      </div>
      <div className={styles.signActions}>
        <button type="button" onClick={() => onChange('')}>
          Очистить
        </button>
      </div>
    </div>
  );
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

function toFormValues(initialData: Record<string, unknown>): ActMrrFormValues {
  const sign = (v: unknown) => {
    if (typeof v === 'string') return v;
    if (v && typeof v === 'object' && 'dataUrl' in (v as object)) {
      return String((v as { dataUrl?: string }).dataUrl || '');
    }
    return '';
  };
  const objectSource = String(initialData.object_type || '').trim() || String(initialData.mr_object || '').trim();
  const objectFields = resolveObjectTypeFields(objectSource, String(initialData.object_type_other || ''));
  const address =
    typeof initialData.object_address === 'string'
      ? initialData.object_address
      : normalizeAddress(initialData.object_address) || '';

  return {
    act_number: String(initialData.act_number || ''),
    act_date: String(initialData.act_date || '').slice(0, 10),
    owner_name: String(initialData.owner_name || ''),
    owner_phone: String(initialData.owner_phone || ''),
    object_type: objectFields.object_type,
    object_type_other: objectFields.object_type_other,
    object_address: address,
    technician_name: String(initialData.technician_name || ''),
    technician_signature: sign(initialData.technician_signature),
    owner_signature: sign(initialData.owner_signature),
    equipments: normalizeActMrrEquipments(initialData.equipments),
  };
}

function sameDevice(left: ActMrrEquipment, right: ActMrrEquipment) {
  const id = left.equip_id && right.equip_id && left.equip_id.toLowerCase() === right.equip_id.toLowerCase();
  const number = left.number && right.number && left.number.toLowerCase() === right.number.toLowerCase();
  return Boolean(id || number);
}

export const ActMrrForm: React.FC<{
  initialData?: Record<string, unknown>;
  onSave: (data: ActMrrFormValues) => void;
}> = ({ initialData = {}, onSave }) => {
  const token = useAuthStore((s) => s.token);
  const licCode = String(initialData.lic || initialData.personalAccount || '').trim();
  const {
    control,
    handleSubmit,
    reset,
    watch,
    getValues,
    setValue,
    formState: { errors },
  } = useForm<ActMrrFormValues>({
    defaultValues: toFormValues(initialData),
  });
  const { fields, append, remove, replace } = useFieldArray({ control, name: 'equipments' });
  const objectType = watch('object_type');
  const equipments = watch('equipments');
  const [account, setAccount] = useState<ActMrrEquipment[]>([]);
  const [accountLoading, setAccountLoading] = useState(false);
  const seeded = useRef(false);

  useEffect(() => {
    if (Object.keys(initialData).length > 0) reset(toFormValues(initialData));
  }, [initialData, reset]);

  useEffect(() => {
    if (!token || !licCode) {
      setAccount([]);
      return;
    }
    let cancelled = false;
    setAccountLoading(true);
    licsApi
      .getLic(token, licCode)
      .then((res) => {
        if (!cancelled) setAccount(accountMetersFromLic(unwrapLic(res)));
      })
      .catch(() => {
        if (!cancelled) setAccount([]);
      })
      .finally(() => {
        if (!cancelled) setAccountLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [token, licCode]);

  useEffect(() => {
    if (!account.length || seeded.current) return;
    if (getValues('equipments').length > 0) {
      seeded.current = true;
      return;
    }
    replace(account.map((row) => createEmptyActMrrEquipment(row)));
    seeded.current = true;
  }, [account, getValues, replace]);

  const unused = account.filter((item) => !equipments.some((row) => sameDevice(row, item)));

  const submit = (data: ActMrrFormValues) => {
    const resolved = resolveObjectTypeFields(data.object_type, data.object_type_other);
    if (!resolved.object_type.trim()) return;
    if (resolved.object_type === OBJECT_TYPE_OTHER && !resolved.object_type_other.trim()) return;
    onSave({
      ...data,
      object_type: resolved.object_type,
      object_type_other: resolved.object_type_other,
    });
  };

  return (
    <form className={styles.page} onSubmit={handleSubmit(submit)}>
      <Section step="01" title="Данные акта" hint="Номер выдаёт система, дату можно поправить.">
        <div className={styles.pair}>
          <Field label="Номер акта" required>
            <Controller name="act_number" control={control} rules={{ required: true }} render={({ field }) => <input value={field.value} readOnly />} />
          </Field>
          <Field label="Дата акта" required>
            <Controller
              name="act_date"
              control={control}
              rules={{ required: true }}
              render={({ field }) => <input type="date" value={field.value} onChange={(e) => field.onChange(e.target.value)} />}
            />
          </Field>
        </div>
      </Section>

      <Section step="02" title="Абонент и объект" hint="Кто абонент и где стоит прибор.">
        <div className={styles.pair}>
          <Field label="ФИО абонента" required>
            <Controller
              name="owner_name"
              control={control}
              rules={{ required: true }}
              render={({ field }) => <input value={field.value} onChange={(e) => field.onChange(e.target.value)} />}
            />
          </Field>
          <Field label="Телефон" optional>
            <Controller
              name="owner_phone"
              control={control}
              render={({ field }) => <input value={field.value} onChange={(e) => field.onChange(e.target.value)} />}
            />
          </Field>
        </div>
        <div className={styles.pair}>
          <Field label="Тип объекта" required>
            <Controller
              name="object_type"
              control={control}
              rules={{ required: true }}
              render={({ field }) => (
                <select value={field.value} onChange={(e) => field.onChange(e.target.value)}>
                  <option value="">Выберите тип</option>
                  {OBJECT_TYPE_PRESETS.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                  <option value={OBJECT_TYPE_OTHER}>{OBJECT_TYPE_OTHER}</option>
                </select>
              )}
            />
          </Field>
          {objectType === OBJECT_TYPE_OTHER ? (
            <Field label="Укажите тип объекта" required>
              <Controller
                name="object_type_other"
                control={control}
                rules={{
                  validate: (v) => getValues('object_type') !== OBJECT_TYPE_OTHER || !!String(v || '').trim(),
                }}
                render={({ field }) => (
                  <input value={field.value} placeholder="Свободный ввод" onChange={(e) => field.onChange(e.target.value)} />
                )}
              />
            </Field>
          ) : null}
        </div>
        <Field label="Адрес объекта" required>
          <Controller
            name="object_address"
            control={control}
            rules={{ required: true }}
            render={({ field }) => <input value={field.value} onChange={(e) => field.onChange(e.target.value)} />}
          />
        </Field>
      </Section>

      <Section step="03" title="Оборудование" hint="Список с лицевого счёта. Свой прибор добавить нельзя.">
        <div className={styles.cardHead}>
          <h3 className={styles.cardTitle}>С лицевого счёта</h3>
          <span className={styles.count}>{account.length}</span>
        </div>
        {accountLoading ? (
          <p className={styles.empty}>Данные получаются</p>
        ) : account.length > 0 ? (
          <div className={styles.chips}>
            {account.map((item) => (
              <span key={item.equip_id || item.number || item.model} className={styles.equipItem}>
                {[item.model, item.number && `№ ${item.number}`].filter(Boolean).join(' ')}
              </span>
            ))}
          </div>
        ) : (
          <p className={styles.empty}>
            {licCode ? 'Оборудований не найдено' : 'Оборудование появится, когда у заявки есть лицевой счёт.'}
          </p>
        )}
      </Section>

      <Section step="04" title="Приборы учёта" hint="Строка берётся из оборудования счёта. Показания и пломба заполняются здесь.">
        <div className={styles.cardHead}>
          <h3 className={styles.cardTitle}>Строки акта</h3>
          {unused.length > 0 ? (
            <button type="button" className={styles.chip} onClick={() => append(createEmptyActMrrEquipment(unused[0]))}>
              + Добавить прибор
            </button>
          ) : null}
        </div>
        {fields.length === 0 ? (
          <p className={styles.empty}>Приборов пока нет. Добавьте строку из оборудования лицевого счёта.</p>
        ) : (
          fields.map((row, index) => (
            <article key={row.id} className={styles.card}>
              <div className={styles.cardHead}>
                <h3 className={styles.cardTitle}>{equipments[index]?.model || `Прибор ${index + 1}`}</h3>
                <button type="button" className={styles.trash} onClick={() => remove(index)}>
                  Удалить
                </button>
              </div>
              <Field label="Оборудование счёта">
                <Controller
                  name={`equipments.${index}.equip_id`}
                  control={control}
                  render={({ field }) => (
                    <select
                      value={field.value}
                      onChange={(e) => {
                        const picked = e.target.value;
                        const next = account.find((item) => (item.equip_id || item.number) === picked);
                        if (!next) {
                          field.onChange('');
                          return;
                        }
                        const current = getValues(`equipments.${index}`);
                        setValue(
                          `equipments.${index}`,
                          {
                            ...createEmptyActMrrEquipment(next),
                            seal: current.seal || next.seal,
                            amount: current.amount || next.amount,
                            conclusion: current.conclusion,
                            flow: current.flow || next.flow,
                            verify_date: current.verify_date || next.verify_date,
                          },
                          { shouldDirty: true }
                        );
                      }}
                    >
                      <option value="">Выберите оборудование</option>
                      {account.map((item, itemIndex) => (
                        <option key={`${item.equip_id || item.number}#${itemIndex}`} value={item.equip_id || item.number}>
                          {[item.model, item.number && `№ ${item.number}`].filter(Boolean).join(' ')}
                        </option>
                      ))}
                      {field.value && !account.some((item) => (item.equip_id || item.number) === field.value) ? (
                        <option value={field.value}>{equipments[index]?.model || field.value}</option>
                      ) : null}
                    </select>
                  )}
                />
              </Field>
              <div className={styles.pair}>
                <Field label="Марка / тип" optional>
                  <Controller
                    name={`equipments.${index}.model`}
                    control={control}
                    render={({ field }) => <input value={field.value} onChange={(e) => field.onChange(e.target.value)} />}
                  />
                </Field>
                <Field label="Заводской №" optional>
                  <Controller
                    name={`equipments.${index}.number`}
                    control={control}
                    render={({ field }) => <input value={field.value} onChange={(e) => field.onChange(e.target.value)} />}
                  />
                </Field>
              </div>
              <div className={styles.pair}>
                <Field label="Пломба" optional>
                  <Controller
                    name={`equipments.${index}.seal`}
                    control={control}
                    render={({ field }) => <input value={field.value} onChange={(e) => field.onChange(e.target.value)} />}
                  />
                </Field>
                <Field label="Поверка от" optional>
                  <Controller
                    name={`equipments.${index}.verify_date`}
                    control={control}
                    render={({ field }) => (
                      <input type="date" value={field.value} onChange={(e) => field.onChange(e.target.value)} />
                    )}
                  />
                </Field>
              </div>
              <div className={styles.pair}>
                <Field label="Текущие показания, м³" optional>
                  <Controller
                    name={`equipments.${index}.amount`}
                    control={control}
                    render={({ field }) => <input value={field.value} onChange={(e) => field.onChange(e.target.value)} />}
                  />
                </Field>
                <Field label="Направление хода газа" optional>
                  <Controller
                    name={`equipments.${index}.flow`}
                    control={control}
                    render={({ field }) => <input value={field.value} onChange={(e) => field.onChange(e.target.value)} />}
                  />
                </Field>
              </div>
              <Field label="Заключение" optional>
                <Controller
                  name={`equipments.${index}.conclusion`}
                  control={control}
                  render={({ field }) => (
                    <textarea rows={2} value={field.value} onChange={(e) => field.onChange(e.target.value)} />
                  )}
                />
              </Field>
            </article>
          ))
        )}
      </Section>

      <Section step="05" title="Подписи" hint="Представитель поставщика и абонент.">
        <Field label="ФИО представителя поставщика" required>
          <Controller
            name="technician_name"
            control={control}
            rules={{ required: true }}
            render={({ field }) => <input value={field.value} onChange={(e) => field.onChange(e.target.value)} />}
          />
        </Field>
        <Field label="Подпись поставщика" optional>
          <Controller
            name="technician_signature"
            control={control}
            render={({ field }) => <SignaturePad value={field.value} onChange={field.onChange} />}
          />
        </Field>
        <Field label="Подпись абонента" optional>
          <Controller
            name="owner_signature"
            control={control}
            render={({ field }) => <SignaturePad value={field.value} onChange={field.onChange} />}
          />
        </Field>
      </Section>

      {Object.keys(errors).length > 0 ? <p className={styles.error}>Заполните обязательные поля</p> : null}
      <div className={styles.footer}>
        <button type="submit" className={styles.save}>
          Сохранить акт
        </button>
      </div>
    </form>
  );
};

export default ActMrrForm;
