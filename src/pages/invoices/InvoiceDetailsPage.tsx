import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useParams, useHistory } from 'react-router-dom';
import {
  IonPage,
  IonContent,
  IonHeader,
  IonToolbar,
  IonButtons,
  IonBackButton,
  IonTitle,
  IonIcon,
  IonButton,
  IonSpinner,
  IonToast,
  IonModal,
} from '@ionic/react';
import { alertCircleOutline, chevronDownOutline } from 'ionicons/icons';
import { invoicesApi } from '../../api/invoicesApi';
import { licsApi } from '../../api/licsApi';
import { getWorks, getWorkTypes, type PriceWork, type WorkKind } from '../../api/worksApi';
import { pickArray, unwrapLic } from '../../domain/objects';
import { useInvoiceStore } from '../../store/invoiceStore';
import { useAuthStore } from '../../store/authStore';
import { useLicsStore } from '../../store/licsStore';
import { getLicCode } from '../../utils/licsFormat';
import { equipLabel, licEquipmentItems } from '../acts/WorkCompletedRequests';
import { formatSum, getLicDisplay, invoicePayAmount, LicDebtRows } from './InvoiceLicBlock';
import styles from '../acts/WorkCompleted.module.css';
import './InvoiceDetailsPage.css';

const BASE_STATUSES = ['Назначен', 'В работе', 'Отложено', 'Завершено'] as const;
const GUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type WorkRow = {
  id: string;
  equip_id: string;
  work_id: string;
  work: string;
  equipment: string;
  counter_id: string;
  counter: string;
  amount: number;
  price: number;
  sum: number;
  sum_vat: number;
};

type WorkerOption = { id: string; name: string; role: string };

function newId() {
  const cryptoObj = globalThis.crypto as Crypto & { randomUUID?: () => string };
  return cryptoObj.randomUUID ? cryptoObj.randomUUID() : `${Date.now()}-${Math.random()}`;
}

function vatFromSum(sum: number) {
  return Math.round((Number(sum) || 0) * 22 / 122 * 100) / 100;
}

