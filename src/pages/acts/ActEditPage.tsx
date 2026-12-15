import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useParams, useHistory } from 'react-router-dom';
import {
  IonPage,
  IonContent,
  IonHeader,
  IonToolbar,
  IonTitle,
  IonButtons,
  IonBackButton,
  IonSpinner,
  IonButton,
  IonIcon,
  IonToast,
  IonAlert,
} from '@ionic/react';
import { eyeOutline, checkmarkCircle } from 'ionicons/icons';
import { useActsStore } from '../../store/actsStore';
import { useAuthStore } from '../../store/authStore';
import { useInvoiceStore } from '../../store/invoiceStore';
import { useLicsStore } from '../../store/licsStore';
import { ACT_TEMPLATES } from '../../features/acts/configs/registry';
import { GenericForm } from '../../features/acts/components/GenericForm';
import { toDetailsObject } from '../../domain/objects';
import { normalizeInvoice } from '../../domain/normalizers';
import { inferObjectType, normalizeAddress, normalizeFio } from '../../utils/formatters';
import { getLicCode } from '../../utils/licsFormat';
import {
  applyWorksToWcTo,
  countWcToServiceSlots,
  trimWcToServiceFields,
} from '../../features/acts/utils/wcToFromWorks';
import {
  applyActMrrEquipments,
  LEGACY_METER_FIELD_KEYS,
  prepareEquipmentsActDetails,
} from '../../features/acts/utils/actMrrFromWorks';
import WorkCompleted, { type WorkCompletedFormHandle } from './WorkCompleted';
import WorkCompletedRequests from './WorkCompletedRequests';
import { ActMrrForm } from './ActMrrForm';
import { useWorkCompletedActSave } from './useWorkCompletedActSave';
import { useWorkCompletedInitialValues } from './useWorkCompletedInitialValues';
import './ActEditPage.css';

type Params = {
  id: string;
  actId?: string; // есть только на /acts/:actId/edit
  type?: string;  // есть только на /acts/new/:type
};

const todayYmd = () => new Date().toISOString().split('T')[0];

