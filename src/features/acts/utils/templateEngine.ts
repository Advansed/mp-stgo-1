import { normalizeAddress as formatAddress } from '../../../utils/formatters';
import {
  buildActMrrEquipments,
  type ActMrrEquipment,
} from './actMrrFromWorks';

const MONTHS_GEN = [
  'января', 'февраля', 'марта', 'апреля', 'мая', 'июня',
  'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря',
];

const formatDateSmart = (value?: string) => {
  const empty = { full: '___', short: '__.__', year: '____', day: '__', monthName: '____________' };
  if (!value) return empty;
  const s = String(value).trim();

  const pack = (y: string, mm: string, dd: string) => ({
    full: `${dd}.${mm}.${y}`,
    short: `${dd}.${mm}`,
    year: y,
    day: dd,
    monthName: MONTHS_GEN[Number(mm) - 1] || '____________',
  });

  const m1 = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m1) {
    const [, y, mm, dd] = m1;
    return pack(y, mm, dd);
  }

  const m2 = s.match(/^(\d{2})\.(\d{2})\.(\d{4})/);
  if (m2) {
    const [, dd, mm, y] = m2;
    return pack(y, mm, dd);
  }

  const m3 = s.match(/^(\d{2})\.(\d{2})/);
  if (m3) {
    const [, dd, mm] = m3;
    return { full: `${dd}.${mm}.____`, short: `${dd}.${mm}`, year: '____', day: dd, monthName: MONTHS_GEN[Number(mm) - 1] || '____________' };
  }

  return { ...empty, full: s, short: s };
};

const safeStr = (v: any, fallback = '________________') => {
  const s = v === null || v === undefined ? '' : String(v);
  const t = s.trim();
  return t.length ? t : fallback;
};

function printedObjectType(d: Record<string, any>): string {
  const type = String(d.object_type ?? '').trim();
  const other = String(d.object_type_other ?? '').trim();
  const legacy = String(d.mr_object ?? '').trim();
  if (type === 'Другое') return safeStr(other || legacy);
  return safeStr(type || legacy);
}

const formatSign = (sign: any) => {
  const dataUrl = sign && sign.dataUrl ? sign.dataUrl : sign;
  if (typeof dataUrl === 'string' && dataUrl.startsWith('data:') && dataUrl.length > 32) {
    return `<img src="${dataUrl}" alt="sign" />`;
  }
  return '';
};

// Для произвольных изображений (фото результата и т.п.)
const formatImg = (img: any, maxHeight = 220) => {
  const val = img && img.dataUrl ? img.dataUrl : img;
  if (typeof val === 'string' && val.startsWith('data:') && val.length > 32) {
    return `<img src="${val}" alt="img" style="max-width: 100%; max-height: ${maxHeight}px; object-fit: contain;" />`;
  }
  return '';
};

const parseNum = (v: any): number | null => {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(String(v).replace(/\s/g, '').replace(',', '.'));
  return Number.isFinite(n) ? n : null;
};

const formatMoney = (n: number | null): string => {
  if (n === null) return '';
  return n.toFixed(2).replace('.', ',');
};

const cell = (v: any): string => {
  const s = v === null || v === undefined ? '' : String(v).trim();
  return s;
};

const escapeHtml = (v: any): string =>
  String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const blankOr = (v: string, fallback = '________________') => (v.trim() ? escapeHtml(v) : fallback);

const buildMrrEquipmentsRowsHtml = (equipments: ActMrrEquipment[]): string => {
  if (!equipments.length) {
    return `
      <tr>
        <td class="center" colspan="5">Приборы не указаны</td>
      </tr>`;
  }

  return equipments
    .map((eq, idx) => {
      const verify = eq.verify_date ? formatDateSmart(eq.verify_date).full : blankOr(eq.verify_date);
      return `
      <tr>
        <td class="center">${idx + 1}</td>
        <td>${blankOr(eq.model)}</td>
        <td>${blankOr(eq.number)}</td>
        <td>${blankOr(eq.seal)}</td>
        <td>${verify}</td>
      </tr>
      <tr>
        <td colspan="5">
          текущие показания прибора учета составляют <span class="u sm">${blankOr(eq.amount)}</span> м³.
          Направление хода газа: <span class="u md">${blankOr(eq.flow)}</span><br/>
          Заключение: <span class="u lg">${blankOr(eq.conclusion)}</span>
        </td>
      </tr>`;
    })
    .join('\n');
};

