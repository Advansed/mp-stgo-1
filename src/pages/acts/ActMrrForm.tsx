import React, { useEffect, useRef, useState } from 'react';
import { Controller, useFieldArray, useForm } from 'react-hook-form';
import {
  IonButton,
  IonIcon,
  IonInput,
  IonItem,
  IonLabel,
  IonList,
  IonSelect,
  IonSelectOption,
  IonTextarea,
} from '@ionic/react';
import { addOutline, closeCircle, trashOutline } from 'ionicons/icons';
import {
  createEmptyActMrrEquipment,
  normalizeActMrrEquipments,
  type ActMrrEquipment,
} from '../../features/acts/utils/actMrrFromWorks';
import styles from './ActMrrForm.module.css';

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
  if (!value) {
    return { object_type: '', object_type_other: other };
  }
  if ((OBJECT_TYPE_PRESETS as readonly string[]).includes(value)) {
    return { object_type: value, object_type_other: '' };
  }
  return {
    object_type: OBJECT_TYPE_OTHER,
    object_type_other: value === OBJECT_TYPE_OTHER ? other : value || other,
  };
}

function SignaturePad({
  value,
  onChange,
}: {
  value: string;
  onChange: (val: string) => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [isDrawing, setIsDrawing] = useState(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.width = canvas.offsetWidth;
    canvas.height = 160;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.strokeStyle = '#000000';
      ctx.lineWidth = 2;
      ctx.lineCap = 'round';
    }
  }, []);

  const startDrawing = (e: any) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    setIsDrawing(true);
    const ctx = canvas.getContext('2d');
    const rect = canvas.getBoundingClientRect();
    const clientX = e.touches ? e.touches[0].clientX : e.clientX;
    const clientY = e.touches ? e.touches[0].clientY : e.clientY;
    ctx?.beginPath();
    ctx?.moveTo(clientX - rect.left, clientY - rect.top);
  };

  const draw = (e: any) => {
    if (!isDrawing) return;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!ctx || !canvas) return;
    const rect = canvas.getBoundingClientRect();
    const clientX = e.touches ? e.touches[0].clientX : e.clientX;
    const clientY = e.touches ? e.touches[0].clientY : e.clientY;
    ctx.lineTo(clientX - rect.left, clientY - rect.top);
    ctx.stroke();
  };

  const endDrawing = () => {
    if (!isDrawing) return;
    setIsDrawing(false);
    const canvas = canvasRef.current;
    if (canvas) onChange(canvas.toDataURL('image/png'));
  };

  const clear = () => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (ctx && canvas) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      onChange('');
    }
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
        <IonButton fill="clear" color="danger" size="small" className={styles.signClear} onClick={() => onChange('')}>
          <IonIcon slot="icon-only" icon={closeCircle} />
        </IonButton>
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
        {!isDrawing && !dataUrl && <div className={styles.signHint}>Расписаться</div>}
      </div>
      <div className={styles.signActions}>
        <IonButton fill="clear" size="small" color="medium" onClick={clear}>
          Очистить
        </IonButton>
      </div>
    </div>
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

  const objectSource =
    String(initialData.object_type || '').trim() || String(initialData.mr_object || '').trim();
  const objectFields = resolveObjectTypeFields(
    objectSource,
    String(initialData.object_type_other || '')
  );

  return {
    act_number: String(initialData.act_number || ''),
    act_date: String(initialData.act_date || '').slice(0, 10),
    owner_name: String(initialData.owner_name || ''),
    owner_phone: String(initialData.owner_phone || ''),
    object_type: objectFields.object_type,
    object_type_other: objectFields.object_type_other,
    object_address:
      typeof initialData.object_address === 'string'
        ? initialData.object_address
        : String(initialData.object_address || ''),
    technician_name: String(initialData.technician_name || ''),
    technician_signature: sign(initialData.technician_signature),
    owner_signature: sign(initialData.owner_signature),
    equipments: normalizeActMrrEquipments(initialData.equipments),
  };
}

