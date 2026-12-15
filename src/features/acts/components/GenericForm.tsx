import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useForm, Controller } from 'react-hook-form';
import {
  IonInput,
  IonTextarea,
  IonSelect,
  IonSelectOption,
  IonDatetime,
  IonModal,
  IonButton,
  IonIcon,
  IonContent,
  IonHeader,
  IonToolbar,
  IonButtons,
  IonTitle,
} from '@ionic/react';
import { cameraOutline, closeCircle, calendarOutline } from 'ionicons/icons';
import type { ActFieldConfig, ActTemplateConfig } from '../types';
import styles from './GenericForm.module.css';
import shell from './actFormShell.module.css';

type FieldGroup = { title: string; fields: ActFieldConfig[] };

function groupFields(fields: ActFieldConfig[]): FieldGroup[] {
  const groups: FieldGroup[] = [];
  const map = new Map<string, FieldGroup>();

  for (const field of fields) {
    const title = (field.section || 'Основное').trim() || 'Основное';
    let group = map.get(title);
    if (!group) {
      group = { title, fields: [] };
      map.set(title, group);
      groups.push(group);
    }
    group.fields.push(field);
  }
  return groups;
}

const SignaturePad = ({
  value,
  onChange,
}: {
  value: string;
  onChange: (val: string) => void;
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [isDrawing, setIsDrawing] = useState(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (canvas) {
      canvas.width = canvas.offsetWidth;
      canvas.height = 160;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.strokeStyle = '#000000';
        ctx.lineWidth = 2;
        ctx.lineCap = 'round';
      }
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

  if (value && !isDrawing) {
    return (
      <div className={styles.signPreview}>
        <img src={value} alt="Signature" />
        <IonButton
          fill="clear"
          color="danger"
          size="small"
          className={styles.signClear}
          onClick={() => onChange('')}
        >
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
        {!isDrawing && !value && <div className={styles.signHint}>Расписаться</div>}
      </div>
      <div className={styles.signActions}>
        <IonButton fill="clear" size="small" color="medium" onClick={clear}>
          Очистить
        </IonButton>
      </div>
    </div>
  );
};

interface GenericFormProps {
  template: ActTemplateConfig;
  initialData?: any;
  onSave: (data: any) => void;
}

export const GenericForm: React.FC<GenericFormProps> = ({ template, initialData, onSave }) => {
  const {
    control,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm({
    defaultValues: initialData || {},
  });

  const [showDateModal, setShowDateModal] = useState<string | null>(null);
  const groups = useMemo(() => groupFields(template.fields ?? []), [template.fields]);

  useEffect(() => {
    if (initialData && Object.keys(initialData).length > 0) {
      reset(initialData);
    }
  }, [initialData, reset]);

  const onError = (_errors: any) => {};

  const isFullWidth = (field: ActFieldConfig) =>
    field.type === 'textarea' || field.type === 'address' || field.type === 'signature' || field.type === 'image';

  const renderFieldControl = (field: ActFieldConfig) => (
    <Controller
      name={field.key}
      control={control}
      rules={{ required: field.required ? 'Обязательное поле' : false }}
      render={({ field: { onChange, value } }) => {
        switch (field.type) {
          case 'date':
            return (
              <>
                <button
                  type="button"
                  className={shell.dateButton}
                  onClick={() => setShowDateModal(field.key)}
                >
                  <IonIcon icon={calendarOutline} aria-hidden />
                  <span className={value ? undefined : shell.datePlaceholder}>
                    {value ? new Date(value).toLocaleDateString('ru-RU') : 'Выберите дату'}
                  </span>
                </button>

                <IonModal
                  isOpen={showDateModal === field.key}
                  onDidDismiss={() => setShowDateModal(null)}
                  keepContentsMounted={true}
                >
                  <IonHeader>
                    <IonToolbar>
                      <IonTitle>Выберите дату</IonTitle>
                      <IonButtons slot="end">
                        <IonButton onClick={() => setShowDateModal(null)}>Закрыть</IonButton>
                      </IonButtons>
                    </IonToolbar>
                  </IonHeader>
                  <IonContent className="ion-padding">
                    <div style={{ display: 'flex', justifyContent: 'center' }}>
                      <IonDatetime
                        presentation="date"
                        value={value}
                        onIonChange={(e) => onChange(e.detail.value)}
                      />
                    </div>
                  </IonContent>
                </IonModal>
              </>
            );

          case 'select':
            return (
              <IonSelect
                value={value}
                onIonChange={(e) => onChange(e.detail.value)}
                placeholder="Выберите"
                interface="action-sheet"
                className={shell.ionControl}
              >
                {field.options?.map((opt: string) => (
                  <IonSelectOption key={opt} value={opt}>
                    {opt}
                  </IonSelectOption>
                ))}
              </IonSelect>
            );

          case 'textarea':
          case 'address':
            return (
              <IonTextarea
                value={value}
                onIonInput={(e) => onChange(e.detail.value)}
                autoGrow
                rows={3}
                placeholder={field.label}
                className={shell.ionControl}
              />
            );

          case 'image':
            return value ? (
              <div className={styles.imagePreview}>
                <img src={value} alt="evidence" />
                <div className={styles.imageClear} onClick={() => onChange('')}>
                  <IonIcon icon={closeCircle} />
                </div>
              </div>
            ) : (
              <div className={styles.dropzone}>
                <IonIcon icon={cameraOutline} className={styles.dropzoneIcon} />
                <div className={styles.dropzoneText}>Добавить фото</div>
                <input
                  type="file"
                  accept="image/*"
                  className={styles.dropzoneInput}
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) {
                      const reader = new FileReader();
                      reader.onloadend = () => onChange(reader.result);
                      reader.readAsDataURL(file);
                    }
                  }}
                />
              </div>
            );

          case 'signature':
            return <SignaturePad value={value} onChange={onChange} />;

          default:
            return (
              <IonInput
                value={value}
                onIonInput={(e) => onChange(e.detail.value)}
                type={field.type === 'number' ? 'number' : 'text'}
                placeholder={field.label}
                className={shell.ionControl}
              />
            );
        }
      }}
    />
  );

  return (
    <form className={shell.page} onSubmit={handleSubmit(onSave, onError)}>
      <div className={shell.card}>
        {groups.map((group) => (
          <section key={group.title} className={shell.section}>
            <h3 className={shell.sectionTitle}>{group.title}</h3>
            <div className={shell.row}>
              {group.fields.map((field) => (
                <div
                  key={field.key}
                  className={`${shell.field}${isFullWidth(field) ? ` ${shell.full}` : ''}${
                    errors[field.key] ? ` ${shell.fieldError}` : ''
                  }`}
                >
                  <label>
                    {field.label}
                    {field.required && <span className={shell.req}>*</span>}
                  </label>
                  {renderFieldControl(field)}
                  {errors[field.key] && <div className={shell.errorText}>Обязательное поле</div>}
                </div>
              ))}
            </div>
          </section>
        ))}

        <div className={shell.footer}>
          <button type="submit" className={shell.save}>
            Сохранить акт
          </button>
        </div>
      </div>
    </form>
  );
};