const buildPlombEquipmentsHtml = (equipments: ActMrrEquipment[]): string => {
  if (!equipments.length) {
    return `<div class="line">Приборы не указаны</div>`;
  }

  return equipments
    .map(
      (eq, idx) => `
  <div class="line">
    ${idx + 1}. G- <span class="u sm">${blankOr(eq.model)}</span> № сч <span class="u md">${blankOr(eq.number)}</span>
    пломба № <span class="u md">${blankOr(eq.seal)}</span> примечания <span class="u lg">${blankOr(eq.conclusion)}</span>
  </div>
  <div class="line indent">
    текущие показания прибора учета газа <span class="u sm">${blankOr(eq.amount)}</span> м³
  </div>`
    )
    .join('\n');
};

const isDone = (v: any): boolean => {
  const s = String(v ?? '').trim().toLowerCase();
  return s === 'да' || s === 'yes' || s === 'true' || s === '1' || v === true;
};

type RequestPrintService = { name: string; unit: string; qty: unknown; price: unknown; done: unknown };

function requestServiceRows(src: Record<string, any>): RequestPrintService[] {
  if (Array.isArray(src.services)) {
    return src.services
      .map((raw: any) => ({
        name: cell(raw?.work ?? raw?.name ?? raw?.service),
        unit: cell(raw?.unit) || 'операция',
        qty: raw?.amount ?? raw?.qty,
        price: raw?.price,
        done: raw?.done,
      }))
      .filter((row: RequestPrintService) => row.name);
  }
  const rows: RequestPrintService[] = [];
  for (let i = 1; i <= 5; i += 1) {
    const name = cell(src[`svc${i}_name`]);
    if (!name) continue;
    rows.push({
      name,
      unit: cell(src[`svc${i}_unit`]) || 'операция',
      qty: src[`svc${i}_qty`],
      price: src[`svc${i}_price`],
      done: src[`svc${i}_done`],
    });
  }
  return rows;
}

function requestEquipmentRows(src: Record<string, any>): string {
  if (Array.isArray(src.lic_equipments)) {
    if (!src.lic_equipments.length) {
      return '<tr><td colspan="2">Оборудование не найдено</td></tr>';
    }
    return src.lic_equipments
      .map((raw: any) => {
        const name = cell(raw?.name ?? raw?.equipment ?? raw?.model);
        const qty = cell(raw?.qty ?? raw?.amount ?? raw?.quantity);
        return `<tr><td>${escapeHtml(name || 'Оборудование')}</td><td class="qty">${escapeHtml(qty)}</td></tr>`;
      })
      .join('\n');
  }
  const legacy = [
    ['Котел', src.eq_boiler_mark, src.eq_boiler_qty],
    ['Плита', src.eq_stove_mark, src.eq_stove_qty],
    ['Конвектор', src.eq_convector_mark, src.eq_convector_qty],
    ['Подводящий газопровод', src.eq_pipe_mark, src.eq_pipe_qty],
    ['Другое', src.eq_other_mark, src.eq_other_qty],
  ].filter(([, mark, qty]) => cell(mark) || cell(qty));
  if (!legacy.length) return '<tr><td colspan="2">Оборудование не найдено</td></tr>';
  return legacy
    .map(([title, mark, qty]) => `<tr><td>${escapeHtml(cell(mark) ? `${title}: ${cell(mark)}` : String(title))}</td><td class="qty">${escapeHtml(cell(qty))}</td></tr>`)
    .join('\n');
}