function money(n: number) {
  return Number(n || 0).toLocaleString('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function isFinishedStatus(status: string) {
  const value = status.toLowerCase();
  return value.includes('заверш') || value.includes('выполнен');
}

function toInputDate(raw: unknown) {
  const text = String(raw || '').trim();
  if (!text) return '';
  if (/^\d{4}-\d{2}-\d{2}/.test(text)) return text.slice(0, 10);
  const date = new Date(text);
  if (Number.isNaN(date.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function toApiDate(raw: string) {
  const text = raw.trim();
  if (!text) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return `${text}T00:00:00`;
  const date = new Date(text);
  if (Number.isNaN(date.getTime())) return text.length >= 19 ? text.slice(0, 19) : text;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

function coordsOf(invoice: { address?: unknown; lat?: unknown; lon?: unknown }) {
  const address = invoice.address;
  if (address && typeof address === 'object') {
    const row = address as { lat?: unknown; lon?: unknown };
    return { lat: Number(row.lat) || 0, lon: Number(row.lon) || 0 };
  }
  return { lat: Number(invoice.lat) || 0, lon: Number(invoice.lon) || 0 };
}

function rowFromSaved(raw: unknown): WorkRow {
  const row = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const amountRaw = Number(row.amount ?? row.qty ?? row.quantity);
  const amount = amountRaw > 0 ? amountRaw : 1;
  const price = Number(row.price ?? row.tarif) || 0;
  const sum = Number(row.sum) || Math.round(amount * price * 100) / 100;
  return {
    id: String(row.id || '') || newId(),
    equip_id: String(row.equip_id || ''),
    work_id: String(row.work_id || ''),
    work: String(row.work || row.name || ''),
    equipment: String(row.equipment || row.counter || ''),
    counter_id: String(row.counter_id || ''),
    counter: String(row.counter || ''),
    amount,
    price,
    sum,
    sum_vat: Number(row.sum_vat) || vatFromSum(sum),
  };
}

function emptyRow(equipment?: { id: string; name: string }): WorkRow {
  return {
    id: newId(),
    equip_id: equipment?.id || '',
    work_id: '',
    work: '',
    equipment: equipment?.name || '',
    counter_id: '',
    counter: '',
    amount: 1,
    price: 0,
    sum: 0,
    sum_vat: 0,
  };
}

function paymentStatusText(status: number | null): string {
  if (status === 2) return 'Оплачено';
  if (status === 6) return 'Отклонено';
  if (status === 3) return 'Отменено';
  return 'Ожидает оплату';
}

async function paymentQrSrc(rendered: string | null | undefined, payload: string | null | undefined) {
  const picture = rendered?.trim();
  if (picture) {
    if (picture.startsWith('data:image') || picture.startsWith('http://') || picture.startsWith('https://')) {
      return picture;
    }
    return `data:image/png;base64,${picture}`;
  }
  if (!payload) return '';
  const QRCode = (await import('qrcode')).default;
  return QRCode.toDataURL(payload, { margin: 1, width: 280 });
}

export const InvoiceDetailsPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const history = useHistory();
  const token = useAuthStore((s) => s.token);
  const user = useAuthStore((s) => s.user);
  const { list, history: historyInvoices, loading, loadInvoices, loadHistory, setInvoiceStatus } = useInvoiceStore();
  const addLicToUser = useLicsStore((s) => s.addLicToUser);
  const fetchLicByCode = useLicsStore((s) => s.fetchByCode);
  const fetchLics = useLicsStore((s) => s.fetchLics);
  const licByCode = useLicsStore((s) => s.byCode);
  const licList = useLicsStore((s) => s.list);

  const found = useMemo(
    () => list.find((item) => item.id === id) ?? historyInvoices.find((item) => item.id === id),
    [list, historyInvoices, id]
  );
  const held = useRef(found);
  if (found) held.current = found;
  const invoice = found ?? held.current;

  const [applicant, setApplicant] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [description, setDescription] = useState('');
  const [comment, setComment] = useState('');
  const [status, setStatus] = useState<string>(BASE_STATUSES[0]);
  const [planDate, setPlanDate] = useState('');
  const [completeDate, setCompleteDate] = useState('');
  const [workKindId, setWorkKindId] = useState('');
  const [workKindName, setWorkKindName] = useState('');
  const [executorId, setExecutorId] = useState('');
  const [rows, setRows] = useState<WorkRow[]>([]);
  const [coords, setCoords] = useState({ lat: 0, lon: 0 });
  const [kinds, setKinds] = useState<WorkKind[]>([]);
  const [prices, setPrices] = useState<PriceWork[]>([]);
  const [workers, setWorkers] = useState<WorkerOption[]>([]);
  const [equipments, setEquipments] = useState<{ id: string; name: string }[]>([]);
  const [kindOpen, setKindOpen] = useState(false);
  const [kindSearch, setKindSearch] = useState('');
  const [executorOpen, setExecutorOpen] = useState(false);
  const [executorSearch, setExecutorSearch] = useState('');
  const [openPriceId, setOpenPriceId] = useState('');
  const [priceSearch, setPriceSearch] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [showToast, setShowToast] = useState(false);
  const [toastMessage, setToastMessage] = useState('');
  const [addingLic, setAddingLic] = useState(false);
  const [licDetailsError, setLicDetailsError] = useState<string | null>(null);
  const [payOpen, setPayOpen] = useState(false);
  const [payLoading, setPayLoading] = useState(false);
  const [payQr, setPayQr] = useState('');
  const [payError, setPayError] = useState('');
  const [payStatus, setPayStatus] = useState('');
  const [payStatusError, setPayStatusError] = useState('');
  const [statusChecking, setStatusChecking] = useState(false);
  const [evotorOpen, setEvotorOpen] = useState(false);
  const [evotorLoading, setEvotorLoading] = useState(false);
  const [evotorError, setEvotorError] = useState('');
  const [evotorStatus, setEvotorStatus] = useState('');
  const [evotorChecking, setEvotorChecking] = useState(false);
  const [hasEvotorDevice, setHasEvotorDevice] = useState(Boolean(user?.device_id));
  const seeded = useRef<string | null>(null);
  const licFetchAttemptedRef = useRef<string | null>(null);

  const licCode = String(invoice?.lic || '').trim();
  const hasLic = Boolean(licCode) && licCode.toLowerCase() !== 'нет';
  const licId = String(invoice?.lic_id || invoice?.licId || '').trim();
  const licDetails = hasLic
    ? licByCode[licCode] ?? licList.find((item) => getLicCode(item) === licCode) ?? null
    : null;
  const licView = getLicDisplay(licDetails, licCode);

  useEffect(() => {
    if (!found && token) {
      loadInvoices(token);
      loadHistory(token);
    }
  }, [found, token, loadInvoices, loadHistory]);

  useEffect(() => {
    if (!invoice || seeded.current === invoice.id) return;
    seeded.current = invoice.id;
    const point = coordsOf(invoice);
    setApplicant(String(invoice.applicant || invoice.client_name || ''));
    setPhone(String(invoice.phone || ''));
    setAddress(String(invoice.addressText || ''));
    setDescription(String(invoice.service || ''));
    setComment(String(invoice.comment || ''));
    setStatus(String(invoice.status || BASE_STATUSES[0]));
    setPlanDate(toInputDate(invoice.plan_date));
    setCompleteDate(toInputDate(invoice.complete_date));
    setWorkKindId(String(invoice.work_type_id || invoice.serv_id || ''));
    setWorkKindName(String(invoice.work_type || ''));
    const storedExecutor = String(invoice.executor || '').replace(/[{}]/g, '');
    setExecutorId(GUID_RE.test(storedExecutor) ? storedExecutor : user?.id || '');
    setCoords(point);
    const saved = Array.isArray(invoice.works) ? invoice.works.map(rowFromSaved) : [];
    setRows(saved);
  }, [invoice, user?.id]);

  useEffect(() => {
    if (!token) return;
    getWorkTypes(token).then(setKinds).catch(() => setKinds([]));
    getWorks(token).then(setPrices).catch(() => setPrices([]));
    invoicesApi.listWorkers(token).then(setWorkers).catch(() => setWorkers([]));
    invoicesApi.getEvotorDevice(token)
      .then((res) => setHasEvotorDevice(Boolean(res.success && res.data?.device_id)))
      .catch(() => setHasEvotorDevice(false));
  }, [token]);

  useEffect(() => {
    if (workKindId || !workKindName || kinds.length === 0) return;
    const match = kinds.find((kind) => kind.name.trim().toLowerCase() === workKindName.trim().toLowerCase());
    if (match) setWorkKindId(match.id);
  }, [kinds, workKindId, workKindName]);

  useEffect(() => {
    if (!token || !hasLic) return;
    if (licDetails) return;
    if (licFetchAttemptedRef.current === licCode) return;
    licFetchAttemptedRef.current = licCode;
    setLicDetailsError(null);
    fetchLicByCode(token, licCode).then((lic) => {
      if (!lic) setLicDetailsError('Не удалось загрузить данные лицевого счёта');
    });
  }, [token, hasLic, licCode, licDetails, fetchLicByCode]);

  useEffect(() => {
    if (!token || !hasLic) {
      setEquipments([]);
      return;
    }
    let cancelled = false;
    licsApi.getLic(token, licCode).then((res) => {
      if (cancelled) return;
      const lic = unwrapLic(res);
      const list = pickArray(lic, ['equipments', 'equips', 'equipment', 'devices', 'vdgo']);
      setEquipments(licEquipmentItems(list).map((item) => ({ id: item.id, name: item.name })));
    }).catch(() => {
      if (!cancelled) setEquipments([]);
    });
    return () => {
      cancelled = true;
    };
  }, [token, hasLic, licCode]);

  const statusOptions = useMemo(() => {
    if (status && !BASE_STATUSES.includes(status as (typeof BASE_STATUSES)[number])) {
      return [status, ...BASE_STATUSES];
    }
    return [...BASE_STATUSES];
  }, [status]);

  const worksTotal = rows.filter((row) => row.work_id).reduce((sum, row) => sum + (Number(row.sum) || 0), 0);
  const payAmount = useMemo(() => invoicePayAmount(rows.filter((row) => row.work_id)), [rows]);
  const executorName = workers.find((worker) => worker.id === executorId)?.name
    || (executorId && executorId === user?.id ? user.name : '')
    || 'Не назначать';
  const kindLabel = kinds.find((kind) => kind.id === workKindId)?.name || workKindName || 'Выберите вид работ';

  const patchRow = (rowId: string, patch: Partial<WorkRow>) => {
    setRows((current) => current.map((row) => {
      if (row.id !== rowId) return row;
      const next = { ...row, ...patch };
      const amount = Number(next.amount) > 0 ? Number(next.amount) : 1;
      const price = Number(next.price) || 0;
      const sum = Math.round(amount * price * 100) / 100;
      return { ...next, amount, price, sum, sum_vat: vatFromSum(sum) };
    }));
  };

  const toast = (message: string) => {
    setToastMessage(message);
    setShowToast(true);
  };

  const handleSave = async () => {
    if (!token || !invoice || saving) return;
    const nextErrors: Record<string, string> = {};
    if (!GUID_RE.test(licId)) nextErrors.lic = 'В заявке не указан лицевой счёт';
    if (!address.trim()) nextErrors.address = 'Укажите адрес объекта';
    if (!applicant.trim()) nextErrors.applicant = 'Укажите заявителя';
    const worksPayload = rows.filter((row) => row.work_id).map((row) => ({
      id: row.id,
      equip_id: row.equip_id,
      work_id: row.work_id,
      work: row.work,
      equipment: row.equipment,
      counter_id: row.counter_id,
      counter: row.counter,
      amount: row.amount,
      price: row.price,
      sum: row.sum,
      sum_vat: row.sum_vat,
    }));
    if (worksPayload.length === 0) nextErrors.works = 'Выберите хотя бы одну работу по прейскуранту';
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length) return;

    const matchedKind = kinds.find((kind) => kind.id === workKindId)
      || kinds.find((kind) => kind.name.trim().toLowerCase() === workKindName.trim().toLowerCase());
    const point = address.trim() ? coords : { lat: 0, lon: 0 };
    const payload: Record<string, unknown> = {
      id: invoice.id,
      lic_id: licId,
      number: String(invoice.number || ''),
      date: toApiDate(String(invoice.date || '')) || toApiDate(new Date().toISOString()),
      lic: licCode,
      applicant: applicant.trim(),
      phone: phone.trim(),
      address: address.trim(),
      lat: point.lat,
      lon: point.lon,
      description: description.trim(),
      service: description.trim(),
      comment: comment.trim(),
      status,
      works: worksPayload,
    };
    const plan = toApiDate(planDate);
    const complete = toApiDate(completeDate);
    if (plan) payload.plan_date = plan;
    if (complete) payload.complete_date = complete;
    if (matchedKind) {
      payload.work_type_id = matchedKind.id;
      payload.serv_id = matchedKind.id;
      payload.work_type = matchedKind.name;
    } else if (workKindName.trim()) {
      payload.work_type = workKindName.trim();
    }
    if (executorId && GUID_RE.test(executorId)) payload.executor = executorId;

    setSaving(true);
    try {
      const res = await invoicesApi.saveInvoice(token, payload);
      if (!res.success) {
        toast(res.message || res.description || 'Не удалось сохранить заявку');
        return;
      }
      if (isFinishedStatus(status) && (!executorId || executorId === user?.id)) {
        const done = await setInvoiceStatus(token, invoice.id, status, comment.trim() || status);
        if (!done.success) {
          toast(done.message || 'Заявка сохранена, дату завершения записать не удалось');
          return;
        }
      }
      await Promise.all([loadInvoices(token), loadHistory(token)]);
      toast(res.message || 'Данные успешно сохранены');
    } finally {
      setSaving(false);
    }
  };

  const handleCall = () => {
    if (phone.trim()) window.location.href = `tel:${phone.trim()}`;
    else toast('Номер телефона не указан в заявке');
  };

  const handleMap = () => {
    const query = encodeURIComponent(address.trim());
    window.open(`yandexmaps://maps.yandex.ru/?text=${query}`, '_system');
  };

  const handleOpenLic = async () => {
    if (!token || !hasLic || addingLic) return;
    setAddingLic(true);
    try {
      if (!useLicsStore.getState().list.length) await fetchLics(token);
      const alreadyAdded = useLicsStore.getState().list.some((item) => getLicCode(item) === licCode);
      if (!alreadyAdded) {
        const result = await addLicToUser(token, {
          code: licCode,
          account: licCode,
          lic: licCode,
          fio: applicant,
          name: applicant,
          address,
          address_go: address,
        });
        if (!result.success) {
          toast(result.message || 'Не удалось добавить лицевой счёт');
          return;
        }
      }
      await fetchLicByCode(token, licCode);
      history.push(`/app/lics/${encodeURIComponent(licCode)}`);
    } finally {
      setAddingLic(false);
    }
  };

  const handlePay = async () => {
    if (!token || !invoice || payAmount <= 0 || payLoading) return;
    setPayOpen(true);
    setPayLoading(true);
    setPayQr('');
    setPayError('');
    setPayStatus('');
    setPayStatusError('');
    const res = await invoicesApi.createSbp(token, invoice.id, payAmount);
    if (!res.success) {
      setPayError(res.message || res.description || 'Не удалось создать оплату');
      setPayLoading(false);
      return;
    }
    try {
      setPayQr(await paymentQrSrc(res.data?.renderedQr, res.data?.payload));
      if (!res.data?.renderedQr && !res.data?.payload) setPayError('Банк не вернул QR');
    } catch {
      setPayError('Не удалось показать QR');
    }
    setPayLoading(false);
  };

  const handleCheckPay = async () => {
    if (!token || !invoice || statusChecking) return;
    setStatusChecking(true);
    setPayStatusError('');
    const res = await invoicesApi.checkSbp(token, invoice.id);
    const row = Array.isArray(res.data) ? res.data[0] : undefined;
    if (!res.success || !row) {
      setPayStatus('');
      setPayStatusError(res.message || res.description || 'Оплата не найдена');
    } else {
      setPayStatus(paymentStatusText(row.status));
      setPayStatusError(row.error || '');
    }
    setStatusChecking(false);
  };

  const handleEvotorPay = async () => {
    if (!token || !invoice || payAmount <= 0 || evotorLoading || !hasEvotorDevice) return;
    setEvotorOpen(true);
    setEvotorLoading(true);
    setEvotorError('');
    setEvotorStatus('');
    const res = await invoicesApi.createEvotor(token, invoice.id);
    if (!res.success) {
      setEvotorError(res.message || res.description || 'Не удалось создать заказ на кассе');
    } else {
      setEvotorStatus(res.data?.status === 'paid' ? 'Оплачено' : 'Чек отправлен на кассу. Ожидает оплату');
    }
    setEvotorLoading(false);
  };

  const handleCheckEvotor = async () => {
    if (!token || !invoice || evotorChecking) return;
    setEvotorChecking(true);
    setEvotorError('');
    const res = await invoicesApi.checkEvotor(token, invoice.id);
    if (!res.success) {
      setEvotorStatus('');
      setEvotorError(res.message || res.description || 'Оплата не найдена');
    } else {
      setEvotorStatus(res.data?.status === 'paid' ? 'Оплачено' : 'Ожидает оплату');
    }
    setEvotorChecking(false);
  };

  if (loading && !found && !invoice) {
    return (
      <IonPage className="inv-details">
        <IonHeader className="ion-no-border">
          <IonToolbar className="inv-details__toolbar">
            <IonTitle>Загрузка...</IonTitle>
          </IonToolbar>
        </IonHeader>
        <IonContent className="ion-padding ion-text-center">
          <IonSpinner />
        </IonContent>
      </IonPage>
    );
  }

  if (!invoice) {
    return (
      <IonPage className="inv-details">
        <IonHeader className="ion-no-border">
          <IonToolbar className="inv-details__toolbar">
            <IonButtons slot="start">
              <IonBackButton defaultHref="/app/invoices" />
            </IonButtons>
            <IonTitle>Заявка</IonTitle>
          </IonToolbar>
        </IonHeader>
        <IonContent>
          <div className="inv-details__empty">
            <IonIcon icon={alertCircleOutline} className="inv-details__empty-icon" />
            <p>Заявка не найдена</p>
          </div>
        </IonContent>
      </IonPage>
    );
  }

  const filteredKinds = kinds.filter((kind) => kind.name.toLowerCase().includes(kindSearch.trim().toLowerCase()));
  const filteredWorkers = workers.filter((worker) => {
    const query = executorSearch.trim().toLowerCase();
    if (!query) return true;
    return `${worker.name} ${worker.role}`.toLowerCase().includes(query);
  });
  const filteredPrices = prices.filter((item) => item.name.toLowerCase().includes(priceSearch.trim().toLowerCase()));

  return (
    <IonPage className="inv-details">
      <IonHeader className="ion-no-border">
        <IonToolbar className="inv-details__toolbar">
          <IonButtons slot="start">
            <IonBackButton defaultHref="/app/invoices" text="" color="dark" />
          </IonButtons>
          <IonTitle className="inv-details__title">Заявка № {invoice.number}</IonTitle>
          <IonButtons slot="end">
            <span className={`inv-chip ${isFinishedStatus(status) ? 'inv-chip--success' : 'inv-chip--warning'}`}>
              {status}
            </span>
          </IonButtons>
        </IonToolbar>
      </IonHeader>

      <IonContent className={styles.pageContent} fullscreen scrollY>
        <div className={styles.page}>
              <section className={styles.section}>
                <div className={styles.sectionHead}>
                  <span className={styles.step}>01</span>
                  <div>
                    <h2>Абонент</h2>
                    <p>Лицевой счёт связан с этой заявкой. Контактные данные можно уточнить.</p>
                  </div>
                </div>
                <label className={styles.field}>
                  <span>Лицевой счёт</span>
                  <input readOnly value={hasLic ? licCode : 'Не указан'} />
                </label>
                {errors.lic && <p className={styles.error}>{errors.lic}</p>}
                {hasLic && (
                  <label className={styles.field}>
                    <span>Договор тех обслуживания</span>
                    <input
                      readOnly
                      value={String(invoice.agree_name || licDetails?.agree_name || '').trim() || 'Нет договора'}
                    />
                  </label>
                )}
                <div className={styles.pair}>
                  <label className={styles.field}>
                    <span>Заявитель <b>*</b></span>
                    <input value={applicant} placeholder="ФИО заявителя" onChange={(e) => setApplicant(e.target.value)} />
                    {errors.applicant && <p className={styles.error}>{errors.applicant}</p>}
                  </label>
                  <label className={styles.field}>
                    <span>Телефон <em>необязательно</em></span>
                    <input type="tel" inputMode="tel" value={phone} placeholder="Номер для связи" onChange={(e) => setPhone(e.target.value)} />
                  </label>
                </div>
                <div className="inv-stack">
                  <button type="button" className={`${styles.ghost} inv-wide`} onClick={handleCall}>Позвонить</button>
                  {hasLic && (
                    <button type="button" className={`${styles.ghost} inv-wide`} onClick={() => void handleOpenLic()} disabled={addingLic}>
                      {addingLic ? 'Открываю счёт…' : 'Открыть лицевой счёт'}
                    </button>
                  )}
                </div>
              </section>

              <section className={styles.section}>
                <div className={styles.sectionHead}>
                  <span className={styles.step}>02</span>
                  <div>
                    <h2>Адрес объекта</h2>
                    <p>Проверьте адрес, по которому выполняется заявка.</p>
                  </div>
                </div>
                <label className={styles.field}>
                  <span>Адрес <b>*</b></span>
                  <textarea rows={2} value={address} placeholder="Улица, дом, населённый пункт" onChange={(e) => setAddress(e.target.value)} />
                  {errors.address && <p className={styles.error}>{errors.address}</p>}
                </label>
                <button type="button" className={`${styles.ghost} inv-wide`} onClick={handleMap}>Показать на карте</button>
              </section>

              <section className={styles.section}>
                <div className={styles.sectionHead}>
                  <span className={styles.step}>03</span>
                  <div>
                    <h2>Данные заявки</h2>
                    <p>Задача и информация для выполнения работ.</p>
                  </div>
                </div>
                <div className={styles.field}>
                  <span>Вид работ <em>необязательно</em></span>
                  <button type="button" className={styles.picker} onClick={() => { setKindOpen((open) => !open); setExecutorOpen(false); }}>
                    {kindLabel} <IonIcon icon={chevronDownOutline} />
                  </button>
                  {kindOpen && (
                    <div className={styles.menu}>
                      <input className={styles.menuSearch} type="search" placeholder="Найти вид работ" value={kindSearch} onChange={(e) => setKindSearch(e.target.value)} />
                      <button type="button" onClick={() => { setWorkKindId(''); setWorkKindName(''); setKindOpen(false); }}>Не выбран</button>
                      {filteredKinds.map((kind) => (
                        <button type="button" key={kind.id} className={kind.id === workKindId ? styles.menuSelected : ''} onClick={() => { setWorkKindId(kind.id); setWorkKindName(kind.name); setKindOpen(false); }}>
                          {kind.name}
                        </button>
                      ))}
                      {filteredKinds.length === 0 && <p>Ничего не найдено</p>}
                    </div>
                  )}
                </div>
                <label className={styles.field}>
                  <span>Описание работ <em>необязательно</em></span>
                  <textarea rows={3} value={description} placeholder="Что нужно сделать на объекте" onChange={(e) => setDescription(e.target.value)} />
                </label>
                <label className={styles.field}>
                  <span>Комментарий <em>необязательно</em></span>
                  <textarea rows={2} value={comment} placeholder="Дополнительная информация" onChange={(e) => setComment(e.target.value)} />
                </label>
              </section>

              <section className={styles.section}>
                <div className={styles.sectionHead}>
                  <span className={styles.step}>04</span>
                  <div>
                    <h2>Исполнение и сроки</h2>
                    <p>Состояние заявки и ответственный сотрудник.</p>
                  </div>
                </div>
                <div className={styles.field}>
                  <span>Статус</span>
                  <div className="inv-pills">
                    {statusOptions.map((item) => (
                      <button key={item} type="button" className={`inv-pill${item === status ? ' inv-pill--on' : ''}`} onClick={() => setStatus(item)}>
                        {item}
                      </button>
                    ))}
                  </div>
                </div>
                <div className={styles.field}>
                  <span>Исполнитель <em>необязательно</em></span>
                  <button type="button" className={styles.picker} onClick={() => { setExecutorOpen((open) => !open); setKindOpen(false); }}>
                    {executorName} <IonIcon icon={chevronDownOutline} />
                  </button>
                  {executorOpen && (
                    <div className={styles.menu}>
                      <input className={styles.menuSearch} type="search" placeholder="Найти сотрудника" value={executorSearch} onChange={(e) => setExecutorSearch(e.target.value)} />
                      <button type="button" onClick={() => { setExecutorId(''); setExecutorOpen(false); }}>Не назначать</button>
                      {filteredWorkers.map((worker) => (
                        <button type="button" key={worker.id} className={worker.id === executorId ? styles.menuSelected : ''} onClick={() => { setExecutorId(worker.id); setExecutorOpen(false); }}>
                          {worker.name || 'Без имени'}{worker.role ? <small>{worker.role}</small> : null}
                        </button>
                      ))}
                      {filteredWorkers.length === 0 && <p>Сотрудники не найдены</p>}
                    </div>
                  )}
                </div>
                <div className={styles.pair}>
                  <label className={styles.field}>
                    <span>Планируемая дата <em>необязательно</em></span>
                    <input type="date" value={planDate} onChange={(e) => setPlanDate(e.target.value)} />
                  </label>
                  <label className={styles.field}>
                    <span>Дата выполнения <em>необязательно</em></span>
                    <input type="date" value={completeDate} onChange={(e) => setCompleteDate(e.target.value)} />
                  </label>
                </div>
              </section>

              {hasLic && (
                <section className={styles.section}>
                  <div className={styles.sectionHead}>
                    <span className={styles.step}>05</span>
                    <div>
                      <h2>Задолженность</h2>
                      <p>{licView ? formatSum(licView.debtTotal) : 'Данные лицевого счёта'}</p>
                    </div>
                  </div>
                  {licDetailsError && !licView ? (
                    <p className={styles.error}>{licDetailsError}</p>
                  ) : (
                    <LicDebtRows debts={licView?.debts ?? []} />
                  )}
                </section>
              )}

              <section className={styles.section}>
                <div className={styles.sectionHead}>
                  <span className={styles.step}>{hasLic ? '06' : '05'}</span>
                  <div>
                    <h2>Оплата</h2>
                    <p>Сумма по выбранным работам</p>
                  </div>
                </div>
                <div className={styles.total}>
                  <span>К оплате</span>
                  <strong>{formatSum(payAmount)}</strong>
                </div>
                {payAmount <= 0 && <p className={styles.empty}>В табличной части нет тарифа для оплаты</p>}
                <button type="button" className={`${styles.save} inv-wide`} disabled={payAmount <= 0 || payLoading} onClick={() => void handlePay()}>
                  {payLoading ? 'Создаю оплату…' : 'Оплатить'}
                </button>
                {hasEvotorDevice && (
                  <button type="button" className={`${styles.save} inv-wide`} disabled={payAmount <= 0 || evotorLoading} onClick={() => void handleEvotorPay()}>
                    {evotorLoading ? 'Отправляю на кассу…' : 'Оплатить через Эвотор'}
                  </button>
                )}
              </section>

              <section className={styles.section}>
                <div className={styles.sectionHead}>
                  <span className={styles.step}>{hasLic ? '07' : '06'}</span>
                  <div>
                    <h2>Оборудование и работы</h2>
                    <p>Оборудование с лицевого счёта. Для сохранения нужна хотя бы одна работа по прейскуранту.</p>
                  </div>
                </div>
                {equipments.length > 0 ? (
                  <div className={styles.chips}>
                    {equipments.map((item) => (
                      <span className={styles.equipItem} key={item.id}>{item.name}</span>
                    ))}
                  </div>
                ) : (
                  <p className={styles.empty}>{hasLic ? 'Оборудование не найдено' : 'Лицевой счёт не указан'}</p>
                )}
                {errors.works && <p className={styles.error}>{errors.works}</p>}
                {rows.length === 0 && <p className={styles.empty}>Работы пока не добавлены</p>}
                {rows.map((row, index) => {
                  const options = equipments.some((item) => item.id === row.equip_id) || !row.equip_id
                    ? equipments
                    : [{ id: row.equip_id, name: row.equipment || 'Оборудование' }, ...equipments];
                  const priceOpen = openPriceId === row.id;
                  return (
                    <article className={styles.card} key={row.id}>
                      <div className={styles.cardHead}>
                        <h3 className={styles.cardTitle}>Работа {index + 1}</h3>
                        <button type="button" className={styles.trash} onClick={() => setRows((current) => current.filter((item) => item.id !== row.id))}>
                          Удалить
                        </button>
                      </div>
                      <div className={styles.field}>
                        <span>Прейскурант <b>*</b></span>
                        <button type="button" className={styles.picker} onClick={() => { setOpenPriceId(priceOpen ? '' : row.id); setPriceSearch(''); }}>
                          {row.work || 'Выберите работу'} <IonIcon icon={chevronDownOutline} />
                        </button>
                        {priceOpen && (
                          <div className={styles.menu}>
                            <input className={styles.menuSearch} type="search" placeholder="Найти работу" value={priceSearch} onChange={(e) => setPriceSearch(e.target.value)} />
                            {filteredPrices.length === 0 && <p>{prices.length ? 'Ничего не найдено' : 'Прейскурант пуст'}</p>}
                            {filteredPrices.map((item) => (
                              <button
                                type="button"
                                key={item.id}
                                className={item.id === row.work_id ? styles.menuSelected : ''}
                                onClick={() => {
                                  patchRow(row.id, { work_id: item.id, work: item.name, price: item.price });
                                  setOpenPriceId('');
                                  setErrors((prev) => ({ ...prev, works: '' }));
                                }}
                              >
                                {item.name}<small>{money(item.price)}</small>
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                      <label className={styles.field}>
                        <span>Оборудование</span>
                        <select
                          value={row.equip_id}
                          onChange={(e) => {
                            const selected = options.find((item) => item.id === e.target.value);
                            patchRow(row.id, { equip_id: selected?.id || '', equipment: selected?.name || '' });
                          }}
                        >
                          <option value="">Без оборудования</option>
                          {options.map((item) => (
                            <option key={item.id} value={item.id}>{item.name}</option>
                          ))}
                        </select>
                      </label>
                      <div className={styles.pair}>
                        <label className={styles.field}>
                          <span>Количество</span>
                          <input
                            type="number"
                            min="1"
                            step="1"
                            inputMode="numeric"
                            value={row.amount}
                            onChange={(e) => patchRow(row.id, { amount: Math.max(1, Number(e.target.value) || 1) })}
                          />
                        </label>
                        <div className={styles.field}>
                          <span>Цена · Сумма</span>
                          <strong>{row.work_id ? `${money(row.price)} · ${money(row.sum)}` : '—'}</strong>
                        </div>
                      </div>
                    </article>
                  );
                })}
                <button
                  type="button"
                  className={`${styles.ghost} inv-wide`}
                  onClick={() => setRows((current) => [...current, emptyRow(equipments.length === 1 ? equipments[0] : undefined)])}
                >
                  Добавить работу
                </button>
                <div className={styles.total}>
                  <span>Итого по выбранным работам</span>
                  <strong>{money(worksTotal)}</strong>
                </div>
              </section>

          <div className={styles.footer}>
            <button type="button" className={styles.ghost} onClick={() => history.push(`/app/invoices/${id}/acts`)}>
              К актам
            </button>
            <button type="button" className={styles.save} disabled={saving} onClick={() => void handleSave()}>
              {saving ? 'Сохраняю…' : 'Сохранить'}
            </button>
          </div>
        </div>

        <IonToast isOpen={showToast} message={toastMessage} duration={2500} onDidDismiss={() => setShowToast(false)} />

        <IonModal isOpen={payOpen} onDidDismiss={() => setPayOpen(false)}>
          <IonHeader>
            <IonToolbar>
              <IonTitle>Оплата</IonTitle>
              <IonButtons slot="end">
                <IonButton onClick={() => setPayOpen(false)}>Закрыть</IonButton>
              </IonButtons>
            </IonToolbar>
          </IonHeader>
          <IonContent className="ion-padding">
            <p className="inv-pay__note">К оплате {formatSum(payAmount)}</p>
            {payLoading && (
              <div className="inv-pay__note">
                <IonSpinner name="crescent" />
              </div>
            )}
            {payQr && <img className="inv-pay__qr" src={payQr} alt="QR для оплаты" />}
            {payError && <p className="inv-pay__note">{payError}</p>}
            {payStatus && <p className="inv-pay__note">{payStatus}</p>}
            {payStatusError && <p className="inv-pay__note">{payStatusError}</p>}
            <IonButton expand="block" fill="outline" disabled={statusChecking} onClick={() => void handleCheckPay()}>
              {statusChecking ? <IonSpinner name="crescent" slot="start" /> : null}
              Проверить оплату
            </IonButton>
          </IonContent>
        </IonModal>

        <IonModal isOpen={hasEvotorDevice && evotorOpen} onDidDismiss={() => setEvotorOpen(false)}>
          <IonHeader>
            <IonToolbar>
              <IonTitle>Оплата Эвотор</IonTitle>
              <IonButtons slot="end">
                <IonButton onClick={() => setEvotorOpen(false)}>Закрыть</IonButton>
              </IonButtons>
            </IonToolbar>
          </IonHeader>
          <IonContent className="ion-padding">
            <p className="inv-pay__note">К оплате {formatSum(payAmount)}</p>
            {evotorLoading && (
              <div className="inv-pay__note">
                <IonSpinner name="crescent" />
              </div>
            )}
            {evotorError && <p className="inv-pay__note">{evotorError}</p>}
            {evotorStatus && <p className="inv-pay__note">{evotorStatus}</p>}
            <IonButton expand="block" fill="outline" disabled={evotorChecking || evotorLoading} onClick={() => void handleCheckEvotor()}>
              {evotorChecking ? <IonSpinner name="crescent" slot="start" /> : null}
              Проверить оплату
            </IonButton>
          </IonContent>
        </IonModal>
      </IonContent>
    </IonPage>
  );
};