export const ActMrrForm: React.FC<{
  initialData?: Record<string, unknown>;
  onSave: (data: ActMrrFormValues) => void;
}> = ({ initialData, onSave }) => {
  const {
    control,
    handleSubmit,
    reset,
    watch,
    getValues,
    formState: { errors },
  } = useForm<ActMrrFormValues>({
    defaultValues: toFormValues(initialData || {}),
  });

  const { fields, append, remove } = useFieldArray({
    control,
    name: 'equipments',
  });

  const objectType = watch('object_type');
  const isOtherObjectType = objectType === OBJECT_TYPE_OTHER;

  useEffect(() => {
    if (initialData && Object.keys(initialData).length > 0) {
      reset(toFormValues(initialData));
    }
  }, [initialData, reset]);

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
    <form className={styles.form} onSubmit={handleSubmit(submit)}>
      <section className={styles.section}>
        <h3 className={styles.sectionTitle}>Данные акта</h3>
        <IonList lines="full">
          <IonItem>
            <IonLabel position="stacked">
              Номер акта <span className={styles.req}>*</span>
            </IonLabel>
            <Controller
              name="act_number"
              control={control}
              rules={{ required: true }}
              render={({ field }) => (
                <IonInput value={field.value} readonly onIonInput={(e) => field.onChange(e.detail.value || '')} />
              )}
            />
          </IonItem>
          <IonItem>
            <IonLabel position="stacked">
              Дата акта <span className={styles.req}>*</span>
            </IonLabel>
            <Controller
              name="act_date"
              control={control}
              rules={{ required: true }}
              render={({ field }) => (
                <IonInput
                  type="date"
                  value={field.value}
                  onIonInput={(e) => field.onChange(e.detail.value || '')}
                />
              )}
            />
          </IonItem>
        </IonList>
      </section>

      <section className={styles.section}>
        <h3 className={styles.sectionTitle}>Абонент / объект</h3>
        <IonList lines="full">
          <IonItem>
            <IonLabel position="stacked">
              ФИО абонента <span className={styles.req}>*</span>
            </IonLabel>
            <Controller
              name="owner_name"
              control={control}
              rules={{ required: true }}
              render={({ field }) => (
                <IonInput value={field.value} onIonInput={(e) => field.onChange(e.detail.value || '')} />
              )}
            />
          </IonItem>
          <IonItem>
            <IonLabel position="stacked">Телефон</IonLabel>
            <Controller
              name="owner_phone"
              control={control}
              render={({ field }) => (
                <IonInput value={field.value} onIonInput={(e) => field.onChange(e.detail.value || '')} />
              )}
            />
          </IonItem>
          <IonItem>
            <IonLabel position="stacked">
              Тип объекта <span className={styles.req}>*</span>
            </IonLabel>
            <Controller
              name="object_type"
              control={control}
              rules={{ required: 'Укажите тип объекта' }}
              render={({ field }) => (
                <IonSelect
                  interface="popover"
                  placeholder="Выберите тип"
                  value={field.value || undefined}
                  onIonChange={(e) => field.onChange(String(e.detail.value || ''))}
                >
                  {OBJECT_TYPE_PRESETS.map((opt) => (
                    <IonSelectOption key={opt} value={opt}>
                      {opt}
                    </IonSelectOption>
                  ))}
                  <IonSelectOption value={OBJECT_TYPE_OTHER}>{OBJECT_TYPE_OTHER}</IonSelectOption>
                </IonSelect>
              )}
            />
          </IonItem>
          {isOtherObjectType && (
            <IonItem>
              <IonLabel position="stacked">
                Укажите тип объекта <span className={styles.req}>*</span>
              </IonLabel>
              <Controller
                name="object_type_other"
                control={control}
                rules={{
                  validate: (v) => {
                    if (getValues('object_type') !== OBJECT_TYPE_OTHER) return true;
                    return !!String(v || '').trim() || 'Укажите тип объекта';
                  },
                }}
                render={({ field }) => (
                  <IonInput
                    value={field.value}
                    placeholder="Свободный ввод"
                    onIonInput={(e) => field.onChange(e.detail.value || '')}
                  />
                )}
              />
            </IonItem>
          )}
          <IonItem>
            <IonLabel position="stacked">
              Адрес объекта <span className={styles.req}>*</span>
            </IonLabel>
            <Controller
              name="object_address"
              control={control}
              rules={{ required: true }}
              render={({ field }) => (
                <IonInput value={field.value} onIonInput={(e) => field.onChange(e.detail.value || '')} />
              )}
            />
          </IonItem>
        </IonList>
      </section>

      <section className={styles.section}>
        <h3 className={styles.sectionTitle}>Приборы учёта</h3>
        {fields.length === 0 && (
          <p className={styles.error} style={{ color: '#64748b' }}>
            Нет приборов. Добавьте вручную или откройте акт из заявки с табличной частью works.
          </p>
        )}
        {fields.map((row, index) => (
          <div className={styles.equipCard} key={row.id}>
            <div className={styles.equipHead}>
              <div className={styles.equipTitle}>Прибор {index + 1}</div>
              <IonButton fill="clear" color="danger" size="small" onClick={() => remove(index)}>
                <IonIcon slot="icon-only" icon={trashOutline} />
              </IonButton>
            </div>
            <IonList lines="full">
              <IonItem>
                <IonLabel position="stacked">Марка / тип</IonLabel>
                <Controller
                  name={`equipments.${index}.model`}
                  control={control}
                  render={({ field }) => (
                    <IonInput value={field.value} onIonInput={(e) => field.onChange(e.detail.value || '')} />
                  )}
                />
              </IonItem>
              <IonItem>
                <IonLabel position="stacked">Заводской №</IonLabel>
                <Controller
                  name={`equipments.${index}.number`}
                  control={control}
                  render={({ field }) => (
                    <IonInput value={field.value} onIonInput={(e) => field.onChange(e.detail.value || '')} />
                  )}
                />
              </IonItem>
              <IonItem>
                <IonLabel position="stacked">Пломба (№, цвет)</IonLabel>
                <Controller
                  name={`equipments.${index}.seal`}
                  control={control}
                  render={({ field }) => (
                    <IonInput value={field.value} onIonInput={(e) => field.onChange(e.detail.value || '')} />
                  )}
                />
              </IonItem>
              <IonItem>
                <IonLabel position="stacked">Поверка от (дата)</IonLabel>
                <Controller
                  name={`equipments.${index}.verify_date`}
                  control={control}
                  render={({ field }) => (
                    <IonInput
                      type="date"
                      value={field.value}
                      onIonInput={(e) => field.onChange(e.detail.value || '')}
                    />
                  )}
                />
              </IonItem>
              <IonItem>
                <IonLabel position="stacked">Текущие показания (м³)</IonLabel>
                <Controller
                  name={`equipments.${index}.amount`}
                  control={control}
                  render={({ field }) => (
                    <IonInput value={field.value} onIonInput={(e) => field.onChange(e.detail.value || '')} />
                  )}
                />
              </IonItem>
              <IonItem>
                <IonLabel position="stacked">Направление хода газа</IonLabel>
                <Controller
                  name={`equipments.${index}.flow`}
                  control={control}
                  render={({ field }) => (
                    <IonInput value={field.value} onIonInput={(e) => field.onChange(e.detail.value || '')} />
                  )}
                />
              </IonItem>
              <IonItem>
                <IonLabel position="stacked">Заключение</IonLabel>
                <Controller
                  name={`equipments.${index}.conclusion`}
                  control={control}
                  render={({ field }) => (
                    <IonTextarea
                      autoGrow
                      rows={2}
                      value={field.value}
                      onIonInput={(e) => field.onChange(e.detail.value || '')}
                    />
                  )}
                />
              </IonItem>
              <Controller
                name={`equipments.${index}.equip_id`}
                control={control}
                render={({ field }) => <input type="hidden" value={field.value} readOnly />}
              />
            </IonList>
          </div>
        ))}

        <IonButton
          expand="block"
          fill="outline"
          className={styles.addBtn}
          onClick={() => append(createEmptyActMrrEquipment())}
        >
          <IonIcon slot="start" icon={addOutline} />
          Добавить прибор
        </IonButton>
      </section>

      <section className={styles.section}>
        <h3 className={styles.sectionTitle}>Подписи</h3>
        <IonList lines="full">
          <IonItem>
            <IonLabel position="stacked">
              ФИО представителя поставщика <span className={styles.req}>*</span>
            </IonLabel>
            <Controller
              name="technician_name"
              control={control}
              rules={{ required: true }}
              render={({ field }) => (
                <IonInput value={field.value} onIonInput={(e) => field.onChange(e.detail.value || '')} />
              )}
            />
          </IonItem>
          <IonItem>
            <IonLabel position="stacked">Подпись поставщика</IonLabel>
            <Controller
              name="technician_signature"
              control={control}
              render={({ field }) => <SignaturePad value={field.value} onChange={field.onChange} />}
            />
          </IonItem>
          <IonItem>
            <IonLabel position="stacked">Подпись абонента</IonLabel>
            <Controller
              name="owner_signature"
              control={control}
              render={({ field }) => <SignaturePad value={field.value} onChange={field.onChange} />}
            />
          </IonItem>
        </IonList>
      </section>

      {Object.keys(errors).length > 0 && (
        <div className={styles.error}>Заполните обязательные поля</div>
      )}

      <div className={styles.fab}>
        <IonButton expand="block" type="submit">
          Сохранить акт
        </IonButton>
      </div>
    </form>
  );
};

export default ActMrrForm;