export const ActEditPage: React.FC = () => {
  const { id, actId: actIdParam, type: typeParam } = useParams<Params>();
  const history = useHistory();

  const token = useAuthStore((s) => s.token);
  const user = useAuthStore((s) => s.user);

  const {
    list: actsList,
    currentAct,
    loadActDetails,
    loadActDraft,
    saveAct,
    loading: actLoading,
    clearCurrentAct,
    setCurrentAct,
  } = useActsStore();

  const invoiceFromStore = useInvoiceStore(
    (s) => s.list.find((i) => String(i.id) === String(id)) || s.history.find((i) => String(i.id) === String(id))
  );
  const licId = String(invoiceFromStore?.lic_id || '').trim();
  const ensureInvoiceById = useInvoiceStore((s) => s.ensureById);
  const [invoiceLoading, setInvoiceLoading] = useState(false);
  const invoiceFetchAttemptedRef = useRef<string | null>(null);

  const [showToast, setShowToast] = useState(false);
  const [errorAlert, setErrorAlert] = useState<string | null>(null);

  // ВАЖНО: на роуте /acts/new/:type actId отсутствует => это новый акт
  const isNew = !actIdParam && !!typeParam;
  const actId = actIdParam;

  // На edit-роуте typeParam нет, но тип можно взять из списка актов (actsList)
  const actFromList = useMemo(() => {
    if (!actId) return null;
    return actsList.find((a) => String(a.id) === String(actId)) || null;
  }, [actsList, actId]);

  const actType = useMemo(() => {
    if (isNew) return String(typeParam || '').trim();
    return String(currentAct?.type || actFromList?.type || typeParam || '').trim();
  }, [isNew, typeParam, currentAct?.type, actFromList?.type]);

  const template = actType ? ACT_TEMPLATES[actType] : undefined;
  const isWorkCompleted = actType === 'work_completed';
  const isWorkCompletedTo = actType === 'work_completed_to';
  const isEquipmentsAct = actType === 'actmrr' || actType === 'actplomb';
  const workCompletedFormRef = useRef<WorkCompletedFormHandle>(null);

  // чистим currentAct при уходе
  useEffect(() => {
    return () => {
      clearCurrentAct();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // EDIT: грузим акт по id
  useEffect(() => {
    if (isNew) return;
    if (!token || !id || !actId || !licId) return;
    loadActDetails(token, id, actId, licId);
  }, [isNew, token, id, actId, licId, loadActDetails]);

  // NEW: просим черновик с сервера (чтобы сервер выдал act_number)
  const draftRequestedRef = useRef(false);
  useEffect(() => {
    if (!isNew) {
      draftRequestedRef.current = false;
      return;
    }
    if (draftRequestedRef.current) return;
    if (!token || !id || !actType || !licId) return;

    draftRequestedRef.current = true;
    loadActDraft(token, id, actType, licId).catch(() => {
      // ошибку покажем ниже через UI
    });
  }, [isNew, token, id, actType, licId, loadActDraft]);

  useEffect(() => {
    if (!token || !id || invoiceFromStore) return;
    if (invoiceFetchAttemptedRef.current === id) return;
    invoiceFetchAttemptedRef.current = id;
    setInvoiceLoading(true);
    ensureInvoiceById(token, id).finally(() => setInvoiceLoading(false));
  }, [invoiceFromStore, token, id, ensureInvoiceById]);

  const cleanInvoice = useMemo(() => {
    if (!invoiceFromStore) return null;
    return normalizeInvoice(invoiceFromStore);
  }, [invoiceFromStore]);

  const lics = useLicsStore((s) => s.list);
  const licObj = useMemo(() => {
    const code = String(cleanInvoice?.lic || '').trim();
    if (!code) return null;
    return lics.find((l) => getLicCode(l) === code) || null;
  }, [lics, cleanInvoice?.lic]);

  const sealFromLic = useMemo(() => {
    const counters = licObj?.counters || licObj?.meters || licObj?.['counter'] || [];
    const first = Array.isArray(counters) ? (counters[0] as Record<string, unknown> | undefined) : undefined;
    const seal = first?.seal || first?.seal_number || licObj?.['seal'] || '';
    return String(seal || '').trim();
  }, [licObj]);

  const technicianName = useMemo(() => {
    return String(user?.fullName || user?.name || '').trim();
  }, [user]);

  // initialData (NEW + EDIT)
  const initialData = useMemo(() => {
    // EDIT
    if (!isNew) {
      if (!currentAct || Object.keys(currentAct).length === 0) return null;

      const details = toDetailsObject(currentAct.details);
      let merged: Record<string, unknown> = {
        ...currentAct,
        ...details,
        lic: currentAct.lic || details.lic || cleanInvoice?.lic || '',
        owner_name: currentAct.owner_name || details.owner_name || normalizeFio(cleanInvoice?.client_name) || '',
        owner_phone: currentAct.owner_phone || details.owner_phone || cleanInvoice?.phone || '',
        object_address:
          normalizeAddress(currentAct.object_address) ||
          normalizeAddress(details.object_address) ||
          normalizeAddress(cleanInvoice?.addressText) ||
          '',
        technician_name:
          currentAct.technician_name || details.technician_name || technicianName || '',
      };
      if (!String(merged.object_type || '').trim()) {
        const inferred = inferObjectType(merged.object_address);
        if (inferred) merged.object_type = inferred;
      }

      if (actType === 'work_completed_to') {
        merged = applyWorksToWcTo(merged, cleanInvoice);
      }
      if (actType === 'actmrr' || actType === 'actplomb') {
        merged = applyActMrrEquipments(merged, cleanInvoice, licObj);
      }
      return merged;
    }

    // NEW
    const draft = currentAct; // после loadActDraft сюда приходит черновик с act_number
    if (!draft || Object.keys(draft).length === 0) return null;

    const d = toDetailsObject(draft.details);

    let merged: Record<string, unknown> = {
      ...draft,
      ...d,

      // ВАЖНО: номер — от сервера (черновик)
      act_number: draft.act_number || d.act_number || '',
      act_date: (draft.act_date || d.act_date || todayYmd()).toString().split('T')[0],
      type: actType,

      lic: draft.lic || d.lic || cleanInvoice?.lic || '',
      owner_name: draft.owner_name || d.owner_name || normalizeFio(cleanInvoice?.client_name) || '',
      owner_phone: draft.owner_phone || d.owner_phone || cleanInvoice?.phone || '',
      object_address:
        normalizeAddress(draft.object_address) ||
        normalizeAddress(d.object_address) ||
        normalizeAddress(cleanInvoice?.addressText) ||
        '',
      technician_name: draft.technician_name || d.technician_name || technicianName || '',
      request_text: draft.request_text || d.request_text || cleanInvoice?.service || '',
    };
    if (!String(merged.object_type || '').trim()) {
      const inferred = inferObjectType(merged.object_address);
      if (inferred) merged.object_type = inferred;
    }

    // Автоподстановка пломбы, если в форме есть нужные ключи и поле пустое
    if (sealFromLic) {
      if (template?.fields?.some((f) => f.key === 'seal_number') && !merged.seal_number) {
        merged.seal_number = sealFromLic;
      }
      if (template?.fields?.some((f) => f.key === 'removed_seal_number') && !merged.removed_seal_number) {
        merged.removed_seal_number = sealFromLic;
      }
    }

    if (actType === 'work_completed_to') {
      merged = applyWorksToWcTo(merged, cleanInvoice);
    }
    if (actType === 'actmrr' || actType === 'actplomb') {
      merged = applyActMrrEquipments(merged, cleanInvoice, licObj);
    }

    return merged;
  }, [isNew, currentAct, cleanInvoice, actType, technicianName, sealFromLic, template, licObj]);

  const formTemplate = useMemo(() => {
    if (!template) return undefined;
    if (actType !== 'work_completed_to' || !initialData) return template;
    return trimWcToServiceFields(template, countWcToServiceSlots(initialData));
  }, [template, actType, initialData]);

  const { initialValues: workCompletedInitialValues, loading: workCompletedInitialLoading } =
    useWorkCompletedInitialValues({
      enabled: isWorkCompleted && !!currentAct,
      token,
      draft: currentAct,
      invoice: cleanInvoice,
    });

  const workCompletedSaveMeta = useMemo(() => {
    if (!isWorkCompleted || !currentAct?.act_number) return null;
    return {
      id: currentAct.id,
      invoice_id: id,
      lic_id: licId,
      act_number: currentAct.act_number,
      status: currentAct.status || 'draft',
      title: template?.name || 'Акт выполненных работ',
      document_scan_path: currentAct.document_scan_path || '',
    };
  }, [isWorkCompleted, currentAct, id, licId, template]);

  const {
    save: saveWorkCompleted,
    saving: savingWorkCompleted,
    error: workCompletedError,
    clearError: clearWorkCompletedError,
  } = useWorkCompletedActSave({
    token,
    meta: workCompletedSaveMeta,
    formRef: workCompletedFormRef,
    onSaved: (savedAct) => {
      setShowToast(true);
      setCurrentAct(savedAct);
      if (isNew && savedAct?.id) {
        history.replace(`/app/invoices/${id}/acts/${savedAct.id}/edit`);
      }
    },
  });

  const handleSave = async (data: any) => {
    if (!token) return;

    // ID берём от черновика (NEW) или из URL (EDIT)
    const realId = currentAct?.id || (!isNew ? actId : undefined);

    let details: Record<string, unknown> = data;
    if (isEquipmentsAct) {
      const stored: Record<string, unknown> = { ...toDetailsObject(currentAct?.details) };
      const root = (currentAct || {}) as Record<string, unknown>;
      for (const key of LEGACY_METER_FIELD_KEYS) {
        if (stored[key] == null || stored[key] === '') stored[key] = root[key];
      }
      details = prepareEquipmentsActDetails(stored, data, cleanInvoice, licObj);
    }

    const payload = {
      ...details,
      invoice_id: id,
      lic_id: licId,
      type: actType,
      id: realId,
      details,
    };

    try {
      const savedAct = await saveAct(token, payload);
      if (savedAct && savedAct.id) {
        setShowToast(true);
        setCurrentAct(savedAct);

        // если это был NEW — переводим в edit-роут (чтобы дальше работало превью/pdf и т.п.)
        if (isNew) history.replace(`/app/invoices/${id}/acts/${savedAct.id}/edit`);
      } else {
        throw new Error('Не удалось сохранить (пустой ответ)');
      }
    } catch (e: any) {
      console.error('Save error:', e);
      setErrorAlert(e?.message || 'Ошибка сохранения. Проверьте заполнение полей.');
    }
  };

  const handlePreview = () => {
    const realId = currentAct?.id || (!isNew ? actId : null);
    if (!realId) {
      alert('Сначала сохраните акт');
      return;
    }
    history.push(`/app/invoices/${id}/acts/${realId}/pdf`);
  };

  // Спиннер: когда реально нет данных для формы
  const hasActForForm = !!initialData;
  const isLoading =
    (actLoading && !hasActForForm) ||
    (invoiceLoading && isNew && !cleanInvoice && !hasActForForm) ||
    (isWorkCompleted && workCompletedInitialLoading && !!currentAct);

  if (!template) {
    return (
      <IonPage>
        <IonHeader className="ion-no-border">
          <IonToolbar className="actEditToolbar">
            <IonButtons slot="start">
              <IonBackButton defaultHref={`/app/invoices/${id}/acts`} text="" color="dark" />
            </IonButtons>
            <IonTitle className="actEditTitle">Тип акта не найден</IonTitle>
          </IonToolbar>
        </IonHeader>
        <IonContent style={{ '--background': 'var(--stng-bg)' }}>
          Не удалось определить тип акта.
        </IonContent>
      </IonPage>
    );
  }

  if (isLoading) {
    return (
      <IonPage>
        <IonHeader className="ion-no-border">
          <IonToolbar className="actEditToolbar">
            <IonButtons slot="start">
              <IonBackButton defaultHref={`/app/invoices/${id}/acts`} text="" color="dark" />
            </IonButtons>
          </IonToolbar>
        </IonHeader>
        <IonContent style={{ '--background': 'var(--stng-bg)' }}>
          <div className="ion-text-center ion-padding" style={{ marginTop: '50px' }}>
            <IonSpinner />
          </div>
        </IonContent>
      </IonPage>
    );
  }

  // Если NEW и черновик не пришёл — покажем понятное сообщение + retry
  if (isNew && !hasActForForm) {
    return (
      <IonPage>
        <IonHeader className="ion-no-border">
          <IonToolbar className="actEditToolbar">
            <IonButtons slot="start">
              <IonBackButton defaultHref={`/app/invoices/${id}/acts`} text="" color="dark" />
            </IonButtons>
            <IonTitle className="actEditTitle">{template.name}</IonTitle>
          </IonToolbar>
        </IonHeader>
        <IonContent fullscreen style={{ '--background': 'var(--stng-bg)' }}>
          <div className="actEditEmptyCard">
            <b>Не удалось получить черновик акта.</b>
            <div className="actEditEmptyHint">
              Сервер должен вернуть номер акта через <code>mp_get_act</code> с <code>act_type</code>.
            </div>
            <IonButton
              expand="block"
              style={{ marginTop: '14px', '--border-radius': '12px' }}
              onClick={() => {
                if (!token) return;
                draftRequestedRef.current = false;
                loadActDraft(token, id, actType, licId);
              }}
            >
              Повторить
            </IonButton>
          </div>
        </IonContent>
      </IonPage>
    );
  }

  return (
    <IonPage>
      <IonHeader className="ion-no-border">
        <IonToolbar className="actEditToolbar">
          <IonButtons slot="start">
            <IonBackButton defaultHref={`/app/invoices/${id}/acts`} text="" color="dark" />
          </IonButtons>
          <IonTitle className="actEditTitle">{template.name}</IonTitle>
          <IonButtons slot="end">
            <IonButton onClick={handlePreview} color="primary">
              <IonIcon slot="icon-only" icon={eyeOutline} />
            </IonButton>
          </IonButtons>
        </IonToolbar>
      </IonHeader>

      <IonContent fullscreen style={{ '--background': '#f8fafc' }}>
        {isWorkCompleted ? (
          <div className="actEditWcWrap">
            <WorkCompleted
              key={String(currentAct?.id || actId || 'wc')}
              embedded
              formRef={workCompletedFormRef}
              defaultBackHref={`/app/invoices/${id}/acts`}
              initialActDate={workCompletedInitialValues?.act_date}
              initialValues={workCompletedInitialValues}
              serverActNumber={currentAct?.act_number}
              onSave={() => saveWorkCompleted()}
              saving={savingWorkCompleted}
            />
          </div>
        ) : isWorkCompletedTo ? (
          <div className="actEditWcWrap">
            <WorkCompletedRequests
              key={String(currentAct?.id || actId || 'wc-to')}
              initialData={initialData || {}}
              onSave={handleSave}
            />
          </div>
        ) : isEquipmentsAct ? (
          <div className="actEditWcWrap">
            <ActMrrForm
              key={String(currentAct?.id || initialData?.act_number || (isNew ? actType : actId) || 'mrr')}
              initialData={initialData || {}}
              onSave={handleSave}
            />
          </div>
        ) : (
          <div className="actEditBody">
            <GenericForm
              key={String(currentAct?.id || initialData?.act_number || (isNew ? actType : actId) || 'form')}
              template={formTemplate || template}
              initialData={initialData || {}}
              onSave={handleSave}
            />
          </div>
        )}

        <IonToast
          isOpen={showToast}
          onDidDismiss={() => setShowToast(false)}
          message="Сохранено успешно"
          duration={2000}
          color="success"
          icon={checkmarkCircle}
        />
        <IonToast
          isOpen={!!workCompletedError}
          message={workCompletedError || ''}
          duration={3500}
          onDidDismiss={clearWorkCompletedError}
          color="danger"
        />
        <IonAlert
          isOpen={!!errorAlert}
          onDidDismiss={() => setErrorAlert(null)}
          header="Ошибка"
          message={errorAlert || ''}
          buttons={['OK']}
        />
      </IonContent>
    </IonPage>
  );
};