const UNITS_M = ['', 'один', 'два', 'три', 'четыре', 'пять', 'шесть', 'семь', 'восемь', 'девять'];
const UNITS_F = ['', 'одна', 'две', 'три', 'четыре', 'пять', 'шесть', 'семь', 'восемь', 'девять'];
const TEENS = ['десять', 'одиннадцать', 'двенадцать', 'тринадцать', 'четырнадцать', 'пятнадцать', 'шестнадцать', 'семнадцать', 'восемнадцать', 'девятнадцать'];
const TENS = ['', '', 'двадцать', 'тридцать', 'сорок', 'пятьдесят', 'шестьдесят', 'семьдесят', 'восемьдесят', 'девяносто'];
const HUNDREDS = ['', 'сто', 'двести', 'триста', 'четыреста', 'пятьсот', 'шестьсот', 'семьсот', 'восемьсот', 'девятьсот'];

const plural = (n: number, forms: [string, string, string]) => {
  const n10 = n % 10;
  const n100 = n % 100;
  if (n10 === 1 && n100 !== 11) return forms[0];
  if (n10 >= 2 && n10 <= 4 && (n100 < 10 || n100 >= 20)) return forms[1];
  return forms[2];
};

const triadToWords = (n: number, gender: 'm' | 'f'): string => {
  const units = gender === 'f' ? UNITS_F : UNITS_M;
  const h = Math.floor(n / 100);
  const t = Math.floor((n % 100) / 10);
  const u = n % 10;
  const parts: string[] = [];
  if (h) parts.push(HUNDREDS[h]);
  if (t === 1) {
    parts.push(TEENS[u]);
  } else {
    if (t) parts.push(TENS[t]);
    if (u) parts.push(units[u]);
  }
  return parts.join(' ');
};

const intToWords = (n: number, gender: 'm' | 'f'): string => {
  if (n === 0) return gender === 'f' ? 'ноль' : 'ноль';
  const parts: string[] = [];
  const millions = Math.floor(n / 1_000_000);
  const thousands = Math.floor((n % 1_000_000) / 1000);
  const rest = n % 1000;
  if (millions) {
    parts.push(triadToWords(millions, 'm'), plural(millions, ['миллион', 'миллиона', 'миллионов']));
  }
  if (thousands) {
    parts.push(triadToWords(thousands, 'f'), plural(thousands, ['тысяча', 'тысячи', 'тысяч']));
  }
  if (rest) parts.push(triadToWords(rest, gender));
  return parts.filter(Boolean).join(' ');
};

const moneyToWords = (amount: number): string => {
  const rub = Math.floor(Math.abs(amount));
  const kop = Math.round((Math.abs(amount) - rub) * 100) % 100;
  const rubWords = intToWords(rub, 'm') || 'ноль';
  const capitalized = rubWords.charAt(0).toUpperCase() + rubWords.slice(1);
  return `${capitalized} ${plural(rub, ['рубль', 'рубля', 'рублей'])} ${String(kop).padStart(2, '0')} ${plural(kop, ['копейка', 'копейки', 'копеек'])}`;
};

const parseActTime = (d: Record<string, any>) => {
  const raw = String(d.act_time || '').trim();
  const m = raw.match(/^(\d{1,2})[:.hHч\s]+(\d{2})/);
  if (m) return { h: m[1].padStart(2, '0'), min: m[2] };
  return {
    h: String(d.act_time_h || '').trim() || '__',
    min: String(d.act_time_m || '').trim() || '__',
  };
};

const normalizeAddress = (value: any) => formatAddress(value) || '________________';

export const fillActTemplate = async (htmlTemplate: string, act: any) => {
  const { USD_LOGO_BASE64 } = await import('../../../constants/logo');
  const common = act || {};
  const d = common.details || {};

  const actDate = formatDateSmart(d.act_date || common.act_date);
  const number = safeStr(d.act_number || common.act_number || common.number || common.id || 'Б/Н', 'Б/Н');

  // ВАЖНО: PERSONAL_ACCOUNT объявляем ОДИН раз (иначе warning дубль ключа)
  // В заявках лицевой счёт чаще приходит как "lic", но в шаблонах используем PERSONAL_ACCOUNT.
  const personalAccount = d.personal_account || d.lic || '________________';

  // Для акта выполненных работ
  const workDescription = String(d.work_description || d.service || '').trim() || '________________';
  const workAmount = (d.amount ?? d.work_amount ?? '') === '' ? '________________' : String(d.amount ?? d.work_amount);
  const workWarranty = String(d.warranty || '').trim() || '________________';
  const photoResult = formatImg(d.photo_result, 220);

  const replacements: Record<string, string> = {
    '{{LOGO_SRC}}': USD_LOGO_BASE64,

    '{{NUMBER}}': number,
    '{{ACT_DATE_FULL}}': actDate.full,
    '{{ACT_DATE_SHORT}}': actDate.short,
    '{{ACT_YEAR}}': actDate.year,

    '{{OWNER_NAME}}': safeStr(d.owner_name || common.owner_name),
    '{{OWNER_PHONE}}': safeStr(d.owner_phone || common.owner_phone),
    '{{OBJECT_TYPE}}': printedObjectType(d),
    '{{OBJECT_ADDRESS}}': normalizeAddress(d.object_address || d.address || d.object),
    '{{PERSONAL_ACCOUNT}}': personalAccount,

    // ---- Акт выполненных работ ----
    '{{WORK_DESCRIPTION}}': workDescription.replace(/\n/g, '<br />'),
    '{{WORK_AMOUNT}}': workAmount,
    '{{WORK_WARRANTY}}': workWarranty,
    '{{PHOTO_RESULT}}': photoResult,

    // Общие подписи
    '{{TECHNICIAN_NAME}}': safeStr(d.technician_name || d.executor_name || common.executor_name),
    '{{TECHNICIAN_SIGNATURE}}': formatSign(d.technician_signature),
    '{{OWNER_SIGNATURE}}': formatSign(d.owner_signature),

    // BR (замена батареи)
    '{{ACT_NUMBER}}': safeStr(d.act_number || number),
    '{{ACT_DATE}}': actDate.full,
    '{{TECHNICIAN_POSITION}}': safeStr(d.technician_position || d.executor_position),
    '{{REMOVAL_DATE}}': safeStr(d.removal_date),
    '{{REMOVAL_YEAR}}': formatDateSmart(d.removal_date).year,
    '{{REMOVAL_TIME}}': safeStr(d.removal_time),
    '{{REMOVED_METER_MODEL}}': safeStr(d.removed_meter_model),
    '{{REMOVED_METER_NUMBER}}': safeStr(d.removed_meter_number),
    '{{REMOVED_METER_READING}}': safeStr(d.removed_meter_reading),
    '{{REMOVED_SEAL_NUMBER}}': safeStr(d.removed_seal_number),
    '{{INSTALLATION_DATE}}': safeStr(d.installation_date),
    '{{INSTALLATION_YEAR}}': formatDateSmart(d.installation_date).year,
    '{{INSTALLED_METER_MODEL}}': safeStr(d.installed_meter_model),
    '{{INSTALLED_METER_NUMBER}}': safeStr(d.installed_meter_number),
    '{{INSTALLED_METER_READING}}': safeStr(d.installed_meter_reading),
    '{{INSTALLED_SEAL_NUMBER}}': safeStr(d.installed_seal_number),

    // MI (установка прибора)
    '{{MI_SERVICE_ID}}': safeStr(d.mi_service_id),
    '{{MI_ADDRESS}}': normalizeAddress(d.mi_address || d.object_address),
    '{{MI_PHONE}}': safeStr(d.mi_phone || d.owner_phone),
    '{{MI_ACCOUNT}}': safeStr(d.mi_account || d.lic || personalAccount),
    '{{MI_DATE}}': safeStr(d.mi_date || d.act_date),
    '{{MI_DEVICE_NAME}}': safeStr(d.mi_device_name),
    '{{MI_DEVICE_NUM}}': safeStr(d.mi_device_num),
    '{{MI_DEVICE_G}}': safeStr(d.mi_device_g),
    '{{MI_DEVICE_PRICE}}': safeStr(d.mi_device_price),
    '{{MI_INSTALL_WORK_PRICE}}': safeStr(d.mi_install_work_price),
    '{{MI_TOTAL_PRICE}}': safeStr(d.mi_total_price),

    // MR (снятие показаний) — legacy keys
    '{{MR_PERSON}}': safeStr(d.mr_person || d.owner_name),
    '{{MR_ADDRESS}}': normalizeAddress(d.mr_address || d.object_address),
    '{{MR_PHONE}}': safeStr(d.mr_phone || d.owner_phone),
    '{{MR_ACCOUNT}}': safeStr(d.mr_account || personalAccount),
    '{{MR_DATE}}': safeStr(d.mr_date || d.act_date),
    '{{MR_METER_TYPE}}': safeStr(d.mr_meter_type),
    '{{MR_METER_NUM}}': safeStr(d.mr_meter_num),
    '{{MR_READING}}': safeStr(d.mr_reading),
    '{{MR_RESULT}}': safeStr(d.mr_result),
    '{{MR_NOTE}}': safeStr(d.mr_note),

    // MRR (акт снятия показаний) — details.equipments[] (+ fallback mr1_*)
    '{{MR_OBJECT}}': printedObjectType(d),
    '{{MR_EQUIPMENTS_ROWS}}': buildMrrEquipmentsRowsHtml(buildActMrrEquipments(d)),
    // legacy placeholders (пустые, если шаблон ещё старый)
    '{{MR_CONCLUSION}}': '',
    '{{MR1_MODEL}}': '',
    '{{MR1_NUMBER}}': '',
    '{{MR1_SEAL}}': '',
    '{{MR1_VERIFY_DATE}}': '',
    '{{MR1_READING}}': '',
    '{{MR1_FLOW}}': '',
    '{{MR2_MODEL}}': '',
    '{{MR2_NUMBER}}': '',
    '{{MR2_SEAL}}': '',
    '{{MR2_VERIFY_DATE}}': '',
    '{{MR2_READING}}': '',
    '{{MR2_FLOW}}': '',
    '{{MR3_MODEL}}': '',
    '{{MR3_NUMBER}}': '',
    '{{MR3_SEAL}}': '',
    '{{MR3_VERIFY_DATE}}': '',
    '{{MR3_READING}}': '',
    '{{MR3_FLOW}}': '',

    // Пломбирование — details.equipments[] (+ fallback meter_* / meter2_* / meter3_*)
    '{{PLOMB_EQUIPMENTS}}': buildPlombEquipmentsHtml(buildActMrrEquipments(d)),
    '{{M1_MODEL}}': safeStr(d.meter_model || d.m1_model),
    '{{M1_NUMBER}}': safeStr(d.meter_number || d.m1_number),
    '{{M1_SEAL_NUMBER}}': safeStr(d.seal_number || d.m1_seal_number),
    '{{M1_NOTE}}': safeStr(d.note || d.m1_note),
    '{{M1_READING}}': safeStr(d.meter_reading || d.m1_reading),

    '{{M2_MODEL}}': safeStr(d.meter2_model || d.m2_model),
    '{{M2_NUMBER}}': safeStr(d.meter2_number || d.m2_number),
    '{{M2_SEAL_NUMBER}}': safeStr(d.meter2_seal_number || d.m2_seal_number),
    '{{M2_NOTE}}': safeStr(d.meter2_note || d.m2_note),
    '{{M2_READING}}': safeStr(d.meter2_reading || d.m2_reading),

    '{{M3_MODEL}}': safeStr(d.meter3_model || d.m3_model),
    '{{M3_NUMBER}}': safeStr(d.meter3_number || d.m3_number),
    '{{M3_SEAL_NUMBER}}': safeStr(d.meter3_seal_number || d.m3_seal_number),
    '{{M3_NOTE}}': safeStr(d.meter3_note || d.m3_note),
    '{{M3_READING}}': safeStr(d.meter3_reading || d.m3_reading),

    '{{RECEIVED_DATE}}': safeStr(d.received_date || d.act_date),

    // SF (недопуск/отключение)
    '{{SF_REASON}}': safeStr(d.sf_reason),
    '{{SF_CHECKBOX_1}}': d.sf_checkbox_1 ? 'X' : '',
    '{{SF_CHECKBOX_2}}': d.sf_checkbox_2 ? 'X' : '',
    '{{SF_CHECKBOX_3}}': d.sf_checkbox_3 ? 'X' : '',
    '{{SF_NOTE}}': safeStr(d.sf_note),

    // SGE / предписание
    '{{SGE_OBJECT_NAME}}': safeStr(d.sge_object_name),
    '{{SGE_OBJECT_ADDRESS}}': normalizeAddress(d.sge_object_address || d.object_address),
    '{{SGE_DEFECTS}}': safeStr(d.sge_defects),
    '{{SGE_DEADLINE}}': safeStr(d.sge_deadline),

    // AAD
    '{{AAD_OBJECT_ADDRESS}}': normalizeAddress(d.aad_object_address || d.object_address),
    '{{AAD_PERSONAL_ACCOUNT}}': safeStr(d.aad_personal_account || d.lic || personalAccount),
    '{{AAD_SUPPLIER_REP_FIO}}': safeStr(d.aad_supplier_rep_fio),
    '{{AAD_CUSTOMER_FIO}}': safeStr(d.aad_customer_fio || d.owner_name),

    '{{ACT_DAY}}': actDate.day,
    '{{ACT_MONTH_NAME}}': actDate.monthName,
  };

  const toTime = parseActTime({ ...common, ...d });
  const src = { ...common, ...d };
  replacements['{{TO_TIME_H}}'] = toTime.h;
  replacements['{{TO_TIME_M}}'] = toTime.min;
  replacements['{{TO_REQUEST_KIND}}'] = safeStr(src.request_kind || src.request_type || '');
  replacements['{{TO_REQUEST_TEXT}}'] = safeStr(src.request_text || src.service || '');
  replacements['{{TO_PRICE_ORDER_NO}}'] = safeStr(src.price_order_number || '', '________');
  replacements['{{TO_PRICE_ORDER_DATE}}'] = src.price_order_date
    ? formatDateSmart(src.price_order_date).full
    : '______________';
  replacements['{{TO_NOTE}}'] = safeStr(src.note || src.warranty || '');
  replacements['{{TO_HOUSE}}'] = cell(src.house || (typeof src.object_address === 'object' ? src.object_address?.house : ''));
  replacements['{{TO_APT}}'] = cell(src.apartment || src.flat || (typeof src.object_address === 'object' ? src.object_address?.flat : ''));
  replacements['{{TO_CONTRACT}}'] = safeStr(src.contract || '');
  const serviceRows = requestServiceRows(src);
  let toTotal = 0;
  let toHasSum = false;
  replacements['{{TO_SERVICE_ROWS}}'] = serviceRows.length
    ? serviceRows
        .map((row, index) => {
          const qty = parseNum(row.qty);
          const price = parseNum(row.price);
          const sum = row.name && qty !== null && price !== null ? qty * price : null;
          if (sum !== null) {
            toTotal += sum;
            toHasSum = true;
          }
          return `<tr>
      <td class="num">${index + 1}</td><td></td>
      <td>${escapeHtml(row.name)}</td>
      <td class="unit">${escapeHtml(row.name ? row.unit || 'операция' : '')}</td>
      <td class="qty">${qty === null ? '' : escapeHtml(String(qty))}</td>
      <td class="money">${formatMoney(price)}</td>
      <td class="money">${formatMoney(sum)}</td>
      <td class="done">${row.name && isDone(row.done) ? 'V' : ''}</td>
    </tr>`;
        })
        .join('\n')
    : `<tr><td class="num"></td><td></td><td></td><td class="unit"></td><td class="qty"></td><td class="money"></td><td class="money"></td><td class="done"></td></tr>`;
  replacements['{{TO_EQUIPMENT_ROWS}}'] = requestEquipmentRows(src);
  const toRub = Math.floor(toTotal);
  const toKop = Math.round((toTotal - toRub) * 100) % 100;
  replacements['{{TO_TOTAL}}'] = toHasSum ? formatMoney(toTotal) : '';
  replacements['{{TO_TOTAL_RUB}}'] = toHasSum ? String(toRub) : '_____';
  replacements['{{TO_TOTAL_KOP}}'] = toHasSum ? String(toKop).padStart(2, '0') : '____';
  replacements['{{TO_TOTAL_WORDS}}'] = toHasSum ? moneyToWords(toTotal) : '';

  let html = htmlTemplate;
  for (const [key, value] of Object.entries(replacements)) {
    html = html.split(key).join(value);
  }
  return html;
};
